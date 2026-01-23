import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { customTasks } from '@/lib/db/schema'
import { eq, and } from 'drizzle-orm'

const DEMO_USER_ID = 'demo-user'

// PATCH /api/custom-tasks/[id] - Update task (mark complete)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()
    const { status } = body

    if (status === 'completed') {
      await db
        .update(customTasks)
        .set({
          status: 'completed',
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(
          eq(customTasks.id, id),
          eq(customTasks.userId, DEMO_USER_ID)
        ))
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error updating custom task:', error)
    return NextResponse.json({ error: 'Failed to update task' }, { status: 500 })
  }
}

// DELETE /api/custom-tasks/[id] - Delete task
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params

    await db
      .delete(customTasks)
      .where(and(
        eq(customTasks.id, id),
        eq(customTasks.userId, DEMO_USER_ID)
      ))

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting custom task:', error)
    return NextResponse.json({ error: 'Failed to delete task' }, { status: 500 })
  }
}
