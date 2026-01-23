import { initializeDatabase } from '../lib/db'

const HUBSPOT_ACCESS_TOKEN = process.env.HUBSPOT_ACCESS_TOKEN

interface HubSpotContact {
  id: string
  properties: {
    email?: string
    firstname?: string
    lastname?: string
    company?: string
    phone?: string
    hs_lead_status?: string
    lastmodifieddate?: string
    notes_last_updated?: string
    hs_last_sales_activity_date?: string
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
    hs_lastmodifieddate?: string
  }
  associations?: {
    contacts?: { results: { id: string }[] }
  }
}

async function fetchContacts(): Promise<HubSpotContact[]> {
  const response = await fetch(
    'https://api.hubapi.com/crm/v3/objects/contacts?limit=100&properties=email,firstname,lastname,company,phone,hs_lead_status,lastmodifieddate,notes_last_updated,hs_last_sales_activity_date',
    {
      headers: {
        Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
    }
  )

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`HubSpot API error: ${response.status} - ${error}`)
  }

  const data = await response.json()
  return data.results || []
}

async function fetchDeals(): Promise<HubSpotDeal[]> {
  const response = await fetch(
    'https://api.hubapi.com/crm/v3/objects/deals?limit=100&properties=dealname,amount,dealstage,closedate,pipeline,hs_lastmodifieddate&associations=contacts',
    {
      headers: {
        Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
    }
  )

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`HubSpot API error: ${response.status} - ${error}`)
  }

  const data = await response.json()
  return data.results || []
}

async function main() {
  console.log('🧚 Follow Up Fairy - HubSpot Sync')
  console.log('================================\n')

  if (!HUBSPOT_ACCESS_TOKEN) {
    console.error('❌ HUBSPOT_ACCESS_TOKEN not set in environment')
    process.exit(1)
  }

  console.log('📊 Initializing database...')
  initializeDatabase()
  console.log('✅ Database ready\n')

  console.log('📥 Fetching contacts from HubSpot...')
  try {
    const contacts = await fetchContacts()
    console.log(`✅ Found ${contacts.length} contacts\n`)

    console.log('Contacts:')
    console.log('---------')
    for (const contact of contacts) {
      const name = [contact.properties.firstname, contact.properties.lastname]
        .filter(Boolean)
        .join(' ') || contact.properties.email || 'Unknown'
      const company = contact.properties.company || 'No company'
      const lastActivity = contact.properties.hs_last_sales_activity_date
        ? new Date(contact.properties.hs_last_sales_activity_date).toLocaleDateString()
        : 'Never'

      console.log(`  • ${name} @ ${company} (Last activity: ${lastActivity})`)
    }

    console.log('\n📥 Fetching deals from HubSpot...')
    const deals = await fetchDeals()
    console.log(`✅ Found ${deals.length} deals\n`)

    console.log('Deals:')
    console.log('------')
    for (const deal of deals) {
      const name = deal.properties.dealname || 'Unnamed deal'
      const amount = deal.properties.amount
        ? `$${parseFloat(deal.properties.amount).toLocaleString()}`
        : 'No amount'
      const stage = deal.properties.dealstage || 'Unknown stage'

      console.log(`  • ${name} - ${amount} (${stage})`)
    }

    console.log('\n✨ Sync complete!')
    console.log(`   ${contacts.length} contacts, ${deals.length} deals`)

  } catch (error) {
    console.error('❌ Error:', error)
    process.exit(1)
  }
}

main()
