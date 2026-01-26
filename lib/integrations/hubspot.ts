import { db, accounts, activities, generateId } from '@/lib/db'
import { hubspotConnections } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { getDaysSince } from '@/lib/utils'

const HUBSPOT_API_BASE = 'https://api.hubapi.com'

interface HubSpotContact {
  id: string
  properties: {
    email?: string
    firstname?: string
    lastname?: string
    company?: string
    phone?: string
    hs_lead_status?: string
  }
}

interface HubSpotDeal {
  id: string
  properties: {
    dealname?: string
    amount?: string
    dealstage?: string
    closedate?: string
    pipeline?: string
  }
  associations?: {
    contacts?: { results: { id: string }[] }
    companies?: { results: { id: string }[] }
  }
}

interface HubSpotActivity {
  id: string
  properties: {
    hs_timestamp: string
    hs_activity_type?: string
    hs_body_preview?: string
    hs_email_subject?: string
    hs_email_direction?: string
  }
}

// Get HubSpot connection for a user
async function getHubSpotConnection(userId: string) {
  const [connection] = await db.select()
    .from(hubspotConnections)
    .where(eq(hubspotConnections.userId, userId))
  return connection || null
}

// Refresh HubSpot token if expired
async function refreshHubSpotToken(userId: string): Promise<string | null> {
  const connection = await getHubSpotConnection(userId)
  if (!connection) return null

  const now = Math.floor(Date.now() / 1000)

  // If token is not expired (with 5 minute buffer), return current token
  if (connection.expiresAt > now + 300) {
    return connection.accessToken
  }

  // Token is expired or about to expire, refresh it
  try {
    const response = await fetch('https://api.hubapi.com/oauth/v1/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: process.env.HUBSPOT_CLIENT_ID!,
        client_secret: process.env.HUBSPOT_CLIENT_SECRET!,
        refresh_token: connection.refreshToken,
      }),
    })

    if (!response.ok) {
      console.error('HubSpot token refresh failed:', await response.text())
      return null
    }

    const tokens = await response.json()
    const { access_token, refresh_token, expires_in } = tokens
    const expiresAt = Math.floor(Date.now() / 1000) + expires_in

    // Update tokens in database
    await db.update(hubspotConnections)
      .set({
        accessToken: access_token,
        refreshToken: refresh_token,
        expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(hubspotConnections.userId, userId))

    return access_token
  } catch (error) {
    console.error('Error refreshing HubSpot token:', error)
    return null
  }
}

// Get access token from database, refreshing if needed
async function getAccessToken(userId: string): Promise<string | null> {
  return refreshHubSpotToken(userId)
}

// Get portal ID for a user
async function getPortalId(userId: string): Promise<string | null> {
  const connection = await getHubSpotConnection(userId)
  return connection?.portalId || null
}

// Fetch contacts from HubSpot
async function fetchContacts(accessToken: string): Promise<HubSpotContact[]> {
  const response = await fetch(
    `${HUBSPOT_API_BASE}/crm/v3/objects/contacts?properties=email,firstname,lastname,company,phone,hs_lead_status&limit=100`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  )

  if (!response.ok) {
    throw new Error(`HubSpot API error: ${response.status}`)
  }

  const data = await response.json()
  return data.results || []
}

// Fetch deals from HubSpot
async function fetchDeals(accessToken: string): Promise<HubSpotDeal[]> {
  const response = await fetch(
    `${HUBSPOT_API_BASE}/crm/v3/objects/deals?properties=dealname,amount,dealstage,closedate,pipeline&associations=contacts,companies&limit=100`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  )

  if (!response.ok) {
    throw new Error(`HubSpot API error: ${response.status}`)
  }

  const data = await response.json()
  return data.results || []
}

// Fetch recent activities for a contact
async function fetchActivities(accessToken: string, contactId: string): Promise<HubSpotActivity[]> {
  // First get email association IDs
  const assocResponse = await fetch(
    `${HUBSPOT_API_BASE}/crm/v3/objects/contacts/${contactId}/associations/emails`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  )

  if (!assocResponse.ok) {
    return []
  }

  const assocData = await assocResponse.json()
  const emailIds = (assocData.results || []).map((r: { id: string }) => r.id)

  if (emailIds.length === 0) {
    return []
  }

  // Fetch actual email objects with properties
  const emailActivities: HubSpotActivity[] = []

  for (const emailId of emailIds.slice(0, 10)) { // Limit to 10 most recent
    try {
      const emailResponse = await fetch(
        `${HUBSPOT_API_BASE}/crm/v3/objects/emails/${emailId}?properties=hs_timestamp,hs_activity_type,hs_body_preview,hs_email_subject,hs_email_direction`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      )

      if (emailResponse.ok) {
        const emailData = await emailResponse.json()
        if (emailData && emailData.properties) {
          emailActivities.push({
            id: emailData.id,
            properties: emailData.properties,
          })
        }
      }
    } catch {
      // Skip failed email fetches
    }
  }

  return emailActivities
}

// Determine account category based on activity
function determineCategory(
  lastActivityDate: Date | null,
  hasUnrepliedInbound: boolean,
  dealCloseDate: Date | null,
  dealValue: number | null
): 'fire' | 'fresh' | 'forgotten' {
  const daysSinceContact = getDaysSince(lastActivityDate)

  // Fire: Unreplied messages, deals closing soon, high urgency
  if (hasUnrepliedInbound) return 'fire'
  if (dealCloseDate) {
    const daysUntilClose = getDaysSince(new Date()) - getDaysSince(dealCloseDate)
    if (daysUntilClose <= 7 && daysSinceContact > 3) return 'fire'
  }

  // Fresh: 14-30 days since contact
  if (daysSinceContact >= 14 && daysSinceContact < 30) return 'fresh'

  // Forgotten: 30+ days
  if (daysSinceContact >= 30) return 'forgotten'

  return 'fresh'
}

// Main sync function
export async function syncHubSpot(userId: string): Promise<number> {
  const accessToken = await getAccessToken(userId)

  if (!accessToken) {
    throw new Error('HubSpot not connected. Please authenticate first.')
  }

  // Get portal ID for HubSpot URLs
  const portalId = await getPortalId(userId)
  if (!portalId) {
    throw new Error('HubSpot portal ID not found.')
  }

  let syncedCount = 0

  try {
    // Fetch all contacts
    const contacts = await fetchContacts(accessToken)

    for (const contact of contacts) {
      const name = [contact.properties.firstname, contact.properties.lastname]
        .filter(Boolean)
        .join(' ') || contact.properties.email || 'Unknown'

      // Check if account already exists
      const existing = await db.select()
        .from(accounts)
        .where(eq(accounts.hubspotId, contact.id))

      // Fetch activities for this contact
      const contactActivities = await fetchActivities(accessToken, contact.id)
      const lastActivity = contactActivities[0]
      const lastActivityDate = lastActivity?.properties?.hs_timestamp
        ? new Date(lastActivity.properties.hs_timestamp)
        : null

      // Check for unreplied inbound messages
      const hasUnrepliedInbound = contactActivities.some(
        (a) => a.properties?.hs_email_direction === 'INCOMING'
      )

      const category = determineCategory(lastActivityDate, hasUnrepliedInbound, null, null)

      // Construct HubSpot URL for this contact
      const hubspotUrl = `https://app.hubspot.com/contacts/${portalId}/record/0-1/${contact.id}`

      if (existing.length > 0) {
        // Update existing account
        await db.update(accounts)
          .set({
            name,
            email: contact.properties.email,
            company: contact.properties.company,
            phone: contact.properties.phone,
            category,
            lastTouchDate: lastActivityDate,
            hubspotUrl,
            updatedAt: new Date(),
          })
          .where(eq(accounts.hubspotId, contact.id))
      } else {
        // Create new account
        await db.insert(accounts).values({
          id: generateId(),
          userId,
          hubspotId: contact.id,
          hubspotUrl,
          name,
          email: contact.properties.email,
          company: contact.properties.company,
          phone: contact.properties.phone,
          category,
          lastTouchDate: lastActivityDate,
        })
      }

      // Sync activities
      for (const activity of contactActivities) {
        // Skip activities without required properties
        if (!activity.id || !activity.properties?.hs_timestamp) {
          continue
        }

        const activityExists = await db.select()
          .from(activities)
          .where(eq(activities.externalId, activity.id))

        if (activityExists.length === 0) {
          const accountRecord = await db.select()
            .from(accounts)
            .where(eq(accounts.hubspotId, contact.id))

          if (accountRecord.length > 0) {
            const isIncoming = activity.properties.hs_email_direction === 'INCOMING'
            await db.insert(activities).values({
              id: generateId(),
              accountId: accountRecord[0].id,
              userId,
              source: 'hubspot',
              type: 'email',
              direction: isIncoming ? 'inbound' : 'outbound',
              subject: activity.properties.hs_email_subject || null,
              snippet: activity.properties.hs_body_preview || null,
              externalId: activity.id,
              activityDate: new Date(activity.properties.hs_timestamp),
              needsResponse: isIncoming,
            })
          }
        }
      }

      syncedCount++
    }

    // Also sync deals
    const deals = await fetchDeals(accessToken)
    for (const deal of deals) {
      const contactIds = deal.associations?.contacts?.results?.map((c) => c.id) || []

      for (const contactId of contactIds) {
        const account = await db.select()
          .from(accounts)
          .where(eq(accounts.hubspotId, contactId))

        if (account.length > 0) {
          await db.update(accounts)
            .set({
              dealStage: deal.properties.dealstage,
              dealValue: deal.properties.amount ? parseFloat(deal.properties.amount) : null,
              pipelineId: deal.properties.pipeline,
              updatedAt: new Date(),
            })
            .where(eq(accounts.hubspotId, contactId))
        }
      }
    }

    return syncedCount
  } catch (error) {
    console.error('HubSpot sync error:', error)
    throw error
  }
}

// OAuth URL generator
export function getHubSpotAuthUrl(redirectUri: string): string {
  const clientId = process.env.HUBSPOT_CLIENT_ID
  const scopes = [
    'crm.objects.contacts.read',
    'crm.objects.deals.read',
    'crm.objects.companies.read',
    'sales-email-read',
  ].join(' ')

  return `https://app.hubspot.com/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scopes)}`
}

// Exchange code for tokens
export async function exchangeHubSpotCode(code: string, redirectUri: string) {
  const response = await fetch('https://api.hubapi.com/oauth/v1/token', {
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

  if (!response.ok) {
    throw new Error('Failed to exchange HubSpot code')
  }

  return response.json()
}
