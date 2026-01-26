import { NextRequest, NextResponse } from 'next/server'
import { db, accounts } from '@/lib/db'
import { eq, and, desc } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'

// GET /api/archived - List all archived (forgotten) accounts
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const archivedAccounts = await db
      .select()
      .from(accounts)
      .where(and(
        eq(accounts.userId, userId),
        eq(accounts.isIgnored, true)
      ))
      .orderBy(desc(accounts.updatedAt))

    return NextResponse.json({ accounts: archivedAccounts })
  } catch (error) {
    console.error('Error fetching archived accounts:', error)
    return NextResponse.json(
      { error: 'Failed to fetch archived accounts' },
      { status: 500 }
    )
  }
}

// PATCH /api/archived - Restore an archived account
export async function PATCH(request: NextRequest) {
  try {
    const { accountId, action } = await request.json()

    if (!accountId) {
      return NextResponse.json(
        { error: 'Account ID is required' },
        { status: 400 }
      )
    }

    if (action === 'restore') {
      await db.update(accounts)
        .set({
          isIgnored: false,
          category: 'fresh', // Restore to fresh category
          updatedAt: new Date(),
        })
        .where(eq(accounts.id, accountId))

      return NextResponse.json({ success: true })
    }

    if (action === 'delete') {
      // Permanently delete the account (optional - only if user really wants it gone)
      await db.delete(accounts)
        .where(eq(accounts.id, accountId))

      return NextResponse.json({ success: true })
    }

    return NextResponse.json(
      { error: 'Invalid action' },
      { status: 400 }
    )
  } catch (error) {
    console.error('Error updating archived account:', error)
    return NextResponse.json(
      { error: 'Failed to update archived account' },
      { status: 500 }
    )
  }
}
