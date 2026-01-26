import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { customTasks, accounts } from '@/lib/db/schema'
import { eq, and, ne } from 'drizzle-orm'
import { v4 as uuid } from 'uuid'
import { requireAuth } from '@/lib/auth-helpers'

// GET /api/custom-tasks - List all pending custom tasks
export async function GET() {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const tasks = await db
      .select({
        id: customTasks.id,
        accountId: customTasks.accountId,
        priority: customTasks.priority,
        description: customTasks.description,
        dueDate: customTasks.dueDate,
        status: customTasks.status,
        completedAt: customTasks.completedAt,
        createdAt: customTasks.createdAt,
        accountName: accounts.name,
        accountCompany: accounts.company,
      })
      .from(customTasks)
      .leftJoin(accounts, eq(customTasks.accountId, accounts.id))
      .where(and(
        eq(customTasks.userId, userId),
        eq(customTasks.status, 'pending')
      ))
      .orderBy(customTasks.dueDate)

    return NextResponse.json({ tasks })
  } catch (error) {
    console.error('Error fetching custom tasks:', error)
    return NextResponse.json({ error: 'Failed to fetch tasks' }, { status: 500 })
  }
}

// POST /api/custom-tasks - Create a new custom task
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const body = await request.json()
    const { accountId, priority, description, dueDate } = body

    if (!accountId || !description || !dueDate) {
      return NextResponse.json(
        { error: 'Missing required fields: accountId, description, dueDate' },
        { status: 400 }
      )
    }

    const validPriorities = ['fire', 'fresh', 'forgotten']
    if (!validPriorities.includes(priority)) {
      return NextResponse.json(
        { error: 'Invalid priority. Must be fire, fresh, or forgotten' },
        { status: 400 }
      )
    }

    const newTask = {
      id: uuid(),
      accountId,
      userId,
      priority: priority as 'fire' | 'fresh' | 'forgotten',
      description,
      dueDate: new Date(dueDate),
      status: 'pending' as const,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    await db.insert(customTasks).values(newTask)

    return NextResponse.json({ task: newTask }, { status: 201 })
  } catch (error) {
    console.error('Error creating custom task:', error)
    return NextResponse.json({ error: 'Failed to create task' }, { status: 500 })
  }
}
