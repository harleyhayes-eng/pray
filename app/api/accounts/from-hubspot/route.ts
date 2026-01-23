import { NextRequest, NextResponse } from 'next/server'
import { db, accounts, generateId } from '@/lib/db'
import { eq } from 'drizzle-orm'

const HUBSPOT_API_BASE = 'https://api.hubapi.com'

// Parse HubSpot URL to extract ID and type
function parseHubSpotUrl(url: string): { id: string; type: 'contact' | 'lead' } | null {
  try {
    // URLs look like:
    // https://app.hubspot.com/contacts/2592247/record/0-1/12345 (contact)
    // https://app.hubspot.com/contacts/2592247/record/0-136/12345 (lead)
    const urlObj = new URL(url)
    const pathParts = urlObj.pathname.split('/')

    // Find the record type and ID
    const recordIndex = pathParts.indexOf('record')
    if (recordIndex === -1 || recordIndex + 2 >= pathParts.length) {
      return null
    }

    const recordType = pathParts[recordIndex + 1]
    const recordId = pathParts[recordIndex + 2]

    if (!recordId) return null

    // 0-1 is contact, 0-136 is lead
    const type = recordType === '0-136' ? 'lead' : 'contact'
    const id = type === 'lead' ? `lead-${recordId}` : recordId

    return { id, type }
  } catch {
    return null
  }
}

// Fetch contact details from HubSpot
async function fetchHubSpotContact(contactId: string, accessToken: string) {
  const response = await fetch(
    `${HUBSPOT_API_BASE}/crm/v3/objects/contacts/${contactId}?properties=email,firstname,lastname,company,phone`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  )

  if (!response.ok) {
    return null
  }

  return response.json()
}

// Fetch lead details from HubSpot
async function fetchHubSpotLead(leadId: string, accessToken: string) {
  // Remove the 'lead-' prefix if present
  const cleanId = leadId.replace('lead-', '')

  const response = await fetch(
    `${HUBSPOT_API_BASE}/crm/v3/objects/0-136/${cleanId}?properties=hs_lead_name,hs_company_name,email,phone`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  )

  if (!response.ok) {
    return null
  }

  return response.json()
}

export async function POST(request: NextRequest) {
  try {
    const { hubspotUrl } = await request.json()
    const userId = 'demo-user'

    if (!hubspotUrl) {
      return NextResponse.json(
        { error: 'HubSpot URL is required' },
        { status: 400 }
      )
    }

    // Parse the URL
    const parsed = parseHubSpotUrl(hubspotUrl)
    if (!parsed) {
      return NextResponse.json(
        { error: 'Invalid HubSpot URL format' },
        { status: 400 }
      )
    }

    const { id: hubspotId, type } = parsed

    // Check if account already exists
    const existing = await db.select()
      .from(accounts)
      .where(eq(accounts.hubspotId, hubspotId))

    if (existing.length > 0) {
      return NextResponse.json({
        account: {
          id: existing[0].id,
          name: existing[0].name,
          company: existing[0].company,
          email: existing[0].email,
        },
        isNew: false,
      })
    }

    // Fetch details from HubSpot
    const accessToken = process.env.HUBSPOT_ACCESS_TOKEN
    if (!accessToken) {
      // Create account with minimal info if no HubSpot access
      const newAccountId = generateId()
      const newAccount = {
        id: newAccountId,
        userId,
        hubspotId,
        name: `HubSpot ${type} ${hubspotId}`,
        category: 'fresh' as const,
      }

      await db.insert(accounts).values(newAccount)

      return NextResponse.json({
        account: {
          id: newAccountId,
          name: newAccount.name,
          company: null,
          email: null,
        },
        isNew: true,
        needsSync: true,
      })
    }

    // Fetch from HubSpot
    let name = ''
    let company = ''
    let email = ''
    let phone = ''

    if (type === 'lead') {
      const leadData = await fetchHubSpotLead(hubspotId, accessToken)
      if (leadData?.properties) {
        name = leadData.properties.hs_lead_name || ''
        company = leadData.properties.hs_company_name || ''
        email = leadData.properties.email || ''
        phone = leadData.properties.phone || ''
      }
    } else {
      const contactData = await fetchHubSpotContact(hubspotId, accessToken)
      if (contactData?.properties) {
        const firstName = contactData.properties.firstname || ''
        const lastName = contactData.properties.lastname || ''
        name = [firstName, lastName].filter(Boolean).join(' ') || contactData.properties.email || ''
        company = contactData.properties.company || ''
        email = contactData.properties.email || ''
        phone = contactData.properties.phone || ''
      }
    }

    // Create the account
    const newAccountId = generateId()
    const newAccount = {
      id: newAccountId,
      userId,
      hubspotId,
      name: name || company || `HubSpot ${type}`,
      company: company || null,
      email: email || null,
      phone: phone || null,
      category: 'fresh' as const,
    }

    await db.insert(accounts).values(newAccount)

    return NextResponse.json({
      account: {
        id: newAccountId,
        name: newAccount.name,
        company: newAccount.company,
        email: newAccount.email,
      },
      isNew: true,
    })
  } catch (error) {
    console.error('Error processing HubSpot URL:', error)
    return NextResponse.json(
      { error: 'Failed to process HubSpot URL' },
      { status: 500 }
    )
  }
}
