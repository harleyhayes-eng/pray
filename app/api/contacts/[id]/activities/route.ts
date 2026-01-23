import { NextRequest, NextResponse } from 'next/server'

const HUBSPOT_ACCESS_TOKEN = process.env.HUBSPOT_ACCESS_TOKEN

interface HubSpotEngagementV1 {
  engagement: {
    id: number
    type: string
    timestamp: number
    bodyPreview?: string
    bodyPreviewHtml?: string
  }
  metadata: {
    body?: string
    subject?: string
    title?: string
    text?: string
    status?: string
    durationMilliseconds?: number
    toNumber?: string
    fromNumber?: string
    direction?: string
  }
}

interface LeadInfo {
  name: string
  label?: string
  stage?: string
  pipeline?: string
  company?: string
  createdAt?: string
  lastModified?: string
}

// Map engagement types
const typeMap: Record<string, string> = {
  EMAIL: 'email',
  CALL: 'call',
  MEETING: 'meeting',
  NOTE: 'note',
  TASK: 'task',
  LINKEDIN_MESSAGE: 'linkedin',
}

// Pipeline stage names for Instagram Outreach
const stageNames: Record<string, string> = {
  '1096330048': 'Identified',
  '1096330050': 'Direct Message Sent',
  '1096133706': 'Direct Message Replied',
  '1096407205': 'Attempting to Book Meeting',
  '1096330051': 'Meeting Scheduled',
  '1096330052': 'Disqualified',
}

function mapEngagements(engagements: HubSpotEngagementV1[]) {
  return engagements
    .filter((e) => typeMap[e.engagement.type])
    .map((e) => {
      const type = typeMap[e.engagement.type] || e.engagement.type.toLowerCase()
      const meta = e.metadata

      return {
        id: String(e.engagement.id),
        type,
        timestamp: new Date(e.engagement.timestamp).toISOString(),
        subject: meta.subject || meta.title,
        body: meta.body || meta.text || e.engagement.bodyPreview,
        direction: meta.direction,
        duration: meta.durationMilliseconds ? String(meta.durationMilliseconds) : undefined,
        status: meta.status,
      }
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
}

async function getLeadDetails(leadId: string): Promise<{ contactId: string | null, leadInfo: LeadInfo | null }> {
  const res = await fetch(
    `https://api.hubapi.com/crm/v3/objects/leads/${leadId}?properties=hs_lead_name,hs_lead_label,hs_pipeline_stage,hs_pipeline,hs_associated_company_name,hs_primary_contact_id,createdate,hs_lastmodifieddate`,
    {
      headers: { Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}` },
    }
  )

  if (!res.ok) return { contactId: null, leadInfo: null }

  const data = await res.json()
  const props = data.properties

  const leadInfo: LeadInfo = {
    name: props.hs_lead_name || 'Unknown',
    label: props.hs_lead_label,
    stage: stageNames[props.hs_pipeline_stage] || props.hs_pipeline_stage,
    pipeline: props.hs_pipeline === '753706626' ? 'Instagram Outreach' : props.hs_pipeline,
    company: props.hs_associated_company_name,
    createdAt: props.createdate,
    lastModified: props.hs_lastmodifieddate,
  }

  return {
    contactId: props.hs_primary_contact_id || null,
    leadInfo,
  }
}

async function fetchEngagementsForContact(contactId: string): Promise<{ engagements: HubSpotEngagementV1[], source: string }> {
  const contactRes = await fetch(
    `https://api.hubapi.com/engagements/v1/engagements/associated/contact/${contactId}/paged?limit=25`,
    {
      headers: { Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}` },
    }
  )

  if (!contactRes.ok) {
    return { engagements: [], source: 'none' }
  }

  const contactData = await contactRes.json()
  let engagements: HubSpotEngagementV1[] = contactData.results || []
  let source = 'contact'

  if (engagements.length === 0) {
    const companyAssocRes = await fetch(
      `https://api.hubapi.com/crm/v3/objects/contacts/${contactId}/associations/companies`,
      {
        headers: { Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}` },
      }
    )

    if (companyAssocRes.ok) {
      const companyAssocData = await companyAssocRes.json()
      const companyId = companyAssocData.results?.[0]?.id

      if (companyId) {
        const companyRes = await fetch(
          `https://api.hubapi.com/engagements/v1/engagements/associated/company/${companyId}/paged?limit=25`,
          {
            headers: { Authorization: `Bearer ${HUBSPOT_ACCESS_TOKEN}` },
          }
        )

        if (companyRes.ok) {
          const companyData = await companyRes.json()
          engagements = companyData.results || []
          source = 'company'
        }
      }
    }
  }

  return { engagements, source }
}

// GET /api/contacts/[id]/activities - Fetch recent activities for a HubSpot contact or lead
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    let { id: hubspotId } = await params

    if (!HUBSPOT_ACCESS_TOKEN) {
      return NextResponse.json(
        { error: 'HubSpot not configured' },
        { status: 500 }
      )
    }

    let source = 'contact'
    let leadInfo: LeadInfo | null = null

    // Check if this is a lead (prefixed with "lead-")
    if (hubspotId.startsWith('lead-')) {
      const leadId = hubspotId.replace('lead-', '')
      const { contactId, leadInfo: info } = await getLeadDetails(leadId)
      leadInfo = info

      if (!contactId) {
        // Return lead info even if no contact
        return NextResponse.json({
          activities: [],
          source: 'lead-no-contact',
          leadInfo
        })
      }

      hubspotId = contactId
      source = 'lead-contact'
    }

    const { engagements, source: engagementSource } = await fetchEngagementsForContact(hubspotId)
    const activities = mapEngagements(engagements).slice(0, 15)

    return NextResponse.json({
      activities,
      source: engagementSource || source,
      leadInfo
    })
  } catch (error) {
    console.error('Error fetching activities:', error)
    return NextResponse.json(
      { error: 'Failed to fetch activities' },
      { status: 500 }
    )
  }
}
