import { db, accounts, activities, tasks, generateId } from '@/lib/db'
import { eq } from 'drizzle-orm'

const SLACK_API_BASE = 'https://slack.com/api'

interface SlackMessage {
  type: string
  user: string
  text: string
  ts: string
  thread_ts?: string
  channel: string
  files?: { url_private: string }[]
}

interface SlackUser {
  id: string
  name: string
  real_name: string
  profile: {
    email?: string
    display_name?: string
  }
}

interface SlackChannel {
  id: string
  name: string
  is_member: boolean
}

// Get access token from database
async function getAccessToken(userId: string): Promise<string | null> {
  return process.env.SLACK_ACCESS_TOKEN || null
}

// Fetch user profile
async function fetchUser(accessToken: string, userId: string): Promise<SlackUser | null> {
  const response = await fetch(
    `${SLACK_API_BASE}/users.info?user=${userId}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  if (!response.ok) return null
  const data = await response.json()
  return data.ok ? data.user : null
}

// Fetch recent DMs
async function fetchDirectMessages(
  accessToken: string,
  limit: number = 50
): Promise<{ channel: string; messages: SlackMessage[] }[]> {
  // First get DM channels
  const convResponse = await fetch(
    `${SLACK_API_BASE}/conversations.list?types=im&limit=20`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  if (!convResponse.ok) {
    throw new Error('Failed to fetch Slack conversations')
  }

  const convData = await convResponse.json()
  if (!convData.ok) {
    throw new Error(convData.error || 'Slack API error')
  }

  const results: { channel: string; messages: SlackMessage[] }[] = []

  for (const channel of convData.channels || []) {
    const histResponse = await fetch(
      `${SLACK_API_BASE}/conversations.history?channel=${channel.id}&limit=${limit}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    )

    if (histResponse.ok) {
      const histData = await histResponse.json()
      if (histData.ok) {
        results.push({
          channel: channel.id,
          messages: histData.messages || [],
        })
      }
    }
  }

  return results
}

// Fetch mentions (messages where user is @mentioned)
async function fetchMentions(
  accessToken: string,
  limit: number = 50
): Promise<SlackMessage[]> {
  const response = await fetch(
    `${SLACK_API_BASE}/search.messages?query=<@me>&count=${limit}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  if (!response.ok) {
    return []
  }

  const data = await response.json()
  return data.ok ? data.messages?.matches || [] : []
}

// Extract action items from message text
function extractActionItems(text: string): string[] {
  const actionPatterns = [
    /(?:can you|could you|please|need you to|@\w+)\s+(.+?)(?:\?|$)/gi,
    /(?:action item|todo|task):\s*(.+?)(?:\n|$)/gi,
    /(?:follow up|check in|send|share|update)\s+(.+?)(?:\.|!|\?|$)/gi,
  ]

  const items: string[] = []
  for (const pattern of actionPatterns) {
    const matches = text.matchAll(pattern)
    for (const match of matches) {
      if (match[1] && match[1].length > 10 && match[1].length < 200) {
        items.push(match[1].trim())
      }
    }
  }

  return items
}

// Main sync function
export async function syncSlack(userId: string): Promise<number> {
  const accessToken = await getAccessToken(userId)

  if (!accessToken) {
    throw new Error('Slack not connected. Please authenticate first.')
  }

  let syncedCount = 0

  try {
    // Get current user info
    const authResponse = await fetch(
      `${SLACK_API_BASE}/auth.test`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    )

    const authData = await authResponse.json()
    if (!authData.ok) {
      throw new Error('Failed to authenticate with Slack')
    }

    const currentUserId = authData.user_id

    // Fetch DMs
    const dms = await fetchDirectMessages(accessToken)

    for (const { channel, messages } of dms) {
      for (const message of messages) {
        // Skip bot messages and own messages
        if (message.user === currentUserId || message.type !== 'message') continue

        // Get sender info
        const sender = await fetchUser(accessToken, message.user)
        if (!sender) continue

        // Find or create account
        const email = sender.profile.email
        let account = email
          ? await db.select().from(accounts).where(eq(accounts.email, email))
          : []

        if (account.length === 0) {
          const newAccountId = generateId()
          await db.insert(accounts).values({
            id: newAccountId,
            userId,
            name: sender.real_name || sender.name,
            email: email || undefined,
            category: 'fresh',
            lastTouchDate: new Date(parseFloat(message.ts) * 1000),
          })
          account = [{ id: newAccountId } as any]
        }

        // Check if activity already exists
        const externalId = `slack-${channel}-${message.ts}`
        const existingActivity = await db.select()
          .from(activities)
          .where(eq(activities.externalId, externalId))

        if (existingActivity.length === 0) {
          await db.insert(activities).values({
            id: generateId(),
            accountId: account[0].id,
            userId,
            source: 'slack',
            type: 'message',
            direction: 'inbound',
            content: message.text,
            snippet: message.text.substring(0, 200),
            externalId,
            threadId: message.thread_ts,
            activityDate: new Date(parseFloat(message.ts) * 1000),
            needsResponse: true,
          })

          syncedCount++
        }
      }
    }

    // Fetch mentions and create tasks for action items
    const mentions = await fetchMentions(accessToken)

    for (const mention of mentions) {
      const actionItems = extractActionItems(mention.text)

      for (const actionItem of actionItems) {
        // Check if task already exists
        const existingTask = await db.select()
          .from(tasks)
          .where(eq(tasks.description, actionItem))

        if (existingTask.length === 0) {
          // Find account based on sender
          const sender = await fetchUser(accessToken, mention.user)
          let accountId: string | null = null

          if (sender?.profile.email) {
            const account = await db.select()
              .from(accounts)
              .where(eq(accounts.email, sender.profile.email))

            if (account.length > 0) {
              accountId = account[0].id
            }
          }

          if (accountId) {
            await db.insert(tasks).values({
              id: generateId(),
              accountId,
              userId,
              category: 'fire',
              title: 'Slack action item',
              description: actionItem,
              source: 'slack',
              urgencyReason: 'Mentioned in Slack',
              status: 'pending',
            })
          }
        }
      }
    }

    return syncedCount
  } catch (error) {
    console.error('Slack sync error:', error)
    throw error
  }
}

// OAuth URL generator
export function getSlackAuthUrl(redirectUri: string): string {
  const clientId = process.env.SLACK_CLIENT_ID
  const scopes = [
    'channels:history',
    'channels:read',
    'im:history',
    'im:read',
    'search:read',
    'users:read',
    'users:read.email',
  ].join(',')

  return `https://slack.com/oauth/v2/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${scopes}`
}

// Exchange code for tokens
export async function exchangeSlackCode(code: string, redirectUri: string) {
  const response = await fetch('https://slack.com/api/oauth.v2.access', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: process.env.SLACK_CLIENT_ID!,
      client_secret: process.env.SLACK_CLIENT_SECRET!,
      redirect_uri: redirectUri,
      code,
    }),
  })

  if (!response.ok) {
    throw new Error('Failed to exchange Slack code')
  }

  return response.json()
}
