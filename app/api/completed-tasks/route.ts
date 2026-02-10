import { NextRequest, NextResponse } from 'next/server'
import { db, tasks, accounts } from '@/lib/db'
import { customTasks, hubspotConnections } from '@/lib/db/schema'
import { eq, and, desc } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'

// GET /api/completed-tasks - List all completed tasks (regular + custom)
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    // Fetch completed regular tasks (exclude archived/ignored accounts)
    const regularTasks = await db
      .select({
        id: tasks.id,
        accountId: tasks.accountId,
        title: tasks.title,
        description: tasks.description,
        category: tasks.category,
        source: tasks.source,
        completedAt: tasks.completedAt,
        accountName: accounts.name,
        company: accounts.company,
        hubspotId: accounts.hubspotId,
        hubspotCompanyId: accounts.hubspotCompanyId,
        emojiTags: accounts.emojiTags,
      })
      .from(tasks)
      .leftJoin(accounts, eq(tasks.accountId, accounts.id))
      .where(and(
        eq(tasks.userId, userId),
        eq(tasks.status, 'completed'),
        eq(accounts.isIgnored, false)
      ))
      .orderBy(desc(tasks.completedAt))

    // Fetch completed custom tasks (exclude archived/ignored accounts)
    const completedCustomTasks = await db
      .select({
        id: customTasks.id,
        accountId: customTasks.accountId,
        description: customTasks.description,
        priority: customTasks.priority,
        completedAt: customTasks.completedAt,
        accountName: accounts.name,
        company: accounts.company,
        hubspotId: accounts.hubspotId,
        hubspotCompanyId: accounts.hubspotCompanyId,
        emojiTags: accounts.emojiTags,
      })
      .from(customTasks)
      .leftJoin(accounts, eq(customTasks.accountId, accounts.id))
      .where(and(
        eq(customTasks.userId, userId),
        eq(customTasks.status, 'completed'),
        eq(accounts.isIgnored, false)
      ))
      .orderBy(desc(customTasks.completedAt))

    // Get HubSpot portal ID for the user
    const [hubspotConnection] = await db
      .select({ portalId: hubspotConnections.portalId })
      .from(hubspotConnections)
      .where(eq(hubspotConnections.userId, userId))
      .limit(1)

    // Parse emoji tags helper
    const parseEmojiTags = (tags: string | null): string[] => {
      if (!tags) return []
      try {
        return JSON.parse(tags)
      } catch {
        return []
      }
    }

    // Combine and format both types
    const allCompletedTasks = [
      ...regularTasks.map(t => ({
        id: t.id,
        accountId: t.accountId,
        accountName: t.accountName || 'Unknown',
        company: t.company || undefined,
        title: t.title || t.description || 'Completed task',
        category: t.category,
        source: t.source || undefined,
        completedAt: t.completedAt,
        type: 'regular' as const,
        hubspotId: t.hubspotId || undefined,
        hubspotCompanyId: t.hubspotCompanyId || undefined,
        emojiTags: parseEmojiTags(t.emojiTags),
      })),
      ...completedCustomTasks.map(t => ({
        id: t.id,
        accountId: t.accountId,
        accountName: t.accountName || 'Unknown',
        company: t.company || undefined,
        title: t.description || 'Completed task',
        category: t.priority, // custom tasks use priority field
        source: 'manual' as const,
        completedAt: t.completedAt,
        type: 'custom' as const,
        hubspotId: t.hubspotId || undefined,
        hubspotCompanyId: t.hubspotCompanyId || undefined,
        emojiTags: parseEmojiTags(t.emojiTags),
      })),
    ]

    // Sort by completedAt descending
    allCompletedTasks.sort((a, b) => {
      const dateA = a.completedAt ? new Date(a.completedAt).getTime() : 0
      const dateB = b.completedAt ? new Date(b.completedAt).getTime() : 0
      return dateB - dateA
    })

    return NextResponse.json({
      tasks: allCompletedTasks,
      hubspotPortalId: hubspotConnection?.portalId || null,
    })
  } catch (error) {
    console.error('Error fetching completed tasks:', error)
    return NextResponse.json(
      { error: 'Failed to fetch completed tasks' },
      { status: 500 }
    )
  }
}
