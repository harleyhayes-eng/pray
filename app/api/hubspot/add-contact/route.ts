import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { accounts, tasks, generateId } from '@/lib/db'
import { eq, and } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'
import type { AccountCategory } from '@/lib/db/schema'

const HUBSPOT_API_BASE = 'https://api.hubapi.com'

// POST /api/hubspot/add-contact - Add a HubSpot contact as an account
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const body = await request.json()
    const { hubspotId, category } = body as { hubspotId: string; category: AccountCategory }

    if (!hubspotId) {
      return NextResponse.json({ error: 'HubSpot ID is required' }, { status: 400 })
    }

    const accessToken = process.env.HUBSPOT_ACCESS_TOKEN
    if (!accessToken) {
      return NextResponse.json({ error: 'HubSpot not configured' }, { status: 500 })
    }

    // Check if account already exists
    const existing = await db.select()
      .from(accounts)
      .where(and(
        eq(accounts.userId, userId),
        eq(accounts.hubspotId, hubspotId)
      ))

    if (existing.length > 0) {
      return NextResponse.json({
        error: 'This contact is already in Follow Up Fairy',
        account: existing[0]
      }, { status: 409 })
    }

    // Fetch full contact details from HubSpot
    const contactResponse = await fetch(
      `${HUBSPOT_API_BASE}/crm/v3/objects/contacts/${hubspotId}?properties=email,firstname,lastname,company,phone,hubspot_owner_assigneddate,hs_last_sales_activity_date`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    )

    if (!contactResponse.ok) {
      return NextResponse.json({ error: 'Failed to fetch contact from HubSpot' }, { status: 500 })
    }

    const contact = await contactResponse.json()

    // Get portal ID for URL
    const portalResponse = await fetch(`${HUBSPOT_API_BASE}/account-info/v3/details`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    })
    const portalData = await portalResponse.json()
    const portalId = portalData.portalId

    const name = [contact.properties.firstname, contact.properties.lastname]
      .filter(Boolean)
      .join(' ') || contact.properties.email || 'Unknown'

    const hubspotUrl = `https://app.hubspot.com/contacts/${portalId}/record/0-1/${hubspotId}`

    const lastActivityDate = contact.properties.hs_last_sales_activity_date
      ? new Date(contact.properties.hs_last_sales_activity_date)
      : null

    const ownershipAssignedAt = contact.properties.hubspot_owner_assigneddate
      ? new Date(contact.properties.hubspot_owner_assigneddate)
      : null

    const daysSinceContact = lastActivityDate
      ? Math.floor((Date.now() - lastActivityDate.getTime()) / (1000 * 60 * 60 * 24))
      : 0

    // Create the account
    const newAccountId = generateId()
    await db.insert(accounts).values({
      id: newAccountId,
      userId,
      hubspotId,
      hubspotUrl,
      name,
      email: contact.properties.email,
      company: contact.properties.company,
      phone: contact.properties.phone,
      category: category || 'fresh',
      lastTouchDate: lastActivityDate,
      ownershipAssignedAt,
    })

    // Create a task for this account
    await db.insert(tasks).values({
      id: generateId(),
      accountId: newAccountId,
      userId,
      category: category || 'fresh',
      title: category === 'fire' ? 'Urgent: respond to this contact'
           : category === 'forgotten' ? 'Revive or forget this contact'
           : 'Time for a fresh touch',
      description: `Manually added from HubSpot`,
      source: 'hubspot',
      daysSinceContact,
      status: 'pending',
    })

    // Fetch the created account to return
    const [newAccount] = await db.select()
      .from(accounts)
      .where(eq(accounts.id, newAccountId))

    return NextResponse.json({
      success: true,
      account: newAccount,
      message: `Added ${name} to ${category || 'fresh'} section`
    })
  } catch (error) {
    console.error('Error adding HubSpot contact:', error)
    return NextResponse.json({ error: 'Failed to add contact' }, { status: 500 })
  }
}
