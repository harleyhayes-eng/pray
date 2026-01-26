import { NextRequest, NextResponse } from 'next/server'
import { db, generateId } from '@/lib/db'
import { hubspotConnections } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'

// GET /api/hubspot/callback - Handle HubSpot OAuth callback
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) {
      // Redirect to signin if not authenticated
      return NextResponse.redirect(`${process.env.NEXTAUTH_URL}/auth/signin`)
    }
    const { userId } = auth

    const searchParams = request.nextUrl.searchParams
    const code = searchParams.get('code')
    const error = searchParams.get('error')

    if (error) {
      console.error('HubSpot OAuth error:', error)
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL}/settings?hubspot_error=${encodeURIComponent(error)}`
      )
    }

    if (!code) {
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL}/settings?hubspot_error=missing_code`
      )
    }

    // Exchange code for tokens
    const redirectUri = `${process.env.NEXTAUTH_URL}/api/hubspot/callback`
    const tokenResponse = await fetch('https://api.hubapi.com/oauth/v1/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: process.env.HUBSPOT_CLIENT_ID!,
        client_secret: process.env.HUBSPOT_CLIENT_SECRET!,
        redirect_uri: redirectUri,
        code,
      }),
    })

    if (!tokenResponse.ok) {
      const errorData = await tokenResponse.text()
      console.error('HubSpot token exchange error:', errorData)
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL}/settings?hubspot_error=token_exchange_failed`
      )
    }

    const tokens = await tokenResponse.json()
    const { access_token, refresh_token, expires_in } = tokens

    // Get portal ID from access token info
    const tokenInfoResponse = await fetch(
      `https://api.hubapi.com/oauth/v1/access-tokens/${access_token}`
    )

    if (!tokenInfoResponse.ok) {
      console.error('Failed to get HubSpot token info')
      return NextResponse.redirect(
        `${process.env.NEXTAUTH_URL}/settings?hubspot_error=token_info_failed`
      )
    }

    const tokenInfo = await tokenInfoResponse.json()
    const portalId = tokenInfo.hub_id?.toString() || ''

    // Calculate expiration timestamp
    const expiresAt = Math.floor(Date.now() / 1000) + expires_in

    // Check if connection already exists for this user
    const [existing] = await db.select()
      .from(hubspotConnections)
      .where(eq(hubspotConnections.userId, userId))

    if (existing) {
      // Update existing connection
      await db.update(hubspotConnections)
        .set({
          portalId,
          accessToken: access_token,
          refreshToken: refresh_token,
          expiresAt,
          updatedAt: new Date(),
        })
        .where(eq(hubspotConnections.userId, userId))
    } else {
      // Create new connection
      await db.insert(hubspotConnections).values({
        id: generateId(),
        userId,
        portalId,
        accessToken: access_token,
        refreshToken: refresh_token,
        expiresAt,
      })
    }

    return NextResponse.redirect(
      `${process.env.NEXTAUTH_URL}/settings?hubspot_connected=true`
    )
  } catch (error) {
    console.error('HubSpot callback error:', error)
    return NextResponse.redirect(
      `${process.env.NEXTAUTH_URL}/settings?hubspot_error=callback_failed`
    )
  }
}
