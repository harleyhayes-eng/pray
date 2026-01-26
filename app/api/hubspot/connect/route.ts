import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth-helpers'

// GET /api/hubspot/connect - Redirect to HubSpot OAuth
export async function GET() {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error

    const clientId = process.env.HUBSPOT_CLIENT_ID
    if (!clientId) {
      return NextResponse.json(
        { error: 'HubSpot client ID not configured' },
        { status: 500 }
      )
    }

    const redirectUri = `${process.env.NEXTAUTH_URL}/api/hubspot/callback`
    const scopes = [
      'crm.objects.contacts.read',
      'crm.objects.deals.read',
      'crm.objects.companies.read',
      'sales-email-read',
    ].join(' ')

    const authUrl = new URL('https://app.hubspot.com/oauth/authorize')
    authUrl.searchParams.set('client_id', clientId)
    authUrl.searchParams.set('redirect_uri', redirectUri)
    authUrl.searchParams.set('scope', scopes)

    return NextResponse.redirect(authUrl.toString())
  } catch (error) {
    console.error('HubSpot connect error:', error)
    return NextResponse.json(
      { error: 'Failed to initiate HubSpot connection' },
      { status: 500 }
    )
  }
}
