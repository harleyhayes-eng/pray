import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth-helpers'

const HUBSPOT_API_BASE = 'https://api.hubapi.com'

// Parse HubSpot URL to extract object type and ID
function parseHubSpotUrl(url: string): { objectType: string; id: string } | null {
  // Format: https://app.hubspot.com/contacts/PORTAL_ID/record/0-1/CONTACT_ID
  // 0-1 = contact, 0-2 = company
  const match = url.match(/record\/(\d+-\d+)\/(\d+)/)
  if (match) {
    const objectTypeCode = match[1]
    const id = match[2]
    const objectType = objectTypeCode === '0-1' ? 'contacts' : objectTypeCode === '0-2' ? 'companies' : null
    if (objectType) {
      return { objectType, id }
    }
  }
  return null
}

// GET /api/hubspot/search?q=query - Search HubSpot contacts
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error

    const searchParams = request.nextUrl.searchParams
    const query = searchParams.get('q')

    if (!query || query.length < 2) {
      return NextResponse.json({ contacts: [] })
    }

    const accessToken = process.env.HUBSPOT_ACCESS_TOKEN
    if (!accessToken) {
      return NextResponse.json({ error: 'HubSpot not configured' }, { status: 500 })
    }

    // Get portal ID for URLs
    const portalResponse = await fetch(`${HUBSPOT_API_BASE}/account-info/v3/details`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    })
    const portalData = await portalResponse.json()
    const portalId = portalData.portalId

    // Check if query is a HubSpot URL
    const parsedUrl = parseHubSpotUrl(query)
    if (parsedUrl) {
      // Fetch by ID directly
      if (parsedUrl.objectType === 'companies') {
        // Fetch company and its associated contacts
        const companyResponse = await fetch(
          `${HUBSPOT_API_BASE}/crm/v3/objects/companies/${parsedUrl.id}?properties=name,domain`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
          }
        )

        if (!companyResponse.ok) {
          return NextResponse.json({ contacts: [], message: 'Company not found' })
        }

        const company = await companyResponse.json()

        // Get contacts associated with this company
        const assocResponse = await fetch(
          `${HUBSPOT_API_BASE}/crm/v3/objects/companies/${parsedUrl.id}/associations/contacts`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
          }
        )

        const contacts = []
        if (assocResponse.ok) {
          const assocData = await assocResponse.json()
          const contactIds = (assocData.results || []).map((r: { id: string }) => r.id)

          // Fetch each contact's details
          for (const contactId of contactIds.slice(0, 20)) {
            const contactResponse = await fetch(
              `${HUBSPOT_API_BASE}/crm/v3/objects/contacts/${contactId}?properties=email,firstname,lastname,company,phone,hubspot_owner_assigneddate`,
              {
                headers: {
                  Authorization: `Bearer ${accessToken}`,
                  'Content-Type': 'application/json',
                },
              }
            )
            if (contactResponse.ok) {
              const contact = await contactResponse.json()
              contacts.push({
                hubspotId: contact.id,
                name: [contact.properties.firstname, contact.properties.lastname].filter(Boolean).join(' ') || contact.properties.email || 'Unknown',
                email: contact.properties.email,
                company: contact.properties.company || company.properties.name,
                phone: contact.properties.phone,
                hubspotUrl: `https://app.hubspot.com/contacts/${portalId}/record/0-1/${contact.id}`,
                ownershipAssignedAt: contact.properties.hubspot_owner_assigneddate,
              })
            }
          }
        }

        if (contacts.length === 0) {
          return NextResponse.json({
            contacts: [],
            message: `Found company "${company.properties.name}" but no associated contacts. Search by contact name instead.`
          })
        }

        return NextResponse.json({ contacts })
      } else {
        // Fetch contact directly
        const contactResponse = await fetch(
          `${HUBSPOT_API_BASE}/crm/v3/objects/contacts/${parsedUrl.id}?properties=email,firstname,lastname,company,phone,hubspot_owner_assigneddate`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
          }
        )

        if (!contactResponse.ok) {
          return NextResponse.json({ contacts: [], message: 'Contact not found' })
        }

        const contact = await contactResponse.json()
        return NextResponse.json({
          contacts: [{
            hubspotId: contact.id,
            name: [contact.properties.firstname, contact.properties.lastname].filter(Boolean).join(' ') || contact.properties.email || 'Unknown',
            email: contact.properties.email,
            company: contact.properties.company,
            phone: contact.properties.phone,
            hubspotUrl: `https://app.hubspot.com/contacts/${portalId}/record/0-1/${contact.id}`,
            ownershipAssignedAt: contact.properties.hubspot_owner_assigneddate,
          }]
        })
      }
    }

    // Regular search by name/email
    const response = await fetch(`${HUBSPOT_API_BASE}/crm/v3/objects/contacts/search`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        properties: ['email', 'firstname', 'lastname', 'company', 'phone', 'hubspot_owner_id', 'hubspot_owner_assigneddate'],
        limit: 20,
      }),
    })

    if (!response.ok) {
      const error = await response.text()
      console.error('HubSpot search error:', error)
      return NextResponse.json({ error: 'Failed to search HubSpot' }, { status: 500 })
    }

    const data = await response.json()

    const contacts = (data.results || []).map((contact: {
      id: string
      properties: {
        email?: string
        firstname?: string
        lastname?: string
        company?: string
        phone?: string
        hubspot_owner_assigneddate?: string
      }
    }) => ({
      hubspotId: contact.id,
      name: [contact.properties.firstname, contact.properties.lastname].filter(Boolean).join(' ') || contact.properties.email || 'Unknown',
      email: contact.properties.email,
      company: contact.properties.company,
      phone: contact.properties.phone,
      hubspotUrl: `https://app.hubspot.com/contacts/${portalId}/record/0-1/${contact.id}`,
      ownershipAssignedAt: contact.properties.hubspot_owner_assigneddate,
    }))

    return NextResponse.json({ contacts })
  } catch (error) {
    console.error('Error searching HubSpot:', error)
    return NextResponse.json({ error: 'Failed to search HubSpot' }, { status: 500 })
  }
}
