import { db, accounts, activities, generateId } from '@/lib/db'
import { eq } from 'drizzle-orm'
import { getDaysSince } from '@/lib/utils'

const NYLAS_API_BASE = 'https://api.us.nylas.com/v3'

// Patterns to identify automated/marketing senders (not real people needing response)
const AUTOMATED_SENDER_PATTERNS = [
  'noreply', 'no-reply', 'donotreply', 'notifications@', 'mailer-daemon', 'postmaster',
  'hubspot', 'zoom', 'avoma', 'calendly', 'google calendar',
  'newsletter', 'marketing@', 'promo@', 'offers@', 'deals@', 'news@', 'updates@',
  'hello@', 'team@', 'support@', 'info@',
]

const AUTOMATED_SUBJECT_PATTERNS = [
  'invitation:', 'updated invitation', 'canceled event', 'accepted:', 'declined:', 'tentative:',
  'unsubscribe', '% off', 'limited time', 'sale:', 'reminder:',
]

// Check if a message is from an automated/marketing source
function isAutomatedOrMarketing(senderName: string, senderEmail: string, subject: string): boolean {
  const name = (senderName || '').toLowerCase()
  const email = (senderEmail || '').toLowerCase()
  const subj = (subject || '').toLowerCase()

  // Check sender patterns
  const isAutomatedSender = AUTOMATED_SENDER_PATTERNS.some(p =>
    name.includes(p) || email.includes(p)
  )

  // Check subject patterns
  const isAutomatedSubject = AUTOMATED_SUBJECT_PATTERNS.some(p =>
    subj.includes(p)
  )

  return isAutomatedSender || isAutomatedSubject
}

interface NylasMessage {
  id: string
  thread_id: string
  subject: string
  snippet: string
  from: { name?: string; email: string }[]
  to: { name?: string; email: string }[]
  date: number
  unread: boolean
  folders: string[]
  body?: string
}

interface NylasThread {
  id: string
  subject: string
  snippet: string
  last_message_timestamp: number
  unread: boolean
  participants: { name?: string; email: string }[]
  message_ids: string[]
}

// Make authenticated request to Nylas API
async function nylasRequest(
  endpoint: string,
  grantId: string,
  options: RequestInit = {}
): Promise<any> {
  const apiKey = process.env.NYLAS_API_KEY
  if (!apiKey) {
    throw new Error('NYLAS_API_KEY not configured')
  }

  const response = await fetch(`${NYLAS_API_BASE}/grants/${grantId}${endpoint}`, {
    ...options,
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Nylas API error: ${response.status} - ${error}`)
  }

  return response.json()
}

// Fetch recent messages from Nylas
async function fetchMessages(
  grantId: string,
  query: Record<string, string> = {},
  limit: number = 50
): Promise<NylasMessage[]> {
  const params = new URLSearchParams({
    limit: limit.toString(),
    ...query,
  })

  const response = await nylasRequest(`/messages?${params}`, grantId)
  return response.data || []
}

// Fetch thread details
async function fetchThread(grantId: string, threadId: string): Promise<NylasThread | null> {
  try {
    const response = await nylasRequest(`/threads/${threadId}`, grantId)
    return response.data
  } catch {
    return null
  }
}

// Get user's email address from grant
async function getGrantEmail(grantId: string): Promise<string> {
  const apiKey = process.env.NYLAS_API_KEY
  const response = await fetch(`${NYLAS_API_BASE}/grants/${grantId}`, {
    headers: {
      'Authorization': `Bearer ${apiKey}`,
    },
  })

  if (!response.ok) {
    throw new Error('Failed to get grant info')
  }

  const data = await response.json()
  return data.data.email
}

// Main sync function using Nylas
export async function syncNylasEmail(userId: string, grantId: string): Promise<number> {
  if (!grantId) {
    throw new Error('Nylas not connected. Please authenticate first.')
  }

  let syncedCount = 0

  try {
    // Get user's email address
    const userEmail = await getGrantEmail(grantId)

    // Fetch recent messages (last 50)
    const allMessages = await fetchMessages(grantId, {}, 50)

    // Process messages
    const processedThreads = new Set<string>()

    for (const message of allMessages) {
      if (processedThreads.has(message.thread_id)) continue
      processedThreads.add(message.thread_id)

      // Determine if inbound or outbound
      const fromEmail = message.from[0]?.email?.toLowerCase()
      const isInbound = fromEmail !== userEmail.toLowerCase()

      const contactEmail = isInbound
        ? message.from[0]?.email
        : message.to[0]?.email

      if (!contactEmail) continue

      const contactName = isInbound
        ? message.from[0]?.name
        : message.to[0]?.name

      const activityDate = new Date(message.date * 1000)

      // Find or create account for this contact
      let account = await db.select()
        .from(accounts)
        .where(eq(accounts.email, contactEmail))

      if (account.length === 0) {
        // Create new account
        const newAccountId = generateId()
        await db.insert(accounts).values({
          id: newAccountId,
          userId,
          name: contactName || contactEmail,
          email: contactEmail,
          category: 'fresh',
          lastTouchDate: activityDate,
        })
        account = [{ id: newAccountId } as any]
      } else {
        // Update last touch date
        await db.update(accounts)
          .set({
            lastTouchDate: activityDate,
            updatedAt: new Date(),
          })
          .where(eq(accounts.email, contactEmail))
      }

      // Check if activity already exists
      const existingActivity = await db.select()
        .from(activities)
        .where(eq(activities.externalId, message.id))

      if (existingActivity.length === 0) {
        // Check if user has replied AFTER this message in the thread
        const thread = await fetchThread(grantId, message.thread_id)
        let hasUserReplied = false

        if (thread && thread.message_ids && thread.message_ids.length > 1) {
          // Find the position of this message in the thread
          const messageIndex = thread.message_ids.indexOf(message.id)
          // Check if there's a message from the user AFTER this one
          // This requires checking the messages, but we can approximate by checking
          // if the user is a participant and there are messages after this one
          const messagesAfter = messageIndex >= 0 ? thread.message_ids.slice(messageIndex + 1) : []
          // If the user sent a message after this inbound message, they replied
          // For now, we check if user participated AND this isn't the last message
          hasUserReplied = messagesAfter.length > 0 && thread.participants?.some(
            p => p.email.toLowerCase() === userEmail.toLowerCase()
          )
        }

        // Only mark as needing response if:
        // 1. It's inbound
        // 2. User hasn't replied AFTER this message
        // 3. It's NOT from an automated/marketing source
        const isAutomated = isAutomatedOrMarketing(
          contactName || '',
          contactEmail,
          message.subject || ''
        )
        const needsResponse = isInbound && !hasUserReplied && !isAutomated

        await db.insert(activities).values({
          id: generateId(),
          accountId: account[0].id,
          userId,
          source: 'email',
          type: 'email',
          direction: isInbound ? 'inbound' : 'outbound',
          subject: message.subject,
          content: message.body || '',
          snippet: message.snippet,
          externalId: message.id,
          threadId: message.thread_id,
          activityDate,
          isUnread: message.unread,
          needsResponse,
        })

        // Update account category to fire ONLY if real person needs response
        if (needsResponse && getDaysSince(activityDate) >= 1) {
          await db.update(accounts)
            .set({
              category: 'fire',
              updatedAt: new Date(),
            })
            .where(eq(accounts.id, account[0].id))
        }

        syncedCount++
      }
    }

    return syncedCount
  } catch (error) {
    console.error('Nylas sync error:', error)
    throw error
  }
}

// Generate Nylas hosted auth URL
export function getNylasAuthUrl(redirectUri: string, state?: string): string {
  const clientId = process.env.NYLAS_CLIENT_ID
  if (!clientId) {
    throw new Error('NYLAS_CLIENT_ID not configured')
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    access_type: 'offline',
  })

  if (state) {
    params.append('state', state)
  }

  return `https://api.us.nylas.com/v3/connect/auth?${params}`
}

// Calendar event interface
interface NylasEvent {
  id: string
  title: string
  description?: string
  when: {
    start_time?: number
    end_time?: number
    start_date?: string
    end_date?: string
  }
  participants: { name?: string; email: string; status?: string }[]
  organizer?: { name?: string; email: string }
  status: string
  busy: boolean
}

// Fetch calendars
async function fetchCalendars(grantId: string): Promise<{ id: string; name: string; is_primary: boolean }[]> {
  const response = await nylasRequest('/calendars', grantId)
  return response.data || []
}

// Fetch calendar events
async function fetchEvents(
  grantId: string,
  calendarId: string,
  startTime: number,
  endTime: number,
  limit: number = 50
): Promise<NylasEvent[]> {
  const params = new URLSearchParams({
    limit: limit.toString(),
    start: startTime.toString(),
    end: endTime.toString(),
    calendar_id: calendarId,
  })

  const response = await nylasRequest(`/events?${params}`, grantId)
  return response.data || []
}

// Sync calendar events
export async function syncNylasCalendar(userId: string, grantId: string): Promise<number> {
  if (!grantId) {
    throw new Error('Nylas not connected. Please authenticate first.')
  }

  let syncedCount = 0

  try {
    const userEmail = await getGrantEmail(grantId)

    // Get all calendars
    const calendars = await fetchCalendars(grantId)

    // Get primary calendar or first one
    const primaryCalendar = calendars.find(c => c.is_primary) || calendars[0]
    if (!primaryCalendar) {
      throw new Error('No calendars found')
    }

    // Get events from last 30 days to next 30 days
    const now = Math.floor(Date.now() / 1000)
    const thirtyDaysAgo = now - (30 * 24 * 60 * 60)
    const thirtyDaysFromNow = now + (30 * 24 * 60 * 60)

    const events = await fetchEvents(grantId, primaryCalendar.id, thirtyDaysAgo, thirtyDaysFromNow, 100)

    for (const event of events) {
      // Skip events without participants (personal events)
      if (!event.participants || event.participants.length === 0) continue

      // Find external participants (not the user)
      const externalParticipants = event.participants.filter(
        p => p.email.toLowerCase() !== userEmail.toLowerCase()
      )

      if (externalParticipants.length === 0) continue

      // Get event time
      const eventTime = event.when.start_time
        ? new Date(event.when.start_time * 1000)
        : event.when.start_date
          ? new Date(event.when.start_date)
          : new Date()

      // Process each external participant
      for (const participant of externalParticipants) {
        const contactEmail = participant.email
        if (!contactEmail) continue

        // Find or create account
        let account = await db.select()
          .from(accounts)
          .where(eq(accounts.email, contactEmail))

        if (account.length === 0) {
          const newAccountId = generateId()
          await db.insert(accounts).values({
            id: newAccountId,
            userId,
            name: participant.name || contactEmail,
            email: contactEmail,
            category: 'fresh',
            lastTouchDate: eventTime,
          })
          account = [{ id: newAccountId } as any]
        } else {
          // Update last touch date if this event is more recent
          const currentLastTouch = account[0].lastTouchDate
          if (!currentLastTouch || eventTime > new Date(currentLastTouch)) {
            await db.update(accounts)
              .set({
                lastTouchDate: eventTime,
                updatedAt: new Date(),
              })
              .where(eq(accounts.email, contactEmail))
          }
        }

        // Check if activity already exists
        const existingActivity = await db.select()
          .from(activities)
          .where(eq(activities.externalId, `cal-${event.id}-${contactEmail}`))

        if (existingActivity.length === 0) {
          await db.insert(activities).values({
            id: generateId(),
            accountId: account[0].id,
            userId,
            source: 'email', // Using email source for calendar since it's from same integration
            type: 'meeting',
            direction: event.organizer?.email.toLowerCase() === userEmail.toLowerCase() ? 'outbound' : 'inbound',
            subject: event.title || 'Meeting',
            content: event.description || '',
            snippet: event.title || 'Calendar event',
            externalId: `cal-${event.id}-${contactEmail}`,
            activityDate: eventTime,
            isUnread: false,
            needsResponse: false,
          })

          syncedCount++
        }
      }
    }

    return syncedCount
  } catch (error) {
    console.error('Nylas calendar sync error:', error)
    throw error
  }
}

// Exchange auth code for grant
export async function exchangeNylasCode(code: string, redirectUri: string): Promise<{ grantId: string; email: string }> {
  const apiKey = process.env.NYLAS_API_KEY
  const clientId = process.env.NYLAS_CLIENT_ID

  const response = await fetch(`${NYLAS_API_BASE}/connect/token`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: clientId,
      code,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Failed to exchange code: ${error}`)
  }

  const data = await response.json()
  return {
    grantId: data.grant_id,
    email: data.email,
  }
}
