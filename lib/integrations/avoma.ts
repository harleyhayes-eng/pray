import { db, accounts, activities, tasks, generateId } from '@/lib/db'
import { eq } from 'drizzle-orm'

const AVOMA_API_BASE = 'https://api.avoma.com/v1'

interface AvomaMeeting {
  id: string
  title: string
  start_time: string
  end_time: string
  participants: {
    email: string
    name: string
    is_host: boolean
  }[]
  transcript?: string
  action_items?: {
    id: string
    text: string
    assignee?: string
    due_date?: string
    status: 'open' | 'completed'
  }[]
  summary?: string
}

// Get access token from database
async function getAccessToken(userId: string): Promise<string | null> {
  return process.env.AVOMA_ACCESS_TOKEN || null
}

// Fetch recent meetings
async function fetchMeetings(
  accessToken: string,
  since?: Date
): Promise<AvomaMeeting[]> {
  const params = new URLSearchParams({
    limit: '50',
  })

  if (since) {
    params.set('start_time_after', since.toISOString())
  }

  const response = await fetch(
    `${AVOMA_API_BASE}/meetings?${params}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  )

  if (!response.ok) {
    throw new Error(`Avoma API error: ${response.status}`)
  }

  const data = await response.json()
  return data.meetings || []
}

// Fetch meeting details including transcript and action items
async function fetchMeetingDetails(
  accessToken: string,
  meetingId: string
): Promise<AvomaMeeting | null> {
  const response = await fetch(
    `${AVOMA_API_BASE}/meetings/${meetingId}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    }
  )

  if (!response.ok) return null
  return response.json()
}

// Main sync function
export async function syncAvoma(userId: string): Promise<number> {
  const accessToken = await getAccessToken(userId)

  if (!accessToken) {
    throw new Error('Avoma not connected. Please authenticate first.')
  }

  let syncedCount = 0

  try {
    // Fetch recent meetings (last 30 days)
    const since = new Date()
    since.setDate(since.getDate() - 30)

    const meetings = await fetchMeetings(accessToken, since)

    for (const meeting of meetings) {
      // Get full meeting details
      const details = await fetchMeetingDetails(accessToken, meeting.id)
      if (!details) continue

      // Find external participants (non-hosts)
      const externalParticipants = details.participants.filter((p) => !p.is_host)

      for (const participant of externalParticipants) {
        // Find or create account
        let account = await db.select()
          .from(accounts)
          .where(eq(accounts.email, participant.email))

        if (account.length === 0) {
          const newAccountId = generateId()
          await db.insert(accounts).values({
            id: newAccountId,
            userId,
            name: participant.name || participant.email,
            email: participant.email,
            category: 'fresh',
            lastTouchDate: new Date(meeting.start_time),
          })
          account = [{ id: newAccountId } as any]
        }

        // Check if activity already exists
        const existingActivity = await db.select()
          .from(activities)
          .where(eq(activities.externalId, meeting.id))

        if (existingActivity.length === 0) {
          // Create meeting activity
          await db.insert(activities).values({
            id: generateId(),
            accountId: account[0].id,
            userId,
            source: 'avoma',
            type: 'meeting',
            direction: 'outbound',
            subject: meeting.title,
            content: details.transcript,
            snippet: details.summary,
            externalId: meeting.id,
            activityDate: new Date(meeting.start_time),
          })

          // Create tasks for action items
          if (details.action_items) {
            for (const actionItem of details.action_items) {
              if (actionItem.status === 'completed') continue

              // Check if task already exists
              const existingTask = await db.select()
                .from(tasks)
                .where(eq(tasks.description, actionItem.text))

              if (existingTask.length === 0) {
                const dueDate = actionItem.due_date
                  ? new Date(actionItem.due_date)
                  : null
                const isOverdue = dueDate && dueDate < new Date()

                await db.insert(tasks).values({
                  id: generateId(),
                  accountId: account[0].id,
                  userId,
                  category: isOverdue ? 'fire' : 'fresh',
                  title: `Meeting action item: ${meeting.title}`,
                  description: actionItem.text,
                  source: 'avoma',
                  urgencyReason: isOverdue ? 'Action item overdue' : undefined,
                  dueDate,
                  status: 'pending',
                })
              }
            }
          }

          syncedCount++
        }
      }
    }

    return syncedCount
  } catch (error) {
    console.error('Avoma sync error:', error)
    throw error
  }
}

// OAuth URL generator
export function getAvomaAuthUrl(redirectUri: string): string {
  const clientId = process.env.AVOMA_CLIENT_ID

  return `https://app.avoma.com/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code`
}

// Exchange code for tokens
export async function exchangeAvomaCode(code: string, redirectUri: string) {
  const response = await fetch('https://api.avoma.com/v1/oauth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: process.env.AVOMA_CLIENT_ID!,
      client_secret: process.env.AVOMA_CLIENT_SECRET!,
      redirect_uri: redirectUri,
      code,
    }),
  })

  if (!response.ok) {
    throw new Error('Failed to exchange Avoma code')
  }

  return response.json()
}
