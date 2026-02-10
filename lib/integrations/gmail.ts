import { db, accounts, activities, authAccounts, generateId } from '@/lib/db'
import { eq, and } from 'drizzle-orm'
import { getDaysSince } from '@/lib/utils'
import { analyzeSentiment } from '@/lib/ai/sentiment'

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1'

interface GmailMessage {
  id: string
  threadId: string
  labelIds: string[]
  snippet: string
  payload: {
    headers: { name: string; value: string }[]
    body?: { data?: string }
    parts?: { body?: { data?: string } }[]
  }
  internalDate: string
}

interface GmailThread {
  id: string
  messages: GmailMessage[]
}

// Refresh the access token using the refresh token
async function refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; expiresAt: number } | null> {
  try {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        refresh_token: refreshToken,
      }),
    })

    if (!response.ok) {
      console.error('Failed to refresh token:', await response.text())
      return null
    }

    const data = await response.json()
    return {
      accessToken: data.access_token,
      expiresAt: Math.floor(Date.now() / 1000) + data.expires_in,
    }
  } catch (error) {
    console.error('Error refreshing token:', error)
    return null
  }
}

// Get access token from database
async function getAccessToken(userId: string): Promise<string | null> {
  // Fetch the Google account from authAccounts table
  const [account] = await db.select()
    .from(authAccounts)
    .where(and(
      eq(authAccounts.userId, userId),
      eq(authAccounts.provider, 'google')
    ))

  if (!account) {
    return null
  }

  // Check if token is expired (with 5 minute buffer)
  const now = Math.floor(Date.now() / 1000)
  const isExpired = account.expiresAt ? account.expiresAt < (now + 300) : true

  if (isExpired && account.refreshToken) {
    // Refresh the token
    const newTokens = await refreshAccessToken(account.refreshToken)
    if (newTokens) {
      // Update the token in the database
      await db.update(authAccounts)
        .set({
          accessToken: newTokens.accessToken,
          expiresAt: newTokens.expiresAt,
        })
        .where(eq(authAccounts.id, account.id))

      return newTokens.accessToken
    }
    return null
  }

  return account.accessToken
}

// Parse email headers
function getHeader(headers: { name: string; value: string }[], name: string): string | undefined {
  return headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value
}

// Extract email address from header
function extractEmail(header: string | undefined): string | null {
  if (!header) return null
  const match = header.match(/<([^>]+)>/) || header.match(/([^\s,]+@[^\s,]+)/)
  return match ? match[1] : null
}

// Decode base64 email body
function decodeBody(data: string | undefined): string {
  if (!data) return ''
  try {
    return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8')
  } catch {
    return ''
  }
}

// Fetch messages from Gmail
async function fetchMessages(
  accessToken: string,
  query: string = '',
  maxResults: number = 50
): Promise<GmailMessage[]> {
  const params = new URLSearchParams({
    maxResults: maxResults.toString(),
    q: query,
  })

  const listResponse = await fetch(
    `${GMAIL_API_BASE}/users/me/messages?${params}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  if (!listResponse.ok) {
    const errorBody = await listResponse.text()
    console.error('Gmail API error details:', errorBody)
    throw new Error(`Gmail API error: ${listResponse.status} - ${errorBody}`)
  }

  const listData = await listResponse.json()
  const messageIds = listData.messages || []

  // Fetch full message details
  const messages: GmailMessage[] = []
  for (const { id } of messageIds.slice(0, maxResults)) {
    const msgResponse = await fetch(
      `${GMAIL_API_BASE}/users/me/messages/${id}?format=full`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    )

    if (msgResponse.ok) {
      messages.push(await msgResponse.json())
    }
  }

  return messages
}

// Fetch thread details
async function fetchThread(accessToken: string, threadId: string): Promise<GmailThread | null> {
  const response = await fetch(
    `${GMAIL_API_BASE}/users/me/threads/${threadId}?format=full`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  if (!response.ok) return null
  return response.json()
}

// Check if user has replied to a thread
function hasUserReplied(thread: GmailThread, userEmail: string): boolean {
  return thread.messages.some((msg) => {
    const from = getHeader(msg.payload.headers, 'From')
    return from?.toLowerCase().includes(userEmail.toLowerCase())
  })
}

// Get last message in thread
function getLastMessage(thread: GmailThread): GmailMessage | null {
  if (!thread.messages.length) return null
  return thread.messages[thread.messages.length - 1]
}

// Main sync function
export async function syncGmail(userId: string): Promise<number> {
  const accessToken = await getAccessToken(userId)

  if (!accessToken) {
    throw new Error('Gmail not connected. Please authenticate first.')
  }

  let syncedCount = 0

  try {
    // Get user's email address
    const profileResponse = await fetch(
      `${GMAIL_API_BASE}/users/me/profile`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    )

    if (!profileResponse.ok) {
      const errorBody = await profileResponse.text()
      console.error('Gmail profile error details:', errorBody)
      throw new Error(`Failed to get Gmail profile: ${profileResponse.status} - ${errorBody}`)
    }

    const profile = await profileResponse.json()
    const userEmail = profile.emailAddress

    // Fetch recent inbox messages (all, not just unread)
    const inboxMessages = await fetchMessages(
      accessToken,
      'in:inbox newer_than:30d',
      100
    )

    // Fetch recent sent messages
    const sentMessages = await fetchMessages(
      accessToken,
      'in:sent newer_than:30d',
      100
    )

    // Process messages and find threads needing response
    const processedThreads = new Set<string>()

    for (const message of [...inboxMessages, ...sentMessages]) {
      if (processedThreads.has(message.threadId)) continue
      processedThreads.add(message.threadId)

      const from = getHeader(message.payload.headers, 'From')
      const to = getHeader(message.payload.headers, 'To')
      const subject = getHeader(message.payload.headers, 'Subject')
      const date = new Date(parseInt(message.internalDate))

      // Determine if inbound or outbound
      const isInbound = !from?.toLowerCase().includes(userEmail.toLowerCase())
      const contactEmail = isInbound ? extractEmail(from) : extractEmail(to)

      if (!contactEmail) continue

      // Skip internal emails and corporate spam
      const skipDomains = [
        '@pray.com',
        '@zoom.us',
        '@vercel.com',
        '@turso.tech',
        '@ramp.com',
        '@united.com',
        '@mail.anthropic.com',
        '@dbeaver.com',
        '@surveymonkeyuser.com',
        '@notifications.hubspot.com',
        '@opentable.com',
        '@outliergtmteam.com',
        '@googlemail.com',
      ]
      const emailLower = contactEmail.toLowerCase()
      if (skipDomains.some(d => emailLower.includes(d)) ||
          emailLower.includes('noreply') ||
          emailLower.includes('no-reply')) {
        continue
      }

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
          name: from?.split('<')[0].trim() || contactEmail,
          email: contactEmail,
          category: 'fresh',
          lastTouchDate: date,
        })
        account = [{ id: newAccountId } as any]
      } else {
        // Update last touch date
        await db.update(accounts)
          .set({
            lastTouchDate: date,
            updatedAt: new Date(),
          })
          .where(eq(accounts.email, contactEmail))
      }

      // Check if activity already exists
      const existingActivity = await db.select()
        .from(activities)
        .where(eq(activities.externalId, message.id))

      if (existingActivity.length === 0) {
        // Get thread to check reply status
        const thread = await fetchThread(accessToken, message.threadId)
        const needsResponse = thread
          ? isInbound && !hasUserReplied(thread, userEmail)
          : isInbound

        // Get message body
        const body = message.payload.body?.data
          ? decodeBody(message.payload.body.data)
          : message.payload.parts?.[0]?.body?.data
            ? decodeBody(message.payload.parts[0].body.data)
            : ''

        // Run sentiment analysis on inbound emails
        let sentiment: 'positive' | 'negative' | 'neutral' | null = null
        let sentimentScore: number | null = null
        let suggestedCategory: 'found' | 'lost' | 'flip' | null = null

        if (isInbound && (body || message.snippet)) {
          try {
            const analysis = await analyzeSentiment(body || message.snippet)
            sentiment = analysis.sentiment
            sentimentScore = analysis.score
            suggestedCategory = analysis.suggestedCategory
            console.log(`Sentiment for ${contactEmail}: ${sentiment} (${suggestedCategory})`)
          } catch (error) {
            console.error('Sentiment analysis error:', error)
          }
        }

        await db.insert(activities).values({
          id: generateId(),
          accountId: account[0].id,
          userId,
          source: 'email',
          type: 'email',
          direction: isInbound ? 'inbound' : 'outbound',
          subject,
          content: body,
          snippet: message.snippet,
          externalId: message.id,
          threadId: message.threadId,
          activityDate: date,
          isUnread: message.labelIds?.includes('UNREAD'),
          needsResponse,
          sentiment,
          sentimentScore,
        })

        // Update account category based on sentiment or unreplied status
        if (isInbound && suggestedCategory) {
          // Inbound email with sentiment - categorize as found/lost/flip
          await db.update(accounts)
            .set({
              category: suggestedCategory,
              updatedAt: new Date(),
            })
            .where(eq(accounts.id, account[0].id))
        } else if (needsResponse && getDaysSince(date) >= 1) {
          // Unreplied inbound message older than 1 day - mark as fire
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
    console.error('Gmail sync error:', error)
    throw error
  }
}

// OAuth URL generator
export function getGmailAuthUrl(redirectUri: string): string {
  const clientId = process.env.GOOGLE_CLIENT_ID
  const scopes = [
    'https://www.googleapis.com/auth/gmail.readonly',
    'email',
    'profile',
  ].join(' ')

  return `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scopes)}&access_type=offline&prompt=consent`
}

// Exchange code for tokens
export async function exchangeGmailCode(code: string, redirectUri: string) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri,
      code,
    }),
  })

  if (!response.ok) {
    throw new Error('Failed to exchange Gmail code')
  }

  return response.json()
}
