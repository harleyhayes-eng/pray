import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { db, authAccounts, generateId } from '@/lib/db'
import { eq, and } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'

// POST /api/gmail/connect - Store tokens from session to database
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const session = await getServerSession(authOptions) as any

    if (!session?.accessToken) {
      return NextResponse.json(
        { error: 'No access token in session. Please sign in with Google first.' },
        { status: 401 }
      )
    }

    // Check if Google account already exists for user
    const [existing] = await db.select()
      .from(authAccounts)
      .where(and(
        eq(authAccounts.userId, userId),
        eq(authAccounts.provider, 'google')
      ))

    if (existing) {
      // Update existing tokens
      await db.update(authAccounts)
        .set({
          accessToken: session.accessToken,
        })
        .where(eq(authAccounts.id, existing.id))
    } else {
      // Create new auth account for user
      await db.insert(authAccounts).values({
        id: generateId(),
        userId,
        type: 'oauth',
        provider: 'google',
        providerAccountId: session.user?.email || 'unknown',
        accessToken: session.accessToken,
      })
    }

    return NextResponse.json({ success: true, message: 'Gmail connected successfully' })
  } catch (error) {
    console.error('Gmail connect error:', error)
    return NextResponse.json({ error: 'Failed to connect Gmail' }, { status: 500 })
  }
}
