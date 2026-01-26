import { NextResponse } from 'next/server'
import { db, authAccounts, syncStatus } from '@/lib/db'
import { eq, and } from 'drizzle-orm'

const DEMO_USER_ID = 'demo-user'

export async function POST() {
  try {
    // Remove the Google auth account tokens
    await db.delete(authAccounts)
      .where(and(
        eq(authAccounts.userId, DEMO_USER_ID),
        eq(authAccounts.provider, 'google')
      ))

    // Update sync status to disconnected
    await db.update(syncStatus)
      .set({
        isConnected: false,
        updatedAt: new Date(),
      })
      .where(and(
        eq(syncStatus.userId, DEMO_USER_ID),
        eq(syncStatus.source, 'email')
      ))

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Gmail disconnect error:', error)
    return NextResponse.json({ error: 'Failed to disconnect' }, { status: 500 })
  }
}
