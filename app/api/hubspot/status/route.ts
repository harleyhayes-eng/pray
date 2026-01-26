import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { hubspotConnections } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'

// GET /api/hubspot/status - Check HubSpot connection status
export async function GET() {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const [connection] = await db.select()
      .from(hubspotConnections)
      .where(eq(hubspotConnections.userId, userId))

    if (!connection) {
      return NextResponse.json({
        connected: false,
        portalId: null,
      })
    }

    // Check if token is expired
    const now = Math.floor(Date.now() / 1000)
    const isExpired = connection.expiresAt < now

    return NextResponse.json({
      connected: true,
      portalId: connection.portalId,
      isExpired,
      expiresAt: connection.expiresAt,
    })
  } catch (error) {
    console.error('HubSpot status error:', error)
    return NextResponse.json(
      { error: 'Failed to check HubSpot status' },
      { status: 500 }
    )
  }
}
