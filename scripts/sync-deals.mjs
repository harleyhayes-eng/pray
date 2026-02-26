// One-off script to sync HubSpot deals into the deals table
// Run with: node scripts/sync-deals.mjs

import Database from 'better-sqlite3'
import { randomUUID } from 'crypto'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dbPath = path.join(__dirname, '..', 'data', 'follow-up-fairy.db')
const db = new Database(dbPath)
db.pragma('journal_mode = WAL')

// Load .env.local
import { readFileSync } from 'fs'
const envPath = path.join(__dirname, '..', '.env.local')
const envContent = readFileSync(envPath, 'utf-8')
for (const line of envContent.split('\n')) {
  const match = line.match(/^([^#=]+)=(.*)$/)
  if (match) {
    process.env[match[1].trim()] = match[2].trim()
  }
}

const HUBSPOT_API_BASE = 'https://api.hubapi.com'
const OWNER_NAME = 'Harley Hayes'
const USER_ID = 'e4e98665-78c0-4817-8bb4-3a7c707dead2'

async function getAccessToken() {
  // Try OAuth from DB first
  const conn = db.prepare('SELECT * FROM hubspot_connections WHERE user_id = ?').get(USER_ID)
  if (conn) {
    const now = Math.floor(Date.now() / 1000)
    if (conn.expires_at > now + 300) {
      return conn.access_token
    }
    // Refresh
    const res = await fetch('https://api.hubapi.com/oauth/v1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: process.env.HUBSPOT_CLIENT_ID,
        client_secret: process.env.HUBSPOT_CLIENT_SECRET,
        refresh_token: conn.refresh_token,
      }),
    })
    if (res.ok) {
      const tokens = await res.json()
      db.prepare('UPDATE hubspot_connections SET access_token = ?, refresh_token = ?, expires_at = ? WHERE user_id = ?')
        .run(tokens.access_token, tokens.refresh_token, Math.floor(Date.now() / 1000) + tokens.expires_in, USER_ID)
      return tokens.access_token
    }
  }
  // Fallback to env PAT
  return process.env.HUBSPOT_ACCESS_TOKEN || null
}

async function getPortalId(accessToken) {
  const conn = db.prepare('SELECT portal_id FROM hubspot_connections WHERE user_id = ?').get(USER_ID)
  if (conn?.portal_id) return conn.portal_id
  const res = await fetch(`${HUBSPOT_API_BASE}/account-info/v3/details`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (res.ok) {
    const data = await res.json()
    return data.portalId?.toString()
  }
  return null
}

async function fetchOwners(accessToken) {
  const res = await fetch(`${HUBSPOT_API_BASE}/crm/v3/owners`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const data = await res.json()
  return data.results || []
}

async function fetchDeals(accessToken, ownerId) {
  const allDeals = []
  const seen = new Set()

  // Owned deals
  let after
  do {
    const body = {
      filterGroups: [{ filters: [{ propertyName: 'hubspot_owner_id', operator: 'EQ', value: ownerId }] }],
      properties: ['dealname', 'amount', 'dealstage', 'closedate', 'pipeline'],
      limit: 100,
    }
    if (after) body.after = after
    const res = await fetch(`${HUBSPOT_API_BASE}/crm/v3/objects/deals/search`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    for (const d of data.results || []) {
      if (!seen.has(d.id)) { seen.add(d.id); allDeals.push(d) }
    }
    after = data.paging?.next?.after
  } while (after)

  // Collaborator deals
  after = undefined
  do {
    const body = {
      filterGroups: [{ filters: [{ propertyName: 'hs_all_collaborator_owner_ids', operator: 'CONTAINS_TOKEN', value: ownerId }] }],
      properties: ['dealname', 'amount', 'dealstage', 'closedate', 'pipeline'],
      limit: 100,
    }
    if (after) body.after = after
    const res = await fetch(`${HUBSPOT_API_BASE}/crm/v3/objects/deals/search`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) break
    const data = await res.json()
    for (const d of data.results || []) {
      if (!seen.has(d.id)) { seen.add(d.id); allDeals.push(d) }
    }
    after = data.paging?.next?.after
  } while (after)

  // Fetch contact associations
  for (const deal of allDeals) {
    try {
      const res = await fetch(`${HUBSPOT_API_BASE}/crm/v3/objects/deals/${deal.id}/associations/contacts`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (res.ok) {
        const data = await res.json()
        deal.associations = { contacts: { results: data.results || [] } }
      }
    } catch {}
  }

  return allDeals
}

const HUBSPOT_STAGE_MAP = {
  '1040840050': 'discovery_call_completed',
  '1040840051': 'demonstration_complete',
  '1040840072': 'solution_scoping_completed',
  '1040840052': 'proposal_sent',
  '1040840053': 'negotiation_objections',
  '1040840054': 'quote_sent',
  '1040840055': 'closed_won',
  '1040840056': 'closed_lost',
  '6105698': 'discovery_call_completed',
  '8350900': 'demonstration_complete',
  '11275784': 'solution_scoping_completed',
  '6105701': 'negotiation_objections',
  '6105702': 'quote_sent',
  '6105703': 'closed_won',
  '6105704': 'closed_lost',
  '544674': 'discovery_call_completed',
  '544672': 'demonstration_complete',
  '1558618': 'proposal_sent',
  '59159965': 'quote_sent',
  '544675': 'closed_won',
  '544676': 'closed_lost',
  '1051605848': 'negotiation_objections',
  '1051605849': 'closed_won',
  '1051605850': 'closed_won',
  '1051605851': 'closed_won',
  '1051605854': 'closed_lost',
}

function mapHubSpotStage(hsStage) {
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

async function main() {
  console.log('Starting HubSpot deal sync...')

  const accessToken = await getAccessToken()
  if (!accessToken) { console.error('No access token'); process.exit(1) }

  const portalId = await getPortalId(accessToken)
  console.log('Portal ID:', portalId)

  const owners = await fetchOwners(accessToken)
  const owner = owners.find(o => `${o.firstName} ${o.lastName}`.toLowerCase() === OWNER_NAME.toLowerCase())
  if (!owner) { console.error(`Owner "${OWNER_NAME}" not found`); process.exit(1) }
  console.log('Owner ID:', owner.id)

  const deals = await fetchDeals(accessToken, owner.id)
  console.log(`Fetched ${deals.length} deals from HubSpot`)

  const insertDeal = db.prepare(`
    INSERT OR REPLACE INTO deals (id, user_id, account_id, hubspot_deal_id, hubspot_url, deal_name, contact_name, company_name, deal_value, stage, stage_entered_at, pipeline_id, close_date, is_won, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  let created = 0, updated = 0
  const now = Math.floor(Date.now() / 1000)

  for (const deal of deals) {
    const contactIds = deal.associations?.contacts?.results?.map(c => c.id) || []
    const stage = mapHubSpotStage(deal.properties.dealstage)
    const dealUrl = `https://app.hubspot.com/contacts/${portalId}/record/0-3/${deal.id}`
    const amount = deal.properties.amount ? parseFloat(deal.properties.amount) : null
    const isWon = stage === 'closed_won' ? 1 : 0
    const closeDate = isWon && deal.properties.closedate ? Math.floor(new Date(deal.properties.closedate).getTime() / 1000) : null

    // Find linked account
    let accountId = null, contactName = null, companyName = null
    for (const cid of contactIds) {
      const acct = db.prepare('SELECT id, name, company FROM accounts WHERE hubspot_id = ?').get(cid)
      if (acct) {
        accountId = acct.id
        contactName = acct.name
        companyName = acct.company
        break
      }
    }

    // Check existing
    const existing = db.prepare('SELECT id, stage_override FROM deals WHERE hubspot_deal_id = ? AND user_id = ?').get(deal.id, USER_ID)

    if (existing) {
      // Don't overwrite stage_override
      if (!existing.stage_override) {
        db.prepare('UPDATE deals SET deal_name = ?, deal_value = ?, stage = ?, hubspot_url = ?, pipeline_id = ?, is_won = ?, close_date = ?, contact_name = COALESCE(?, contact_name), company_name = COALESCE(?, company_name), account_id = COALESCE(?, account_id), updated_at = ? WHERE id = ?')
          .run(deal.properties.dealname || 'Unnamed', amount, stage, dealUrl, deal.properties.pipeline, isWon, closeDate, contactName, companyName, accountId, now, existing.id)
      }
      updated++
    } else {
      insertDeal.run(
        randomUUID(), USER_ID, accountId, deal.id, dealUrl,
        deal.properties.dealname || 'Unnamed Deal', contactName, companyName,
        amount, stage, now, deal.properties.pipeline, closeDate, isWon, now, now
      )
      created++
    }

    console.log(`  ${existing ? 'Updated' : 'Created'}: ${deal.properties.dealname} [${stage}] ${amount ? '$' + amount : ''}`)
  }

  console.log(`\nDone! Created: ${created}, Updated: ${updated}, Total: ${deals.length}`)

  // Show summary
  const summary = db.prepare("SELECT stage, COUNT(*) as count FROM deals WHERE user_id = ? GROUP BY stage").all(USER_ID)
  console.log('\nDeals by stage:')
  for (const row of summary) {
    console.log(`  ${row.stage}: ${row.count}`)
  }

  db.close()
}

main().catch(console.error)
