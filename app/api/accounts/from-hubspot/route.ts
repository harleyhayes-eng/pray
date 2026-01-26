import { NextRequest, NextResponse } from 'next/server'
import { db, accounts, generateId } from '@/lib/db'
import { eq, or, like } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'

const HUBSPOT_API_BASE = 'https://api.hubapi.com'

// Parse HubSpot URL to extract ID and type
function parseHubSpotUrl(url: string): { id: string; type: 'contact' | 'lead' | 'company'; rawId: string } | null {
  try {
    // URLs look like:
    // https://app.hubspot.com/contacts/2592247/record/0-1/12345 (contact)
    // https://app.hubspot.com/contacts/2592247/record/0-2/12345 (company)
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

    // 0-1 is contact, 0-2 is company, 0-136 is lead
    let type: 'contact' | 'lead' | 'company'
    let id: string

    if (recordType === '0-136') {
      type = 'lead'
      id = `lead-${recordId}`
    } else if (recordType === '0-2') {
      type = 'company'
      id = `company-${recordId}`
    } else {
      type = 'contact'
      id = recordId
    }

    return { id, type, rawId: recordId }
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

// Fetch company details from HubSpot
async function fetchHubSpotCompany(companyId: string, accessToken: string) {
  const response = await fetch(
    `${HUBSPOT_API_BASE}/crm/v3/objects/companies/${companyId}?properties=name,domain,phone,city,state`,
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
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const { hubspotUrl } = await request.json()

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

    const { id: hubspotId, type, rawId } = parsed

    // First check if account already exists by hubspotId
    const existingByHubspotId = await db.select()
      .from(accounts)
      .where(eq(accounts.hubspotId, hubspotId))

    if (existingByHubspotId.length > 0) {
      // For company URLs, show the org name instead of contact name
      const displayName = type === 'company' && existingByHubspotId[0].company
        ? existingByHubspotId[0].company
        : existingByHubspotId[0].name

      return NextResponse.json({
        account: {
          id: existingByHubspotId[0].id,
          name: displayName,
          company: existingByHubspotId[0].company,
          email: existingByHubspotId[0].email,
        },
        isNew: false,
        matchedBy: 'hubspotId',
        isOrg: type === 'company',
      })
    }

    // Fetch details from HubSpot
    const accessToken = process.env.HUBSPOT_ACCESS_TOKEN

    let name = ''
    let company = ''
    let email = ''
    let phone = ''

    if (accessToken) {
      if (type === 'company') {
        const companyData = await fetchHubSpotCompany(rawId, accessToken)
        if (companyData?.properties) {
          name = companyData.properties.name || ''
          company = companyData.properties.name || ''
          // Companies don't have email directly, just domain
        }
      } else if (type === 'lead') {
        const leadData = await fetchHubSpotLead(hubspotId, accessToken)
        if (leadData?.properties) {
          name = leadData.properties.hs_lead_name || ''
          company = leadData.properties.hs_company_name || ''
          email = leadData.properties.email || ''
          phone = leadData.properties.phone || ''
        }
      } else {
        const contactData = await fetchHubSpotContact(rawId, accessToken)
        if (contactData?.properties) {
          const firstName = contactData.properties.firstname || ''
          const lastName = contactData.properties.lastname || ''
          name = [firstName, lastName].filter(Boolean).join(' ') || contactData.properties.email || ''
          company = contactData.properties.company || ''
          email = contactData.properties.email || ''
          phone = contactData.properties.phone || ''
        }
      }
    }

    // Try to match existing account by email or company name
    let existingAccount = null
    let matchedBy = ''

    // Match by email first (most specific)
    if (email) {
      const byEmail = await db.select()
        .from(accounts)
        .where(eq(accounts.email, email))

      if (byEmail.length > 0) {
        existingAccount = byEmail[0]
        matchedBy = 'email'
      }
    }

    // Match by company name if no email match
    if (!existingAccount && company) {
      const byCompany = await db.select()
        .from(accounts)
        .where(eq(accounts.company, company))

      if (byCompany.length > 0) {
        existingAccount = byCompany[0]
        matchedBy = 'company'
      }
    }

    // Match by name if company record and no other match
    if (!existingAccount && type === 'company' && name) {
      // Try exact match first
      const byName = await db.select()
        .from(accounts)
        .where(eq(accounts.company, name))

      if (byName.length > 0) {
        existingAccount = byName[0]
        matchedBy = 'companyName'
      } else {
        // Try matching accounts where name contains the company name
        const byNameLike = await db.select()
          .from(accounts)
          .where(like(accounts.name, `%${name}%`))

        if (byNameLike.length > 0) {
          existingAccount = byNameLike[0]
          matchedBy = 'nameLike'
        }
      }
    }

    // If we found an existing account, update it with the hubspotId and URL
    if (existingAccount) {
      await db.update(accounts)
        .set({
          hubspotId,
          hubspotUrl: hubspotUrl, // Store the original URL
          updatedAt: new Date(),
        })
        .where(eq(accounts.id, existingAccount.id))

      // For company URLs, return the org name as the display name
      const displayName = type === 'company' && existingAccount.company
        ? existingAccount.company
        : existingAccount.name

      return NextResponse.json({
        account: {
          id: existingAccount.id,
          name: displayName,
          company: existingAccount.company,
          email: existingAccount.email,
        },
        isNew: false,
        matchedBy,
        linkedHubspotId: hubspotId,
        isOrg: type === 'company',
      })
    }

    // No existing account found - create a new one
    const newAccountId = generateId()

    // For company URLs, use company name as the primary name
    const accountName = type === 'company'
      ? (company || name || `HubSpot ${type}`)
      : (name || company || `HubSpot ${type}`)

    const newAccount = {
      id: newAccountId,
      userId,
      hubspotId,
      hubspotUrl: hubspotUrl, // Store the original URL
      name: accountName,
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
      isOrg: type === 'company',
    })
  } catch (error) {
    console.error('Error processing HubSpot URL:', error)
    return NextResponse.json(
      { error: 'Failed to process HubSpot URL' },
      { status: 500 }
    )
  }
}
