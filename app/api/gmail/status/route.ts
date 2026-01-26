import { NextResponse } from 'next/server'
import { db, authAccounts } from '@/lib/db'
import { eq, and } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'

export async function GET() {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    // Check if there's a Google auth account with tokens
    const [account] = await db.select()
      .from(authAccounts)
      .where(and(
        eq(authAccounts.userId, userId),
        eq(authAccounts.provider, 'google')
      ))

    const connected = !!(account?.accessToken)

    return NextResponse.json({
      connected,
      email: connected ? account?.providerAccountId : null,
    })
  } catch (error) {
    console.error('Gmail status check error:', error)
    return NextResponse.json({ connected: false }, { status: 500 })
  }
}
