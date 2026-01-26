import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { hubspotConnections, syncStatus } from '@/lib/db/schema'
import { eq, and } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'

// POST /api/hubspot/disconnect - Disconnect HubSpot
export async function POST() {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    // Delete the HubSpot connection
    await db.delete(hubspotConnections)
      .where(eq(hubspotConnections.userId, userId))

    // Update sync status for hubspot to disconnected
    await db.update(syncStatus)
      .set({
        isConnected: false,
        updatedAt: new Date(),
      })
      .where(and(
        eq(syncStatus.userId, userId),
        eq(syncStatus.source, 'hubspot')
      ))

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('HubSpot disconnect error:', error)
    return NextResponse.json(
      { error: 'Failed to disconnect HubSpot' },
      { status: 500 }
    )
  }
}
