import { NextRequest, NextResponse } from 'next/server'
import { db, tasks, accounts, categoryHistory, generateId } from '@/lib/db'
import { hubspotConnections } from '@/lib/db/schema'
import { eq, and, desc, or, isNull, lte } from 'drizzle-orm'
import type { AccountCategory } from '@/lib/db/schema'
import { requireAuth } from '@/lib/auth-helpers'

// GET /api/tasks - List tasks by category
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const searchParams = request.nextUrl.searchParams
    const category = searchParams.get('category')
    const status = searchParams.get('status') || 'pending'
    const groupBy = searchParams.get('groupBy') // 'organization' or null

    let conditions = [
      eq(tasks.userId, userId),
      eq(tasks.status, status as 'pending' | 'completed'),
    ]

    if (category) {
      conditions.push(eq(tasks.category, category as AccountCategory))
    }

    // Only show pending tasks that are due today or earlier (or have no due date)
    // Completed tasks should always be shown regardless of due date
    const today = new Date()
    today.setHours(23, 59, 59, 999) // End of today

    // Build the where conditions
    const whereConditions = [
      ...conditions,
      eq(accounts.isIgnored, false), // Filter out archived/forgotten accounts
    ]

    // Only apply due date filter for pending tasks
    if (status === 'pending') {
      whereConditions.push(or(isNull(tasks.dueDate), lte(tasks.dueDate, today))!)
    }

    const result = await db
      .select({
        task: tasks,
        account: accounts,
      })
      .from(tasks)
      .leftJoin(accounts, eq(tasks.accountId, accounts.id))
      .where(and(...whereConditions))
      .orderBy(desc(tasks.createdAt))

    const formattedTasks = result.map((r) => {
      // Check if ownership was assigned within last 45 days
      const ownershipDate = r.account?.ownershipAssignedAt
      const isNewOwnership = ownershipDate
        ? (Date.now() - new Date(ownershipDate).getTime()) < (45 * 24 * 60 * 60 * 1000)
        : false

      // Parse emoji tags
      let emojiTags: string[] = []
      try {
        emojiTags = r.account?.emojiTags ? JSON.parse(r.account.emojiTags) : []
      } catch {
        emojiTags = []
      }

      return {
        ...r.task,
        accountName: r.account?.name,
        company: r.account?.company,
        email: r.account?.email,
        phone: r.account?.phone,
        hubspotId: r.account?.hubspotId,
        hubspotCompanyId: r.account?.hubspotCompanyId,
        hubspotUrl: r.account?.hubspotUrl,
        dealValue: r.account?.dealValue,
        dealStage: r.account?.dealStage,
        hasDeal: !!(r.account?.dealValue || r.account?.dealStage),
        touchesCount: r.account?.touchesCount || 0,
        accountStatus: r.account?.accountStatus || 'prospect',
        isNewOwnership,
        ownershipAssignedAt: ownershipDate,
        emojiTags,
      }
    })

    // Group by organization if requested
    if (groupBy === 'organization') {
      const orgMap = new Map<string, {
        company: string
        contacts: typeof formattedTasks
        totalDealValue: number
        hasDeal: boolean
        hasNewOwnership: boolean
        totalTouchesCount: number
        oldestDaysSinceContact: number | null
        newestDaysSinceContact: number | null
        seenDealValues: Set<number>
        emojiTags: string[]
        emojiCount: number
        hubspotCompanyId: string | null
      }>()

      for (const task of formattedTasks) {
        const company = task.company || 'No Company'

        if (!orgMap.has(company)) {
          orgMap.set(company, {
            company,
            contacts: [],
            totalDealValue: 0,
            hasDeal: false,
            hasNewOwnership: false,
            totalTouchesCount: 0,
            oldestDaysSinceContact: null as number | null,
            newestDaysSinceContact: null as number | null,
            seenDealValues: new Set(),
            emojiTags: [],
            emojiCount: 0,
            hubspotCompanyId: null,
          })
        }

        const org = orgMap.get(company)!
        org.contacts.push(task)

        // Mark org as new if any contact has new ownership
        if (task.isNewOwnership) {
          org.hasNewOwnership = true
        }

        // Collect emoji tags from contacts (use first contact's tags for the org)
        if (task.emojiTags && task.emojiTags.length > 0 && org.emojiTags.length === 0) {
          org.emojiTags = task.emojiTags
          org.emojiCount = task.emojiTags.length
        }

        // Collect hubspotCompanyId (use first available)
        if (task.hubspotCompanyId && !org.hubspotCompanyId) {
          org.hubspotCompanyId = task.hubspotCompanyId
        }

        // Only count each unique deal value once per organization
        if (task.dealValue && !org.seenDealValues.has(task.dealValue)) {
          org.seenDealValues.add(task.dealValue)
          org.totalDealValue += task.dealValue
          org.hasDeal = true
        }
        if (task.dealStage) {
          org.hasDeal = true
        }
        if (task.touchesCount) {
          org.totalTouchesCount += task.touchesCount
        }

        if (task.daysSinceContact !== undefined && task.daysSinceContact !== null && task.daysSinceContact >= 0) {
          if (org.oldestDaysSinceContact === null) {
            org.oldestDaysSinceContact = task.daysSinceContact
          } else {
            org.oldestDaysSinceContact = Math.max(org.oldestDaysSinceContact, task.daysSinceContact)
          }
          if (org.newestDaysSinceContact === null) {
            org.newestDaysSinceContact = task.daysSinceContact
          } else {
            org.newestDaysSinceContact = Math.min(org.newestDaysSinceContact, task.daysSinceContact)
          }
        }
      }

      // Convert to array and sort: deals first, then by emoji count, then by deal value, then by contact count
      const organizations = Array.from(orgMap.values())
        .sort((a, b) => {
          // Deals always come first
          if (a.hasDeal && !b.hasDeal) return -1
          if (!a.hasDeal && b.hasDeal) return 1
          // Then sort by deal value
          if (b.totalDealValue !== a.totalDealValue) {
            return b.totalDealValue - a.totalDealValue
          }
          // Then by emoji count (both emojis > one emoji > none)
          if (b.emojiCount !== a.emojiCount) {
            return b.emojiCount - a.emojiCount
          }
          // Then by contact count
          return b.contacts.length - a.contacts.length
        })

      // Get HubSpot portal ID for the user
      const [hubspotConnection] = await db
        .select({ portalId: hubspotConnections.portalId })
        .from(hubspotConnections)
        .where(eq(hubspotConnections.userId, userId))
        .limit(1)

      return NextResponse.json({
        organizations,
        totalContacts: formattedTasks.length,
        totalOrganizations: organizations.length,
        hubspotPortalId: hubspotConnection?.portalId || null,
      })
    }

    return NextResponse.json({ tasks: formattedTasks })
  } catch (error) {
    console.error('Error fetching tasks:', error)
    return NextResponse.json(
      { error: 'Failed to fetch tasks' },
      { status: 500 }
    )
  }
}

// POST /api/tasks - Create a new task
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const body = await request.json()

    const newTask = {
      id: generateId(),
      userId,
      accountId: body.accountId,
      activityId: body.activityId,
      category: body.category,
      title: body.title,
      description: body.description,
      lastMessagePreview: body.lastMessagePreview,
      source: body.source,
      urgencyReason: body.urgencyReason,
      suggestedContentUrl: body.suggestedContentUrl,
      suggestedContentTitle: body.suggestedContentTitle,
      suggestedContentType: body.suggestedContentType,
      suggestedOutreach: body.suggestedOutreach,
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      daysSinceContact: body.daysSinceContact,
      status: 'pending' as const,
    }

    await db.insert(tasks).values(newTask)

    return NextResponse.json({ task: newTask }, { status: 201 })
  } catch (error) {
    console.error('Error creating task:', error)
    return NextResponse.json(
      { error: 'Failed to create task' },
      { status: 500 }
    )
  }
}

// PATCH /api/tasks - Update a task (complete, move category, etc.)
export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const body = await request.json()
    const { id, action, ...updates } = body

    if (!id) {
      return NextResponse.json(
        { error: 'Task ID is required' },
        { status: 400 }
      )
    }

    // Handle specific actions
    if (action === 'complete') {
      // Get the task to find the account
      const [task] = await db.select().from(tasks).where(eq(tasks.id, id))

      // Mark task as completed
      await db.update(tasks)
        .set({
          status: 'completed',
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, id))

      // Increment touches count and update last touch date
      if (task) {
        const [account] = await db.select().from(accounts).where(eq(accounts.id, task.accountId))
        const newTouchesCount = (account?.touchesCount || 0) + 1

        // Use custom follow-up date from request, or fall back to category-based cadence
        let nextFollowUpDate: Date
        if (updates.followUpDate) {
          nextFollowUpDate = new Date(updates.followUpDate)
        } else {
          // Default cadence: FIRE: 7 days, FRESH: 14 days, FORGOTTEN: 30 days
          const cadenceDays: Record<string, number> = {
            fire: 7,
            fresh: 14,
            forgotten: 30,
            found: 14,
            lost: 30,
            flip: 14,
          }
          const daysUntilFollowUp = cadenceDays[task.category] || 14
          nextFollowUpDate = new Date()
          nextFollowUpDate.setDate(nextFollowUpDate.getDate() + daysUntilFollowUp)
        }

        // Calculate days until follow-up for description
        const daysUntilFollowUp = Math.ceil((nextFollowUpDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))

        await db.update(accounts)
          .set({
            touchesCount: newTouchesCount,
            lastTouchDate: new Date(), // Reset last touch to now
            updatedAt: new Date(),
          })
          .where(eq(accounts.id, task.accountId))

        // Create a new follow-up task scheduled for the future
        const newFollowUpTask = {
          id: generateId(),
          userId,
          accountId: task.accountId,
          activityId: null,
          category: task.category, // Keep the same category
          title: `Follow up with ${account?.name || 'contact'}`,
          description: `Scheduled follow-up (touch #${newTouchesCount + 1}) - ${daysUntilFollowUp} day${daysUntilFollowUp === 1 ? '' : 's'}`,
          lastMessagePreview: task.lastMessagePreview,
          source: null, // Cadence-based follow-up, no specific source
          urgencyReason: null,
          suggestedContentUrl: null,
          suggestedContentTitle: null,
          suggestedContentType: null,
          suggestedOutreach: null,
          dueDate: nextFollowUpDate,
          daysSinceContact: 0,
          status: 'pending' as const,
        }

        await db.insert(tasks).values(newFollowUpTask)

        // Record the category change in history
        await db.insert(categoryHistory).values({
          id: generateId(),
          accountId: task.accountId,
          userId,
          fromCategory: task.category,
          toCategory: task.category,
          reason: `Completed touch #${newTouchesCount}, next follow-up in ${daysUntilFollowUp} day${daysUntilFollowUp === 1 ? '' : 's'}`,
        })
      }

      return NextResponse.json({ success: true })
    }

    if (action === 'move') {
      const newCategory = updates.category as AccountCategory

      // Get current task to find account
      const [task] = await db.select().from(tasks).where(eq(tasks.id, id))

      if (task) {
        // Update task category
        await db.update(tasks)
          .set({
            category: newCategory,
            updatedAt: new Date(),
          })
          .where(eq(tasks.id, id))

        // Update account category
        await db.update(accounts)
          .set({
            category: newCategory,
            updatedAt: new Date(),
          })
          .where(eq(accounts.id, task.accountId))

        // Record category change
        await db.insert(categoryHistory).values({
          id: generateId(),
          accountId: task.accountId,
          userId,
          fromCategory: task.category,
          toCategory: newCategory,
          reason: updates.reason,
        })
      }

      return NextResponse.json({ success: true })
    }

    if (action === 'forget') {
      // Get task to find account
      const [task] = await db.select().from(tasks).where(eq(tasks.id, id))

      if (task) {
        // Mark account as ignored
        await db.update(accounts)
          .set({
            isIgnored: true,
            updatedAt: new Date(),
          })
          .where(eq(accounts.id, task.accountId))

        // Mark task as completed
        await db.update(tasks)
          .set({
            status: 'completed',
            completedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(tasks.id, id))
      }

      return NextResponse.json({ success: true })
    }

    if (action === 'reopen') {
      // Reopen a completed task
      await db.update(tasks)
        .set({
          status: 'pending',
          completedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, id))

      return NextResponse.json({ success: true })
    }

    if (action === 'unforget') {
      // Get task to find account
      const [task] = await db.select().from(tasks).where(eq(tasks.id, id))

      if (task) {
        // Un-ignore the account
        await db.update(accounts)
          .set({
            isIgnored: false,
            updatedAt: new Date(),
          })
          .where(eq(accounts.id, task.accountId))

        // Reopen the task
        await db.update(tasks)
          .set({
            status: 'pending',
            completedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(tasks.id, id))
      }

      return NextResponse.json({ success: true })
    }

    if (action === 'updateStatus') {
      // Update account status (prospect, client, churned, disqualified)
      const newStatus = updates.accountStatus
      const [task] = await db.select().from(tasks).where(eq(tasks.id, id))

      if (task && newStatus) {
        await db.update(accounts)
          .set({
            accountStatus: newStatus,
            updatedAt: new Date(),
          })
          .where(eq(accounts.id, task.accountId))
      }

      return NextResponse.json({ success: true })
    }

    if (action === 'snooze') {
      // Snooze task - delay until a future date without completing
      const snoozeUntil = updates.snoozeUntil ? new Date(updates.snoozeUntil) : null

      if (!snoozeUntil) {
        return NextResponse.json(
          { error: 'Snooze date is required' },
          { status: 400 }
        )
      }

      // Update task due date (task will disappear until that date arrives)
      await db.update(tasks)
        .set({
          dueDate: snoozeUntil,
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, id))

      return NextResponse.json({ success: true })
    }

    // Generic update
    await db.update(tasks)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, id))

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error updating task:', error)
    return NextResponse.json(
      { error: 'Failed to update task' },
      { status: 500 }
    )
  }
}

// DELETE /api/tasks - Delete a task
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')

    if (!id) {
      return NextResponse.json(
        { error: 'Task ID is required' },
        { status: 400 }
      )
    }

    await db.delete(tasks).where(eq(tasks.id, id))

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting task:', error)
    return NextResponse.json(
      { error: 'Failed to delete task' },
      { status: 500 }
    )
  }
}
