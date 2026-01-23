import { NextRequest, NextResponse } from 'next/server'
import { getNylasAuthUrl, exchangeNylasCode } from '@/lib/integrations/nylas'
import { db, syncStatus, generateId } from '@/lib/db'
import { eq, and } from 'drizzle-orm'

const DEMO_USER_ID = 'demo-user'

// GET /api/auth/nylas - Start OAuth flow or handle callback
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const error = searchParams.get('error')

  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3002'
  const redirectUri = `${baseUrl}/api/auth/nylas`

  // Handle OAuth callback
  if (code) {
    try {
      const { grantId, email } = await exchangeNylasCode(code, redirectUri)

      // Store grant ID in sync_status table
      const existing = await db.select()
        .from(syncStatus)
        .where(and(
          eq(syncStatus.userId, DEMO_USER_ID),
          eq(syncStatus.source, 'email')
        ))

      if (existing.length === 0) {
        await db.insert(syncStatus).values({
          id: generateId(),
          userId: DEMO_USER_ID,
          source: 'email',
          syncCursor: grantId, // Store grant ID in syncCursor field
          isConnected: true,
        })
      } else {
        await db.update(syncStatus)
          .set({
            syncCursor: grantId,
            isConnected: true,
            updatedAt: new Date(),
          })
          .where(and(
            eq(syncStatus.userId, DEMO_USER_ID),
            eq(syncStatus.source, 'email')
          ))
      }

      // Redirect back to settings with success
      return NextResponse.redirect(`${baseUrl}/settings?connected=gmail`)
    } catch (err) {
      console.error('Nylas callback error:', err)
      return NextResponse.redirect(`${baseUrl}/settings?error=gmail_auth_failed`)
    }
  }

  // Handle error from OAuth
  if (error) {
    return NextResponse.redirect(`${baseUrl}/settings?error=${error}`)
  }

  // Start OAuth flow
  try {
    const authUrl = getNylasAuthUrl(redirectUri)
    return NextResponse.redirect(authUrl)
  } catch (err) {
    console.error('Failed to generate auth URL:', err)
    return NextResponse.redirect(`${baseUrl}/settings?error=config_missing`)
  }
}

// POST /api/auth/nylas - Disconnect
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { action } = body

    if (action === 'disconnect') {
      await db.update(syncStatus)
        .set({
          syncCursor: null,
          isConnected: false,
          updatedAt: new Date(),
        })
        .where(and(
          eq(syncStatus.userId, DEMO_USER_ID),
          eq(syncStatus.source, 'email')
        ))

      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (error) {
    console.error('Nylas disconnect error:', error)
    return NextResponse.json({ error: 'Failed to disconnect' }, { status: 500 })
  }
}
