import { db, accounts, activities, tasks, customTasks, generateId } from '@/lib/db'
import { hubspotConnections, deals } from '@/lib/db/schema'
import type { DealStage } from '@/lib/db/schema'
import { and, eq, isNotNull, notInArray, inArray, sql } from 'drizzle-orm'
import { getDaysSince } from '@/lib/utils'
import fs from 'fs'
import path from 'path'

const HUBSPOT_API_BASE = 'https://api.hubapi.com'
const OWNER_NAME = 'Harley Hayes'

// Create automatic backup before sync
function createBackup() {
  try {
    const dataDir = path.join(process.cwd(), 'data')
    const dbPath = path.join(dataDir, 'follow-up-fairy.db')

    if (fs.existsSync(dbPath)) {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
      const backupPath = path.join(dataDir, `follow-up-fairy.db.backup-${timestamp}`)
      fs.copyFileSync(dbPath, backupPath)
      console.log(`Created backup: ${backupPath}`)

      // Keep only last 5 backups
      const backups = fs.readdirSync(dataDir)
        .filter(f => f.startsWith('follow-up-fairy.db.backup-'))
        .sort()
        .reverse()

      for (const old of backups.slice(5)) {
        fs.unlinkSync(path.join(dataDir, old))
      }
    }
  } catch (error) {
    console.warn('Could not create backup:', error)
  }
}

interface HubSpotOwner {
  id: string
  firstName: string
  lastName: string
  email: string
}

interface HubSpotContact {
  id: string
  properties: {
    email?: string
    firstname?: string
    lastname?: string
    company?: string
    phone?: string
    hs_lead_status?: string
    hubspot_owner_assigneddate?: string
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
// Falls back to HUBSPOT_ACCESS_TOKEN env var if OAuth not configured
async function getAccessToken(userId: string): Promise<string | null> {
  // First try OAuth token from database
  const oauthToken = await refreshHubSpotToken(userId)
  if (oauthToken) {
    return oauthToken
  }

  // Fall back to personal access token from environment
  const patToken = process.env.HUBSPOT_ACCESS_TOKEN
  if (patToken) {
    console.log('Using HUBSPOT_ACCESS_TOKEN from environment')
    return patToken
  }

  return null
}

// Get portal ID for a user
// Falls back to fetching from HubSpot API if OAuth not configured
async function getPortalId(userId: string, accessToken?: string): Promise<string | null> {
  const connection = await getHubSpotConnection(userId)
  if (connection?.portalId) {
    return connection.portalId
  }

  // Try to fetch portal ID from HubSpot API
  if (accessToken) {
    try {
      const response = await fetch(`${HUBSPOT_API_BASE}/account-info/v3/details`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      })
      if (response.ok) {
        const data = await response.json()
        return data.portalId?.toString() || null
      }
    } catch {
      console.warn('Could not fetch portal ID from HubSpot API')
    }
  }

  return null
}

// Fetch all owners from HubSpot
async function fetchOwners(accessToken: string): Promise<HubSpotOwner[]> {
  const response = await fetch(
    `${HUBSPOT_API_BASE}/crm/v3/owners`,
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

// Find owner ID by name
async function getOwnerIdByName(accessToken: string, ownerName: string): Promise<string | null> {
  const owners = await fetchOwners(accessToken)
  const targetOwner = owners.find(
    (o) => `${o.firstName} ${o.lastName}`.toLowerCase() === ownerName.toLowerCase()
  )
  return targetOwner?.id || null
}

// Fetch contacts from HubSpot filtered by owner
async function fetchContacts(accessToken: string, ownerId: string): Promise<HubSpotContact[]> {
  const allContacts: HubSpotContact[] = []
  let after: string | undefined

  do {
    const body: Record<string, unknown> = {
      filterGroups: [
        {
          filters: [
            {
              propertyName: 'hubspot_owner_id',
              operator: 'EQ',
              value: ownerId,
            },
          ],
        },
      ],
      properties: ['email', 'firstname', 'lastname', 'company', 'phone', 'hs_lead_status', 'hubspot_owner_assigneddate'],
      limit: 100,
    }

    if (after) {
      body.after = after
    }

    const response = await fetch(
      `${HUBSPOT_API_BASE}/crm/v3/objects/contacts/search`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    )

    if (!response.ok) {
      throw new Error(`HubSpot API error: ${response.status}`)
    }

    const data = await response.json()
    allContacts.push(...(data.results || []))
    after = data.paging?.next?.after
  } while (after)

  return allContacts
}

// Fetch deals from HubSpot filtered by owner OR collaborator
async function fetchDeals(accessToken: string, ownerId: string): Promise<HubSpotDeal[]> {
  const allDeals: HubSpotDeal[] = []
  const seenDealIds = new Set<string>()

  // Fetch deals owned by the user
  let after: string | undefined
  do {
    const body: Record<string, unknown> = {
      filterGroups: [
        {
          filters: [
            {
              propertyName: 'hubspot_owner_id',
              operator: 'EQ',
              value: ownerId,
            },
          ],
        },
      ],
      properties: ['dealname', 'amount', 'dealstage', 'closedate', 'pipeline', 'hubspot_owner_id', 'hs_all_collaborator_owner_ids'],
      limit: 100,
    }

    if (after) {
      body.after = after
    }

    const response = await fetch(
      `${HUBSPOT_API_BASE}/crm/v3/objects/deals/search`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    )

    if (!response.ok) {
      throw new Error(`HubSpot API error: ${response.status}`)
    }

    const data = await response.json()
    for (const deal of data.results || []) {
      if (!seenDealIds.has(deal.id)) {
        seenDealIds.add(deal.id)
        allDeals.push(deal)
      }
    }
    after = data.paging?.next?.after
  } while (after)

  // Fetch deals where user is a collaborator
  after = undefined
  do {
    const body: Record<string, unknown> = {
      filterGroups: [
        {
          filters: [
            {
              propertyName: 'hs_all_collaborator_owner_ids',
              operator: 'CONTAINS_TOKEN',
              value: ownerId,
            },
          ],
        },
      ],
      properties: ['dealname', 'amount', 'dealstage', 'closedate', 'pipeline', 'hubspot_owner_id', 'hs_all_collaborator_owner_ids'],
      limit: 100,
    }

    if (after) {
      body.after = after
    }

    const response = await fetch(
      `${HUBSPOT_API_BASE}/crm/v3/objects/deals/search`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    )

    if (!response.ok) {
      // Collaborator filter might not be supported, continue with owned deals only
      console.warn('Could not fetch collaborator deals:', response.status)
      break
    }

    const data = await response.json()
    for (const deal of data.results || []) {
      if (!seenDealIds.has(deal.id)) {
        seenDealIds.add(deal.id)
        allDeals.push(deal)
      }
    }
    after = data.paging?.next?.after
  } while (after)

  // Fetch associations for all deals
  for (const deal of allDeals) {
    try {
      const assocResponse = await fetch(
        `${HUBSPOT_API_BASE}/crm/v3/objects/deals/${deal.id}/associations/contacts`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      )
      if (assocResponse.ok) {
        const assocData = await assocResponse.json()
        deal.associations = {
          contacts: { results: assocData.results || [] },
        }
      }
    } catch {
      // Skip association fetch errors
    }
  }

  return allDeals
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

// Map HubSpot deal stage ID to our DealStage type
// Stage IDs come from HubSpot pipeline definitions
const HUBSPOT_STAGE_MAP: Record<string, DealStage> = {
  // New Business pipeline
  '1040840050': 'discovery_call_completed',
  '1040840051': 'demonstration_complete',
  '1040840072': 'solution_scoping_completed',
  '1040840052': 'proposal_sent',
  '1040840053': 'negotiation_objections',
  '1040840054': 'quote_sent',
  '1040840055': 'closed_won',
  '1040840056': 'closed_lost',
  // Ministry pipeline
  '6105698': 'discovery_call_completed',
  '8350900': 'demonstration_complete',
  '11275784': 'solution_scoping_completed',
  '6105701': 'negotiation_objections',
  '6105702': 'quote_sent',
  '6105703': 'closed_won',
  '6105704': 'closed_lost',
  // Ads pipeline
  '544674': 'discovery_call_completed',
  '544672': 'demonstration_complete',
  '1558618': 'proposal_sent',
  '59159965': 'quote_sent',
  '544675': 'closed_won',
  '544676': 'closed_lost',
  // Retention pipeline
  '1051605848': 'negotiation_objections',
  '1051605849': 'closed_won',
  '1051605850': 'closed_won',
  '1051605851': 'closed_won',
  '1051605854': 'closed_lost',
}

function mapHubSpotStage(hsStage: string | undefined): DealStage {
  if (!hsStage) return 'discovery_call_completed'
  if (HUBSPOT_STAGE_MAP[hsStage]) return HUBSPOT_STAGE_MAP[hsStage]
  const lower = hsStage.toLowerCase()
  if (lower.includes('closedwon') || lower.includes('closed won')) return 'closed_won'
  if (lower.includes('closedlost') || lower.includes('closed lost')) return 'closed_lost'
  if (lower.includes('demo') || lower.includes('pitch')) return 'demonstration_complete'
  if (lower.includes('scoping') || lower.includes('evaluat')) return 'solution_scoping_completed'
  if (lower.includes('proposal')) return 'proposal_sent'
  if (lower.includes('negotiat') || lower.includes('objection')) return 'negotiation_objections'
  if (lower.includes('quote') || lower.includes('contract') || lower.includes('signature')) return 'quote_sent'
  return 'discovery_call_completed'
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
  const portalId = await getPortalId(userId, accessToken)
  if (!portalId) {
    throw new Error('HubSpot portal ID not found.')
  }

  // Get owner ID for filtering
  const ownerId = await getOwnerIdByName(accessToken, OWNER_NAME)
  if (!ownerId) {
    throw new Error(`HubSpot owner "${OWNER_NAME}" not found.`)
  }

  // Always create a backup before making any changes
  createBackup()

  let syncedCount = 0

  try {
    // ADDITIVE SYNC: Only add new accounts, never delete existing data
    // This preserves all user work (completed tasks, archived accounts, status changes, etc.)
    console.log(`Starting additive sync for user ${userId}...`)

    // Get all existing HubSpot IDs so we know what's already in the system
    const existingAccounts = await db.select({ hubspotId: accounts.hubspotId })
      .from(accounts)
      .where(and(
        eq(accounts.userId, userId),
        isNotNull(accounts.hubspotId)
      ))
    const existingHubspotIds = new Set(existingAccounts.map(a => a.hubspotId))
    console.log(`Found ${existingHubspotIds.size} existing HubSpot accounts (will not modify)`)

    // Fetch contacts owned by Harley Hayes
    const contacts = await fetchContacts(accessToken, ownerId)
    console.log(`Fetched ${contacts.length} contacts owned by ${OWNER_NAME}`)

    let newAccountsCount = 0
    let skippedCount = 0

    for (const contact of contacts) {
      // SKIP existing accounts - don't modify them at all
      if (existingHubspotIds.has(contact.id)) {
        skippedCount++
        continue
      }

      // Only process NEW accounts
      const name = [contact.properties.firstname, contact.properties.lastname]
        .filter(Boolean)
        .join(' ') || contact.properties.email || 'Unknown'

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

      // Parse ownership assigned date from HubSpot
      const ownershipAssignedAt = contact.properties.hubspot_owner_assigneddate
        ? new Date(contact.properties.hubspot_owner_assigneddate)
        : null

      // Create new account
      const newAccountId = generateId()
      await db.insert(accounts).values({
        id: newAccountId,
        userId,
        hubspotId: contact.id,
        hubspotUrl,
        name,
        email: contact.properties.email,
        company: contact.properties.company,
        phone: contact.properties.phone,
        category,
        lastTouchDate: lastActivityDate,
        ownershipAssignedAt,
      })

      // Create a task for this new account
      const daysSinceContact = lastActivityDate
        ? Math.floor((Date.now() - lastActivityDate.getTime()) / (1000 * 60 * 60 * 24))
        : 0

      await db.insert(tasks).values({
        id: generateId(),
        accountId: newAccountId,
        userId,
        category,
        title: category === 'fire' ? 'Urgent: respond to this contact'
             : category === 'forgotten' ? 'Revive or forget this contact'
             : 'Time for a fresh touch',
        description: `New account added from HubSpot`,
        source: 'hubspot',
        daysSinceContact,
        status: 'pending',
      })

      // Sync activities for new account
      for (const activity of contactActivities) {
        if (!activity.id || !activity.properties?.hs_timestamp) {
          continue
        }

        const isIncoming = activity.properties.hs_email_direction === 'INCOMING'
        await db.insert(activities).values({
          id: generateId(),
          accountId: newAccountId,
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

      newAccountsCount++
      syncedCount++
    }

    console.log(`Added ${newAccountsCount} new accounts, skipped ${skippedCount} existing accounts`)

    // Also sync deals (owned by or collaborating with Harley Hayes)
    const fetchedDeals = await fetchDeals(accessToken, ownerId)
    for (const deal of fetchedDeals) {
      const contactIds = deal.associations?.contacts?.results?.map((c) => c.id) || []

      // Stamp deal info onto associated accounts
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

      // Upsert into deals table
      const mappedStage = mapHubSpotStage(deal.properties.dealstage)
      const dealUrl = `https://app.hubspot.com/contacts/${portalId}/record/0-3/${deal.id}`
      const dealAmount = deal.properties.amount ? parseFloat(deal.properties.amount) : null
      const isClosedWon = mappedStage === 'closed_won'

      // Find first associated account for linking
      let linkedAccountId: string | null = null
      let contactName: string | null = null
      let companyName: string | null = null
      for (const contactId of contactIds) {
        const [acct] = await db.select()
          .from(accounts)
          .where(eq(accounts.hubspotId, contactId))
        if (acct) {
          linkedAccountId = acct.id
          contactName = acct.name
          companyName = acct.company
          break
        }
      }

      // Check if deal already exists
      const [existingDeal] = await db.select()
        .from(deals)
        .where(and(eq(deals.hubspotDealId, deal.id), eq(deals.userId, userId)))

      if (existingDeal) {
        // Only update if no stageOverride (respect manual changes)
        const updates: Record<string, unknown> = {
          dealName: deal.properties.dealname || existingDeal.dealName,
          dealValue: dealAmount,
          hubspotUrl: dealUrl,
          pipelineId: deal.properties.pipeline || null,
          updatedAt: new Date(),
        }
        if (linkedAccountId) updates.accountId = linkedAccountId
        if (contactName) updates.contactName = contactName
        if (companyName) updates.companyName = companyName

        if (!existingDeal.stageOverride) {
          updates.stage = mappedStage
          updates.isWon = isClosedWon
          if (isClosedWon && deal.properties.closedate) {
            updates.closeDate = new Date(deal.properties.closedate)
          }
        }

        await db.update(deals).set(updates)
          .where(eq(deals.id, existingDeal.id))
      } else {
        // Create new deal record
        await db.insert(deals).values({
          id: generateId(),
          userId,
          accountId: linkedAccountId,
          hubspotDealId: deal.id,
          hubspotUrl: dealUrl,
          dealName: deal.properties.dealname || 'Unnamed Deal',
          contactName,
          companyName,
          dealValue: dealAmount,
          stage: mappedStage,
          stageEnteredAt: new Date(),
          pipelineId: deal.properties.pipeline || null,
          isWon: isClosedWon,
          closeDate: isClosedWon && deal.properties.closedate ? new Date(deal.properties.closedate) : null,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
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
