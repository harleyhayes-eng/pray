import { db, accounts, activities, tasks, generateId } from '@/lib/db'
import { eq, and, desc, lt, gte, isNull, or } from 'drizzle-orm'
import { getDaysSince } from '@/lib/utils'
import type { AccountCategory } from '@/lib/db/schema'

interface CategorizationResult {
  accountId: string
  previousCategory: AccountCategory | null
  newCategory: AccountCategory
  reason: string
}

// User-configurable thresholds (default values)
interface CategorizationConfig {
  freshThresholdDays: number // Days since contact to be considered Fresh
  forgottenThresholdDays: number // Days since contact to be considered Forgotten
  fireUrgencyHours: number // Hours for unreplied message to be urgent
}

const DEFAULT_CONFIG: CategorizationConfig = {
  freshThresholdDays: 14,
  forgottenThresholdDays: 30,
  fireUrgencyHours: 24,
}

// Determine category for a single account based on activities
export async function categorizeAccount(
  accountId: string,
  userId: string,
  config: CategorizationConfig = DEFAULT_CONFIG
): Promise<CategorizationResult | null> {
  // Get account
  const [account] = await db.select()
    .from(accounts)
    .where(eq(accounts.id, accountId))

  if (!account || account.isIgnored) return null

  // Get recent activities
  const recentActivities = await db.select()
    .from(activities)
    .where(eq(activities.accountId, accountId))
    .orderBy(desc(activities.activityDate))
    .limit(10)

  const previousCategory = account.category

  // Check for FIRE conditions
  const fireResult = checkFireConditions(account, recentActivities, config)
  if (fireResult) {
    return {
      accountId,
      previousCategory,
      newCategory: 'fire',
      reason: fireResult.reason,
    }
  }

  // Check for FORGOTTEN conditions
  // But NEVER mark accounts with deals as forgotten - they go to fire/fresh instead
  const hasDeal = !!(account.dealStage || account.dealValue)
  const daysSinceContact = getDaysSince(account.lastTouchDate)

  if (daysSinceContact >= config.forgottenThresholdDays && !hasDeal) {
    // Check if it was a single outreach with no response
    const outboundActivities = recentActivities.filter((a) => a.direction === 'outbound')
    const inboundActivities = recentActivities.filter((a) => a.direction === 'inbound')

    if (outboundActivities.length <= 1 && inboundActivities.length === 0) {
      return {
        accountId,
        previousCategory,
        newCategory: 'forgotten',
        reason: 'Single outreach with no response, no follow-up',
      }
    }

    return {
      accountId,
      previousCategory,
      newCategory: 'forgotten',
      reason: `No contact for ${daysSinceContact} days`,
    }
  }

  // Accounts with deals that haven't been touched in a while should be fire
  if (hasDeal && daysSinceContact >= config.freshThresholdDays) {
    const dealInfo = account.dealValue
      ? `$${account.dealValue.toLocaleString()} deal`
      : 'Active deal'
    return {
      accountId,
      previousCategory,
      newCategory: 'fire',
      reason: `${dealInfo} needs attention - ${daysSinceContact} days since contact`,
    }
  }

  // Check for FRESH conditions
  if (daysSinceContact >= config.freshThresholdDays) {
    return {
      accountId,
      previousCategory,
      newCategory: 'fresh',
      reason: `No contact for ${daysSinceContact} days - time for a value-add touch`,
    }
  }

  // Check for sentiment-based categories (found/lost/flip)
  const lastInbound = recentActivities.find((a) => a.direction === 'inbound')
  if (lastInbound && lastInbound.sentiment) {
    if (lastInbound.sentiment === 'positive') {
      return {
        accountId,
        previousCategory,
        newCategory: 'found',
        reason: 'Positive response detected',
      }
    } else if (lastInbound.sentiment === 'negative') {
      return {
        accountId,
        previousCategory,
        newCategory: 'lost',
        reason: 'Negative response detected',
      }
    } else if (lastInbound.sentiment === 'neutral' && lastInbound.sentimentScore !== null) {
      return {
        accountId,
        previousCategory,
        newCategory: 'flip',
        reason: 'Potential opportunity to overcome objection',
      }
    }
  }

  // Default to fresh if recently contacted
  return {
    accountId,
    previousCategory,
    newCategory: 'fresh',
    reason: 'Active account - continue nurturing',
  }
}

// Check FIRE conditions
function checkFireConditions(
  account: typeof accounts.$inferSelect,
  recentActivities: (typeof activities.$inferSelect)[],
  config: CategorizationConfig
): { reason: string } | null {
  const now = new Date()

  // 1. Unreplied inbound messages older than threshold
  const unrepliedInbound = recentActivities.find((a) => {
    if (a.direction !== 'inbound' || !a.needsResponse) return false
    const hoursSince = (now.getTime() - new Date(a.activityDate).getTime()) / (1000 * 60 * 60)
    return hoursSince >= config.fireUrgencyHours
  })

  if (unrepliedInbound) {
    const hoursSince = Math.round(
      (now.getTime() - new Date(unrepliedInbound.activityDate).getTime()) / (1000 * 60 * 60)
    )
    return {
      reason: `Unreplied ${unrepliedInbound.source} message - ${hoursSince} hours old`,
    }
  }

  // 2. Deals (with stage OR value) without recent activity - these should never be forgotten
  if (account.dealStage || account.dealValue) {
    const daysSinceContact = getDaysSince(account.lastTouchDate)
    if (daysSinceContact > 3) {
      const dealInfo = account.dealValue
        ? `$${account.dealValue.toLocaleString()} deal`
        : 'Active deal'
      return {
        reason: `${dealInfo} with no contact for ${daysSinceContact} days`,
      }
    }
  }

  // 3. High engagement signals without response
  const recentEngagement = recentActivities.filter((a) => {
    const hoursSince = (now.getTime() - new Date(a.activityDate).getTime()) / (1000 * 60 * 60)
    return hoursSince < 48 && a.direction === 'inbound'
  })

  if (recentEngagement.length >= 2) {
    return {
      reason: 'Multiple recent engagement signals - high interest detected',
    }
  }

  // 4. Action items with approaching deadlines
  // This would check the tasks table for overdue items

  return null
}

// Re-categorize all accounts for a user
export async function recategorizeAllAccounts(
  userId: string,
  config: CategorizationConfig = DEFAULT_CONFIG
): Promise<CategorizationResult[]> {
  const userAccounts = await db.select()
    .from(accounts)
    .where(and(
      eq(accounts.userId, userId),
      eq(accounts.isIgnored, false)
    ))

  const results: CategorizationResult[] = []

  for (const account of userAccounts) {
    const result = await categorizeAccount(account.id, userId, config)
    if (result && result.newCategory !== result.previousCategory) {
      // Update account category
      await db.update(accounts)
        .set({
          category: result.newCategory,
          updatedAt: new Date(),
        })
        .where(eq(accounts.id, account.id))

      // IMPORTANT: Also update all pending tasks for this account to match new category
      // This prevents duplicates from appearing in multiple sections
      await db.update(tasks)
        .set({
          category: result.newCategory,
          updatedAt: new Date(),
        })
        .where(and(
          eq(tasks.accountId, account.id),
          eq(tasks.status, 'pending')
        ))

      results.push(result)
    }
  }

  return results
}

// Generate tasks based on categorization
export async function generateTasks(
  userId: string,
  config: CategorizationConfig = DEFAULT_CONFIG
): Promise<number> {
  // Get all non-ignored accounts
  const userAccounts = await db.select()
    .from(accounts)
    .where(and(
      eq(accounts.userId, userId),
      eq(accounts.isIgnored, false)
    ))

  let tasksCreated = 0

  for (const account of userAccounts) {
    // Check if there's already a pending task for this account
    const existingTask = await db.select()
      .from(tasks)
      .where(and(
        eq(tasks.accountId, account.id),
        eq(tasks.status, 'pending')
      ))

    if (existingTask.length > 0) continue

    // Get recent activities for context
    const recentActivities = await db.select()
      .from(activities)
      .where(eq(activities.accountId, account.id))
      .orderBy(desc(activities.activityDate))
      .limit(5)

    const lastActivity = recentActivities[0]
    const daysSinceContact = getDaysSince(account.lastTouchDate)

    // Create task based on category
    let taskTitle = ''
    let taskDescription = ''
    let urgencyReason: string | undefined

    switch (account.category) {
      case 'fire':
        taskTitle = lastActivity?.needsResponse
          ? `Reply to ${lastActivity.source} message`
          : 'Urgent follow-up needed'
        taskDescription = lastActivity?.snippet || 'High priority account requires attention'
        urgencyReason = lastActivity?.needsResponse
          ? `Unreplied message from ${formatRelativeTime(lastActivity.activityDate)}`
          : 'Hot account with recent activity'
        break

      case 'fresh':
        taskTitle = 'Time for a fresh touch'
        taskDescription = `Last contacted ${daysSinceContact} days ago. Share valuable content to re-engage.`
        break

      case 'forgotten':
        taskTitle = 'Revive or forget'
        taskDescription = `No activity for ${daysSinceContact} days. Consider reviving with new outreach or marking as forgotten.`
        break

      case 'found':
        taskTitle = 'Capitalize on positive response'
        taskDescription = lastActivity?.snippet || 'Positive sentiment detected. Schedule next steps.'
        break

      case 'lost':
        taskTitle = 'Review lost opportunity'
        taskDescription = lastActivity?.snippet || 'Negative response received. Review and decide next steps.'
        break

      case 'flip':
        taskTitle = 'Opportunity to flip objection'
        taskDescription = lastActivity?.snippet || 'Soft objection detected. Craft response to address concerns.'
        break
    }

    // Create the task
    await db.insert(tasks).values({
      id: generateId(),
      accountId: account.id,
      userId,
      category: account.category as AccountCategory,
      title: taskTitle,
      description: taskDescription,
      lastMessagePreview: lastActivity?.snippet,
      source: lastActivity?.source,
      urgencyReason,
      daysSinceContact,
      status: 'pending',
    })

    tasksCreated++
  }

  return tasksCreated
}

// Helper to format relative time
function formatRelativeTime(date: Date | null): string {
  if (!date) return 'unknown'
  const now = new Date()
  const diffMs = now.getTime() - new Date(date).getTime()
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

  if (diffHours < 24) return `${diffHours} hours ago`
  if (diffDays === 1) return 'yesterday'
  return `${diffDays} days ago`
}

// Clean up duplicate pending tasks - keep only the most recent one per account
export async function deduplicateTasks(userId: string): Promise<number> {
  // Get all pending tasks grouped by accountId
  const pendingTasks = await db.select()
    .from(tasks)
    .where(and(
      eq(tasks.userId, userId),
      eq(tasks.status, 'pending')
    ))
    .orderBy(desc(tasks.createdAt))

  // Group by accountId
  const tasksByAccount = new Map<string, (typeof pendingTasks)>()
  for (const task of pendingTasks) {
    const accountId = task.accountId
    if (!tasksByAccount.has(accountId)) {
      tasksByAccount.set(accountId, [])
    }
    tasksByAccount.get(accountId)!.push(task)
  }

  // Delete duplicates (keep only the most recent task per account)
  let deletedCount = 0
  for (const [accountId, accountTasks] of tasksByAccount) {
    if (accountTasks.length > 1) {
      // Keep the first one (most recent due to orderBy desc)
      const tasksToDelete = accountTasks.slice(1)
      for (const taskToDelete of tasksToDelete) {
        await db.delete(tasks).where(eq(tasks.id, taskToDelete.id))
        deletedCount++
      }
    }
  }

  return deletedCount
}

// Sync task categories with account categories (fix any mismatches)
export async function syncTaskCategories(userId: string): Promise<number> {
  // Get all accounts with their current categories
  const userAccounts = await db.select()
    .from(accounts)
    .where(eq(accounts.userId, userId))

  let updatedCount = 0

  for (const account of userAccounts) {
    // Get all pending tasks for this account
    const pendingTasks = await db.select()
      .from(tasks)
      .where(and(
        eq(tasks.accountId, account.id),
        eq(tasks.status, 'pending')
      ))

    // Update any tasks that don't match the account's category
    for (const task of pendingTasks) {
      if (task.category !== account.category) {
        await db.update(tasks)
          .set({
            category: account.category,
            updatedAt: new Date(),
          })
          .where(eq(tasks.id, task.id))
        updatedCount++
      }
    }
  }

  return updatedCount
}
