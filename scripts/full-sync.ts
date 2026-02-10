import Database from 'better-sqlite3'
import path from 'path'
import fs from 'fs'

const HUBSPOT_ACCESS_TOKEN = process.env.HUBSPOT_ACCESS_TOKEN
const OWNER_NAME = 'Harley Hayes' // Filter to this owner

// Ensure data directory exists
const dataDir = path.join(process.cwd(), 'data')
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true })
}

const dbPath = path.join(dataDir, 'follow-up-fairy.db')

// Create automatic backup before sync
function createBackup() {
  if (fs.existsSync(dbPath)) {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
    const backupPath = path.join(dataDir, `follow-up-fairy.db.backup-${timestamp}`)
    fs.copyFileSync(dbPath, backupPath)
    console.log(`📦 Created backup: ${backupPath}`)

    // Keep only last 5 backups
    const backups = fs.readdirSync(dataDir)
      .filter(f => f.startsWith('follow-up-fairy.db.backup-'))
      .sort()
      .reverse()

    for (const old of backups.slice(5)) {
      fs.unlinkSync(path.join(dataDir, old))
      console.log(`   Removed old backup: ${old}`)
    }
  }
}
const db = new Database(dbPath)
db.pragma('journal_mode = WAL')

// Initialize tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT,
    email TEXT NOT NULL UNIQUE,
    email_verified INTEGER,
    image TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT,
    company TEXT,
    phone TEXT,
    hubspot_id TEXT,
    linkedin_url TEXT,
    category TEXT NOT NULL DEFAULT 'fresh',
    is_ignored INTEGER NOT NULL DEFAULT 0,
    last_touch_date INTEGER,
    next_follow_up INTEGER,
    sentiment_score REAL,
    urgency_score REAL,
    deal_value REAL,
    deal_stage TEXT,
    pipeline_id TEXT,
    industry_tags TEXT,
    account_type TEXT,
    notes TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    activity_id TEXT,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    last_message_preview TEXT,
    source TEXT,
    urgency_reason TEXT,
    suggested_content_url TEXT,
    suggested_content_title TEXT,
    suggested_content_type TEXT,
    suggested_outreach TEXT,
    due_date INTEGER,
    days_since_contact INTEGER,
    status TEXT NOT NULL DEFAULT 'pending',
    completed_at INTEGER,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON accounts(user_id);
  CREATE INDEX IF NOT EXISTS idx_accounts_category ON accounts(category);
  CREATE INDEX IF NOT EXISTS idx_accounts_hubspot_id ON accounts(hubspot_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_account_id ON tasks(account_id);
  CREATE INDEX IF NOT EXISTS idx_tasks_category ON tasks(category);
  CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
`)

// Add account_status column if it doesn't exist
try {
  db.exec(`ALTER TABLE accounts ADD COLUMN account_status TEXT NOT NULL DEFAULT 'prospect'`)
} catch (e) {
  // Column already exists
}

// Use the actual user ID from database (from Google OAuth)
const actualUserId = 'e4e98665-78c0-4817-8bb4-3a7c707dead2'
db.prepare(`INSERT OR IGNORE INTO users (id, email, name) VALUES (?, ?, ?)`).run(
  actualUserId,
  'harley@followupfairy.com',
  'Harley Hayes'
)

function generateId(): string {
  return crypto.randomUUID()
}

function getDaysSince(dateStr: string | null | undefined): number {
  if (!dateStr) return 999
  const date = new Date(dateStr)
  if (isNaN(date.getTime())) return 999
  const now = new Date()
  return Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24))
}

function determineCategory(daysSinceContact: number, dealValue: number | null, dealStage: string | null): string {
  // Fire: Recent activity needed or hot deals
  if (dealValue && dealValue > 50000 && daysSinceContact > 7) {
    return 'fire'
  }

  // Forgotten: 30+ days no contact
  if (daysSinceContact >= 30) {
    return 'forgotten'
  }

  // Fresh: 14-30 days
  if (daysSinceContact >= 14) {
    return 'fresh'
  }

  // Fire: Needs attention soon
  if (daysSinceContact >= 7 && dealValue && dealValue > 25000) {
    return 'fire'
  }

  return 'fresh'
}

interface HubSpotOwner {
  id: string
  email: string
  firstName: string
  lastName: string
}

interface HubSpotContact {
  id: string
  properties: {
    email?: string
    firstname?: string
    lastname?: string
    company?: string
    phone?: string
    hubspot_owner_id?: string
    hs_last_sales_activity_date?: string
    lastmodifieddate?: string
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
    hubspot_owner_id?: string
    hs_lastmodifieddate?: string
  }
  associations?: {
    contacts?: { results: { id: string }[] }
  }
}

interface HubSpotLead {
  id: string
  properties: {
    hs_lead_name?: string
    hs_lead_label?: string
    hs_associated_company_name?: string
    email?: string
    firstname?: string
    lastname?: string
    company?: string
    phone?: string
    hubspot_owner_id?: string
    hs_lastmodifieddate?: string
    createdate?: string
    hs_pipeline_stage?: string
    hubspot_owner_assigneddate?: string
  }
}

async function fetchOwners(): Promise<HubSpotOwner[]> {
  const response = await fetch('https://api.hubapi.com/crm/v3/owners', {
    headers: { Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}` },
  })

  if (!response.ok) throw new Error(`HubSpot API error: ${response.status}`)

  const data = await response.json()
  return data.results || []
}

async function fetchContacts(ownerId: string): Promise<HubSpotContact[]> {
  let allContacts: HubSpotContact[] = []
  let after: string | undefined

  while (true) {
    const url = new URL('https://api.hubapi.com/crm/v3/objects/contacts/search')

    const body = {
      filterGroups: [{
        filters: [{
          propertyName: 'hubspot_owner_id',
          operator: 'EQ',
          value: ownerId
        }]
      }],
      properties: ['email', 'firstname', 'lastname', 'company', 'phone', 'hubspot_owner_id', 'hs_last_sales_activity_date', 'lastmodifieddate', 'hubspot_owner_assigneddate'],
      limit: 100,
      after: after
    }

    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    })

    if (!response.ok) {
      const error = await response.text()
      throw new Error(`HubSpot API error: ${response.status} - ${error}`)
    }

    const data = await response.json()
    allContacts = allContacts.concat(data.results || [])

    if (data.paging?.next?.after) {
      after = data.paging.next.after
    } else {
      break
    }
  }

  return allContacts
}

async function fetchDeals(ownerId: string): Promise<HubSpotDeal[]> {
  const allDeals: HubSpotDeal[] = []
  const seenDealIds = new Set<string>()
  let after: string | undefined

  // First, fetch deals owned by the user
  while (true) {
    const url = new URL('https://api.hubapi.com/crm/v3/objects/deals/search')

    const body = {
      filterGroups: [{
        filters: [{
          propertyName: 'hubspot_owner_id',
          operator: 'EQ',
          value: ownerId
        }]
      }],
      properties: ['dealname', 'amount', 'dealstage', 'closedate', 'hubspot_owner_id', 'hs_lastmodifieddate', 'hs_all_collaborator_owner_ids'],
      associations: ['contacts'],
      limit: 100,
      after: after
    }

    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    })

    if (!response.ok) {
      const error = await response.text()
      throw new Error(`HubSpot API error: ${response.status} - ${error}`)
    }

    const data = await response.json()
    for (const deal of data.results || []) {
      if (!seenDealIds.has(deal.id)) {
        seenDealIds.add(deal.id)
        allDeals.push(deal)
      }
    }

    if (data.paging?.next?.after) {
      after = data.paging.next.after
    } else {
      break
    }
  }

  // Second, fetch deals where user is a collaborator
  console.log('   Fetching collaborator deals...')
  after = undefined
  let collaboratorDealsCount = 0
  while (true) {
    const url = new URL('https://api.hubapi.com/crm/v3/objects/deals/search')

    const collabBody: Record<string, unknown> = {
      filterGroups: [{
        filters: [{
          propertyName: 'hs_all_collaborator_owner_ids',
          operator: 'CONTAINS_TOKEN',
          value: ownerId
        }]
      }],
      properties: ['dealname', 'amount', 'dealstage', 'closedate', 'hubspot_owner_id', 'hs_lastmodifieddate', 'hs_all_collaborator_owner_ids'],
      associations: ['contacts'],
      limit: 100,
      after: after
    }

    const collabResponse = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(collabBody)
    })

    if (!collabResponse.ok) {
      // Collaborator filter might not be supported, continue with owned deals only
      const errorText = await collabResponse.text()
      console.log('   Note: Could not fetch collaborator deals:', collabResponse.status, errorText.substring(0, 100))
      break
    }

    const collabData = await collabResponse.json()
    for (const deal of collabData.results || []) {
      if (!seenDealIds.has(deal.id)) {
        seenDealIds.add(deal.id)
        allDeals.push(deal)
        collaboratorDealsCount++
      }
    }

    if (collabData.paging?.next?.after) {
      after = collabData.paging.next.after
    } else {
      break
    }
  }
  console.log(`   Added ${collaboratorDealsCount} collaborator deals`)

  console.log(`   Total deals: ${allDeals.length} (owned + collaborator)`)
  return allDeals
}

// Instagram Outreach pipeline ID
const IG_PIPELINE_ID = '753706626'

// Lead stage categorization
// Fire: Active engagement / high priority
// Fresh: Some outreach but no response
// Forgotten: Just identified or old
const LEAD_STAGE_CATEGORIES: Record<string, 'fire' | 'fresh' | 'forgotten'> = {
  '1096330048': 'forgotten',  // Identified - just found, needs outreach
  '1096330050': 'fresh',      // Direct Message Sent - outreach done, waiting
  '1096133706': 'fire',       // Direct Message Replied - HOT! they responded
  '1096407205': 'fire',       // Attempting to Book Meeting - actively engaging
  '1096330051': 'fire',       // Meeting Scheduled - very hot
  '1096330052': 'forgotten',  // Disqualified - low priority
}

async function fetchLeads(ownerId: string): Promise<HubSpotLead[]> {
  let allLeads: HubSpotLead[] = []
  let after: string | undefined

  while (true) {
    const url = new URL('https://api.hubapi.com/crm/v3/objects/leads/search')

    // Filter by owner AND Instagram Outreach pipeline
    const body = {
      filterGroups: [{
        filters: [
          {
            propertyName: 'hubspot_owner_id',
            operator: 'EQ',
            value: ownerId
          },
          {
            propertyName: 'hs_pipeline',
            operator: 'EQ',
            value: IG_PIPELINE_ID
          }
        ]
      }],
      properties: ['hs_lead_name', 'hs_lead_label', 'email', 'firstname', 'lastname', 'company', 'phone', 'hubspot_owner_id', 'hs_lastmodifieddate', 'createdate', 'hs_pipeline', 'hs_pipeline_stage', 'hs_associated_company_name', 'hubspot_owner_assigneddate'],
      limit: 100,
      after: after
    }

    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    })

    if (!response.ok) {
      const error = await response.text()
      throw new Error(`HubSpot API error: ${response.status} - ${error}`)
    }

    const data = await response.json()
    allLeads = allLeads.concat(data.results || [])

    if (data.paging?.next?.after) {
      after = data.paging.next.after
    } else {
      break
    }
  }

  return allLeads
}

async function main() {
  console.log('🧚 Follow Up Fairy - HubSpot Sync')
  console.log('==================================\n')

  if (!HUBSPOT_ACCESS_TOKEN) {
    console.error('❌ HUBSPOT_ACCESS_TOKEN not set')
    process.exit(1)
  }

  // Always create a backup before making any changes
  createBackup()

  // Find owner ID for Harley Hayes
  console.log(`🔍 Looking for owner: ${OWNER_NAME}...`)
  const owners = await fetchOwners()

  console.log('   Available owners:')
  for (const owner of owners) {
    console.log(`   - ${owner.firstName} ${owner.lastName} (ID: ${owner.id})`)
  }

  const targetOwner = owners.find(o =>
    `${o.firstName} ${o.lastName}`.toLowerCase() === OWNER_NAME.toLowerCase()
  )

  if (!targetOwner) {
    console.error(`\n❌ Owner "${OWNER_NAME}" not found in HubSpot`)
    console.log('   Please check the owner name and try again.')
    process.exit(1)
  }

  console.log(`\n✅ Found owner: ${targetOwner.firstName} ${targetOwner.lastName} (ID: ${targetOwner.id})\n`)

  // Clear existing HubSpot data (preserve custom tasks and completed work)
  console.log('🗑️  Clearing existing HubSpot data...')

  // Find accounts that have custom tasks - we'll preserve these
  const accountsWithCustomTasks = db.prepare(`
    SELECT DISTINCT account_id FROM custom_tasks WHERE user_id = ?
  `).all(actualUserId) as { account_id: string }[]

  // Find accounts that have completed tasks - we'll preserve these too
  const accountsWithCompletedTasks = db.prepare(`
    SELECT DISTINCT account_id FROM tasks WHERE user_id = ? AND status = 'completed'
  `).all(actualUserId) as { account_id: string }[]

  const preserveAccountIds = new Set([
    ...accountsWithCustomTasks.map(a => a.account_id),
    ...accountsWithCompletedTasks.map(a => a.account_id)
  ])
  console.log(`   Preserving ${preserveAccountIds.size} accounts with custom tasks or completed work`)

  // Delete only pending tasks for HubSpot accounts (preserve completed tasks)
  db.prepare(`
    DELETE FROM tasks
    WHERE user_id = ?
    AND status = 'pending'
    AND account_id IN (
      SELECT id FROM accounts
      WHERE user_id = ? AND hubspot_id IS NOT NULL
    )
  `).run(actualUserId, actualUserId)

  // Delete HubSpot accounts that don't have custom tasks OR completed tasks
  const deleteResult = db.prepare(`
    DELETE FROM accounts
    WHERE user_id = ?
    AND hubspot_id IS NOT NULL
    AND id NOT IN (SELECT DISTINCT account_id FROM custom_tasks WHERE user_id = ?)
    AND id NOT IN (SELECT DISTINCT account_id FROM tasks WHERE user_id = ? AND status = 'completed')
  `).run(actualUserId, actualUserId, actualUserId)
  console.log(`   Deleted ${deleteResult.changes} HubSpot accounts (preserved accounts with custom tasks or completed work)`)

  // Fetch contacts for this owner
  console.log(`📥 Fetching contacts owned by ${OWNER_NAME}...`)
  const contacts = await fetchContacts(targetOwner.id)
  console.log(`   Found ${contacts.length} contacts`)

  // Fetch deals for this owner
  console.log(`📥 Fetching deals owned by ${OWNER_NAME}...`)
  const deals = await fetchDeals(targetOwner.id)
  console.log(`   Found ${deals.length} deals`)

  // Fetch associations for each deal (Search API doesn't return them)
  console.log(`📥 Fetching deal-contact associations...`)
  let associationCount = 0
  for (const deal of deals) {
    try {
      const assocResponse = await fetch(
        `https://api.hubapi.com/crm/v3/objects/deals/${deal.id}/associations/contacts`,
        {
          headers: {
            Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
            'Content-Type': 'application/json'
          }
        }
      )
      if (assocResponse.ok) {
        const assocData = await assocResponse.json()
        deal.associations = {
          contacts: { results: assocData.results || [] }
        }
        if (assocData.results?.length > 0) {
          associationCount++
        }
      }
    } catch (e) {
      // Skip association fetch errors
    }
  }
  console.log(`   Found ${associationCount} deals with contact associations`)

  // For collaborator deals, also fetch the associated contacts (even if not owned by us)
  console.log(`📥 Fetching contacts from collaborator deals...`)
  const collaboratorContactIds = new Set<string>()
  const ownedContactIds = new Set(contacts.map(c => c.id))

  for (const deal of deals) {
    // Check if this is a collaborator deal (not owned by Harley)
    if (deal.properties.hubspot_owner_id !== targetOwner.id) {
      const contactAssocs = deal.associations?.contacts?.results || []
      for (const assoc of contactAssocs) {
        const contactId = assoc.id
        if (contactId && !ownedContactIds.has(contactId)) {
          collaboratorContactIds.add(contactId)
        }
      }
    }
  }

  // Fetch details for collaborator contacts
  let collaboratorContactsAdded = 0
  for (const contactId of collaboratorContactIds) {
    try {
      const contactRes = await fetch(
        `https://api.hubapi.com/crm/v3/objects/contacts/${contactId}?properties=email,firstname,lastname,company,phone,hubspot_owner_id,hs_last_sales_activity_date,lastmodifieddate,hubspot_owner_assigneddate`,
        {
          headers: {
            Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
            'Content-Type': 'application/json'
          }
        }
      )
      if (contactRes.ok) {
        const contactData = await contactRes.json()
        contacts.push(contactData)
        collaboratorContactsAdded++
      }
    } catch (e) {
      // Skip failed fetches
    }
  }
  console.log(`   Added ${collaboratorContactsAdded} contacts from collaborator deals`)

  // Fetch leads for this owner
  console.log(`📥 Fetching leads owned by ${OWNER_NAME}...`)
  const leads = await fetchLeads(targetOwner.id)
  console.log(`   Found ${leads.length} leads`)

  // HubSpot deal stage IDs for Closed Won and Closed Lost
  const CLOSED_WON_STAGES = new Set([
    '1040840055', // New Business - Closed Won
    '544675',     // Ads and Other - Closed won
    '104947369',  // Agencies - Closed Won
    '6105703',    // Ministry (inactive) - Closed won
    '1051605864', // Downgrade/Churn - Retained with no changes
    '1051605865', // Downgrade/Churn - Readjusted Service
    '1246459495', // Government - Closed Won
    '1051605849', // Retention - Active (current client)
    '1051605850', // Retention - Renewed
    '1051605851', // Retention - Expanded
  ])

  const CLOSED_LOST_STAGES = new Set([
    '1040840056', // New Business - Closed Lost
    '544676',     // Ads and Other - Closed lost
    '104931737',  // Agencies - Closed Lost
    '6105704',    // Ministry (inactive) - Closed lost
    '1051605854', // Retention - Churned
    '1052367479', // Downgrade/Churn - Churned
    '1246459496', // Government - Closed Lost
  ])

  // Create a map of contact ID to deal info
  const contactDeals = new Map<string, { value: number; stage: string; name: string; hasClosedWon: boolean; hasClosedLost: boolean }>()
  for (const deal of deals) {
    const contactIds = deal.associations?.contacts?.results?.map(c => c.id) || []
    const dealValue = deal.properties.amount ? parseFloat(deal.properties.amount) : 0
    const dealStage = deal.properties.dealstage || ''

    // Check for closed won/lost stages using stage IDs
    const isClosedWon = CLOSED_WON_STAGES.has(dealStage)
    const isClosedLost = CLOSED_LOST_STAGES.has(dealStage)

    for (const contactId of contactIds) {
      const existing = contactDeals.get(contactId)
      if (!existing || dealValue > existing.value) {
        contactDeals.set(contactId, {
          value: dealValue,
          stage: dealStage,
          name: deal.properties.dealname || '',
          hasClosedWon: existing?.hasClosedWon || isClosedWon,
          hasClosedLost: existing?.hasClosedLost || isClosedLost,
        })
      } else {
        // Even if not highest value, track closed status
        if (isClosedWon) existing.hasClosedWon = true
        if (isClosedLost) existing.hasClosedLost = true
      }
    }
  }

  // Build company status from deal names (since deals aren't associated with contacts)
  const companyStatus = new Map<string, 'client' | 'churned' | 'prospect'>()

  // First, create a map of deal status by deal name (normalized)
  const dealStatusByName = new Map<string, { hasClosedWon: boolean; hasClosedLost: boolean }>()
  for (const deal of deals) {
    const dealName = (deal.properties.dealname || '').toLowerCase().trim()
    const dealStage = deal.properties.dealstage || ''
    const isClosedWon = CLOSED_WON_STAGES.has(dealStage)
    const isClosedLost = CLOSED_LOST_STAGES.has(dealStage)

    const existing = dealStatusByName.get(dealName)
    if (existing) {
      if (isClosedWon) existing.hasClosedWon = true
      if (isClosedLost) existing.hasClosedLost = true
    } else {
      dealStatusByName.set(dealName, { hasClosedWon: isClosedWon, hasClosedLost: isClosedLost })
    }
  }

  // Function to check if company name matches any deal name
  function findDealStatusForCompany(companyName: string): { hasClosedWon: boolean; hasClosedLost: boolean } | null {
    const normalizedCompany = companyName.toLowerCase().trim()

    // Direct match
    if (dealStatusByName.has(normalizedCompany)) {
      return dealStatusByName.get(normalizedCompany)!
    }

    // Fuzzy match - check if deal name contains company name or vice versa
    for (const [dealName, status] of dealStatusByName) {
      // Remove common suffixes for matching
      const cleanCompany = normalizedCompany.replace(/(inc|llc|ministries|church|ministry|media|international|foundation)\.?$/gi, '').trim()
      const cleanDeal = dealName.replace(/(inc|llc|ministries|church|ministry|media|international|foundation)\.?$/gi, '').trim()
      // Also remove " - new deal" type suffixes from deal names
      const cleanDealNoSuffix = cleanDeal.replace(/\s*-\s*(new deal|add on|renewal|upsell).*$/gi, '').trim()

      if (cleanCompany && cleanDealNoSuffix) {
        if (cleanCompany.includes(cleanDealNoSuffix) || cleanDealNoSuffix.includes(cleanCompany)) {
          return status
        }
      }
    }

    return null
  }

  // Determine company status by matching company names to deal names
  for (const contact of contacts) {
    const company = contact.properties.company || 'No Company'

    if (!companyStatus.has(company)) {
      const dealStatus = findDealStatusForCompany(company)

      if (dealStatus?.hasClosedWon) {
        companyStatus.set(company, 'client')
      } else if (dealStatus?.hasClosedLost) {
        companyStatus.set(company, 'churned')
      } else {
        companyStatus.set(company, 'prospect')
      }
    }
  }

  // Insert contacts as accounts
  console.log('\n💾 Saving accounts to database...')
  const insertAccount = db.prepare(`
    INSERT INTO accounts (id, user_id, name, email, company, phone, hubspot_id, category, account_status, last_touch_date, deal_value, deal_stage, ownership_assigned_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch(), unixepoch())
  `)

  const insertTask = db.prepare(`
    INSERT INTO tasks (id, account_id, user_id, category, title, description, source, urgency_reason, days_since_contact, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'hubspot', ?, ?, 'pending', unixepoch(), unixepoch())
  `)

  let fireCount = 0
  let freshCount = 0
  let forgottenCount = 0

  for (const contact of contacts) {
    const name = [contact.properties.firstname, contact.properties.lastname]
      .filter(Boolean)
      .join(' ') || contact.properties.email || 'Unknown'

    const lastActivityDate = contact.properties.hs_last_sales_activity_date || contact.properties.lastmodifieddate
    const daysSinceContact = getDaysSince(lastActivityDate)
    const deal = contactDeals.get(contact.id)
    const dealValue = deal?.value || null
    const dealStage = deal?.stage || null

    const category = determineCategory(daysSinceContact, dealValue, dealStage)
    const company = contact.properties.company || 'No Company'
    const accountStatus = companyStatus.get(company) || 'prospect'

    const accountId = generateId()
    const lastTouchTimestamp = lastActivityDate ? Math.floor(new Date(lastActivityDate).getTime() / 1000) : null
    const ownershipAssignedDate = contact.properties.hubspot_owner_assigneddate
    const ownershipAssignedTimestamp = ownershipAssignedDate ? Math.floor(new Date(ownershipAssignedDate).getTime() / 1000) : null

    insertAccount.run(
      accountId,
      actualUserId,
      name,
      contact.properties.email || null,
      contact.properties.company || null,
      contact.properties.phone || null,
      contact.id,
      category,
      accountStatus,
      lastTouchTimestamp,
      dealValue,
      dealStage,
      ownershipAssignedTimestamp
    )

    // Create task for this account
    let taskTitle = ''
    let taskDescription = ''
    let urgencyReason = ''

    switch (category) {
      case 'fire':
        fireCount++
        taskTitle = deal ? `Follow up on ${deal.name}` : 'Urgent follow-up needed'
        taskDescription = deal
          ? `Deal value: $${deal.value.toLocaleString()}. ${daysSinceContact} days since last contact.`
          : `${daysSinceContact} days since last contact - needs attention.`
        urgencyReason = deal && deal.value > 50000
          ? `High-value deal ($${deal.value.toLocaleString()}) needs attention`
          : `${daysSinceContact} days without contact`
        break
      case 'fresh':
        freshCount++
        taskTitle = 'Time for a fresh touch'
        taskDescription = `Last contacted ${daysSinceContact} days ago. Share valuable content to re-engage.`
        break
      case 'forgotten':
        forgottenCount++
        taskTitle = 'Revive or forget this contact'
        taskDescription = `No activity for ${daysSinceContact} days. Consider reviving with new outreach.`
        break
    }

    insertTask.run(
      generateId(),
      accountId,
      actualUserId,
      category,
      taskTitle,
      taskDescription,
      urgencyReason || null,
      daysSinceContact
    )
  }

  // Insert leads as accounts (categorized by pipeline stage)
  console.log('\n📥 Processing leads by pipeline stage...')
  let leadFireCount = 0
  let leadFreshCount = 0
  let leadForgottenCount = 0

  // Stage names for display
  const STAGE_NAMES: Record<string, string> = {
    '1096330048': 'Identified',
    '1096330050': 'DM Sent',
    '1096133706': 'DM Replied',
    '1096407205': 'Booking Meeting',
    '1096330051': 'Meeting Scheduled',
    '1096330052': 'Disqualified',
  }

  for (const lead of leads) {
    const name = lead.properties.hs_lead_name ||
      [lead.properties.firstname, lead.properties.lastname].filter(Boolean).join(' ') ||
      lead.properties.email ||
      'Unknown Lead'

    const lastActivityDate = lead.properties.hs_lastmodifieddate || lead.properties.createdate
    const daysSinceContact = getDaysSince(lastActivityDate)
    // Use associated company name from HubSpot, fallback to company property or lead name
    const company = lead.properties.hs_associated_company_name || lead.properties.company || name
    const leadLabel = lead.properties.hs_lead_label || 'NEW'
    const pipelineStage = lead.properties.hs_pipeline_stage || ''
    const stageName = STAGE_NAMES[pipelineStage] || 'Unknown'

    // Determine category based on pipeline stage
    let category = LEAD_STAGE_CATEGORIES[pipelineStage] || 'fresh'

    // Also consider days since contact - if very old, move to forgotten
    if (daysSinceContact > 30 && category !== 'fire') {
      category = 'forgotten'
    }

    const accountId = generateId()
    const lastTouchTimestamp = lastActivityDate ? Math.floor(new Date(lastActivityDate).getTime() / 1000) : null
    const leadOwnershipDate = lead.properties.hubspot_owner_assigneddate
    const leadOwnershipTimestamp = leadOwnershipDate ? Math.floor(new Date(leadOwnershipDate).getTime() / 1000) : null

    insertAccount.run(
      accountId,
      actualUserId,
      name,
      lead.properties.email || null,
      company,
      lead.properties.phone || null,
      `lead-${lead.id}`, // Prefix with 'lead-' to distinguish from contacts
      category,
      'prospect', // Leads are prospects
      lastTouchTimestamp,
      null, // No deal value
      null, // No deal stage
      leadOwnershipTimestamp
    )

    // Create task for this lead
    let taskTitle = ''
    let taskDescription = ''
    let urgencyReason = ''

    switch (category) {
      case 'fire':
        leadFireCount++
        fireCount++
        taskTitle = `🔥 ${stageName}: ${name}`
        taskDescription = `Hot lead! Stage: ${stageName}. Label: ${leadLabel}. ${daysSinceContact} days since activity.`
        urgencyReason = `${stageName} - needs immediate attention`
        break
      case 'fresh':
        leadFreshCount++
        freshCount++
        taskTitle = `📨 ${stageName}: ${name}`
        taskDescription = `Lead at ${stageName} stage. Label: ${leadLabel}. ${daysSinceContact} days since activity.`
        urgencyReason = `Waiting for response`
        break
      case 'forgotten':
        leadForgottenCount++
        forgottenCount++
        taskTitle = `👻 ${stageName}: ${name}`
        taskDescription = `Lead at ${stageName} stage. Label: ${leadLabel}. ${daysSinceContact} days since activity.`
        urgencyReason = `Needs outreach or revival`
        break
    }

    insertTask.run(
      generateId(),
      accountId,
      actualUserId,
      category,
      taskTitle,
      taskDescription,
      urgencyReason,
      daysSinceContact
    )
  }

  console.log(`   🔥 Fire:      ${leadFireCount} leads (DM Replied, Booking, Scheduled)`)
  console.log(`   🌱 Fresh:     ${leadFreshCount} leads (DM Sent, waiting)`)
  console.log(`   👻 Forgotten: ${leadForgottenCount} leads (Identified, Disqualified, old)`)

  // Count statuses
  const statusCounts = { client: 0, churned: 0, prospect: 0 }
  for (const status of companyStatus.values()) {
    statusCounts[status]++
  }

  console.log('\n✨ Sync complete!')
  console.log('================')
  console.log(`👤 Owner: ${OWNER_NAME}`)
  console.log(`🔥 Fire:      ${fireCount} accounts`)
  console.log(`🌱 Fresh:     ${freshCount} accounts`)
  console.log(`👻 Forgotten: ${forgottenCount} accounts`)
  console.log(`\n📊 Leads by stage:`)
  console.log(`   🔥 Hot (DM Replied/Booking/Scheduled): ${leadFireCount}`)
  console.log(`   🌱 Warm (DM Sent):                     ${leadFreshCount}`)
  console.log(`   👻 Cold (Identified/Disqualified):     ${leadForgottenCount}`)
  console.log(`\n📊 Account Status (by org):`)
  console.log(`   ✅ Clients:    ${statusCounts.client} orgs`)
  console.log(`   🔄 Churned:    ${statusCounts.churned} orgs`)
  console.log(`   🎯 Prospects:  ${statusCounts.prospect} orgs`)
  console.log(`\nTotal: ${contacts.length} contacts + ${leads.length} leads = ${contacts.length + leads.length} accounts`)
  console.log('\n🧚 Refresh your browser to see your data!')

  db.close()
}

main().catch(console.error)
