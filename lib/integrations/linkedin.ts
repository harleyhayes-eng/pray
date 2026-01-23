import { db, accounts, activities, generateId } from '@/lib/db'
import { eq } from 'drizzle-orm'

// LinkedIn Sales Navigator API access is limited
// This is a placeholder for future implementation

const LINKEDIN_API_BASE = 'https://api.linkedin.com/v2'

interface LinkedInMessage {
  id: string
  from: {
    member: {
      firstName: string
      lastName: string
      linkedInProfileUrl: string
    }
  }
  body: string
  sentAt: number
  direction: 'INBOUND' | 'OUTBOUND'
}

// Get access token from database
async function getAccessToken(userId: string): Promise<string | null> {
  return process.env.LINKEDIN_ACCESS_TOKEN || null
}

// Fetch InMail conversations
async function fetchMessages(accessToken: string): Promise<LinkedInMessage[]> {
  // LinkedIn's messaging API requires special partnership access
  // This is a placeholder implementation

  const response = await fetch(
    `${LINKEDIN_API_BASE}/messages`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'X-Restli-Protocol-Version': '2.0.0',
      },
    }
  )

  if (!response.ok) {
    throw new Error(`LinkedIn API error: ${response.status}`)
  }

  const data = await response.json()
  return data.elements || []
}

// Main sync function
export async function syncLinkedIn(userId: string): Promise<number> {
  const accessToken = await getAccessToken(userId)

  if (!accessToken) {
    throw new Error('LinkedIn not connected. Please authenticate first.')
  }

  let syncedCount = 0

  try {
    // Note: Full LinkedIn messaging API access requires partnership
    // This implementation assumes you have the necessary access

    const messages = await fetchMessages(accessToken)

    for (const message of messages) {
      const memberName = `${message.from.member.firstName} ${message.from.member.lastName}`
      const profileUrl = message.from.member.linkedInProfileUrl

      // Find or create account
      let account = await db.select()
        .from(accounts)
        .where(eq(accounts.linkedinUrl, profileUrl))

      if (account.length === 0) {
        const newAccountId = generateId()
        await db.insert(accounts).values({
          id: newAccountId,
          userId,
          name: memberName,
          linkedinUrl: profileUrl,
          category: 'fresh',
          lastTouchDate: new Date(message.sentAt),
        })
        account = [{ id: newAccountId } as any]
      }

      // Check if activity exists
      const existingActivity = await db.select()
        .from(activities)
        .where(eq(activities.externalId, message.id))

      if (existingActivity.length === 0) {
        await db.insert(activities).values({
          id: generateId(),
          accountId: account[0].id,
          userId,
          source: 'linkedin',
          type: 'message',
          direction: message.direction === 'INBOUND' ? 'inbound' : 'outbound',
          content: message.body,
          snippet: message.body.substring(0, 200),
          externalId: message.id,
          activityDate: new Date(message.sentAt),
          needsResponse: message.direction === 'INBOUND',
        })

        syncedCount++
      }
    }

    return syncedCount
  } catch (error) {
    console.error('LinkedIn sync error:', error)
    throw error
  }
}

// OAuth URL generator
export function getLinkedInAuthUrl(redirectUri: string): string {
  const clientId = process.env.LINKEDIN_CLIENT_ID
  const scopes = [
    'r_liteprofile',
    'r_emailaddress',
    'w_member_social',
  ].join(' ')

  return `https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scopes)}`
}

// Exchange code for tokens
export async function exchangeLinkedInCode(code: string, redirectUri: string) {
  const response = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: process.env.LINKEDIN_CLIENT_ID!,
      client_secret: process.env.LINKEDIN_CLIENT_SECRET!,
    }),
  })

  if (!response.ok) {
    throw new Error('Failed to exchange LinkedIn code')
  }

  return response.json()
}
