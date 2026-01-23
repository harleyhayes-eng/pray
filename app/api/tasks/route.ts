import { NextRequest, NextResponse } from 'next/server'
import { db, tasks, accounts, categoryHistory, generateId } from '@/lib/db'
import { eq, and, desc } from 'drizzle-orm'
import type { AccountCategory } from '@/lib/db/schema'

// GET /api/tasks - List tasks by category
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const category = searchParams.get('category')
    const status = searchParams.get('status') || 'pending'
    const groupBy = searchParams.get('groupBy') // 'organization' or null

    const userId = 'demo-user'

    let conditions = [
      eq(tasks.userId, userId),
      eq(tasks.status, status as 'pending' | 'completed'),
    ]

    if (category) {
      conditions.push(eq(tasks.category, category as AccountCategory))
    }

    const result = await db
      .select({
        task: tasks,
        account: accounts,
      })
      .from(tasks)
      .leftJoin(accounts, eq(tasks.accountId, accounts.id))
      .where(and(
        ...conditions,
        eq(accounts.isIgnored, false) // Filter out archived/forgotten accounts
      ))
      .orderBy(desc(tasks.createdAt))

    const formattedTasks = result.map((r) => ({
      ...r.task,
      accountName: r.account?.name,
      company: r.account?.company,
      email: r.account?.email,
      phone: r.account?.phone,
      hubspotId: r.account?.hubspotId,
      hubspotUrl: r.account?.hubspotUrl,
      dealValue: r.account?.dealValue,
      dealStage: r.account?.dealStage,
      hasDeal: !!(r.account?.dealValue || r.account?.dealStage),
      touchesCount: r.account?.touchesCount || 0,
      accountStatus: r.account?.accountStatus || 'prospect',
    }))

    // Group by organization if requested
    if (groupBy === 'organization') {
      const orgMap = new Map<string, {
        company: string
        contacts: typeof formattedTasks
        totalDealValue: number
        hasDeal: boolean
        totalTouchesCount: number
        oldestDaysSinceContact: number
        newestDaysSinceContact: number
      }>()

      for (const task of formattedTasks) {
        const company = task.company || 'No Company'

        if (!orgMap.has(company)) {
          orgMap.set(company, {
            company,
            contacts: [],
            totalDealValue: 0,
            hasDeal: false,
            totalTouchesCount: 0,
            oldestDaysSinceContact: 0,
            newestDaysSinceContact: 999,
          })
        }

        const org = orgMap.get(company)!
        org.contacts.push(task)

        if (task.dealValue) {
          org.totalDealValue += task.dealValue
          org.hasDeal = true
        }
        if (task.dealStage) {
          org.hasDeal = true
        }
        if (task.touchesCount) {
          org.totalTouchesCount += task.touchesCount
        }

        if (task.daysSinceContact !== undefined && task.daysSinceContact !== null) {
          org.oldestDaysSinceContact = Math.max(org.oldestDaysSinceContact, task.daysSinceContact)
          org.newestDaysSinceContact = Math.min(org.newestDaysSinceContact, task.daysSinceContact)
        }
      }

      // Convert to array and sort: deals first, then by deal value, then by contact count
      const organizations = Array.from(orgMap.values())
        .sort((a, b) => {
          // Deals always come first
          if (a.hasDeal && !b.hasDeal) return -1
          if (!a.hasDeal && b.hasDeal) return 1
          // Then sort by deal value
          if (b.totalDealValue !== a.totalDealValue) {
            return b.totalDealValue - a.totalDealValue
          }
          // Then by contact count
          return b.contacts.length - a.contacts.length
        })

      return NextResponse.json({
        organizations,
        totalContacts: formattedTasks.length,
        totalOrganizations: organizations.length,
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
    const body = await request.json()
    const userId = 'demo-user'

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
    const body = await request.json()
    const { id, action, ...updates } = body
    const userId = 'demo-user'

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
      // Account will naturally re-appear in Fresh after threshold days
      if (task) {
        const [account] = await db.select().from(accounts).where(eq(accounts.id, task.accountId))
        const newTouchesCount = (account?.touchesCount || 0) + 1

        await db.update(accounts)
          .set({
            touchesCount: newTouchesCount,
            lastTouchDate: new Date(), // Reset last touch to now
            updatedAt: new Date(),
          })
          .where(eq(accounts.id, task.accountId))

        // Record the category change in history
        await db.insert(categoryHistory).values({
          id: generateId(),
          accountId: task.accountId,
          userId,
          fromCategory: task.category,
          toCategory: 'fresh',
          reason: `Completed touch #${newTouchesCount}`,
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
