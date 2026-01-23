import Database from 'better-sqlite3'
import { db, accounts, activities, generateId } from '@/lib/db'
import { eq } from 'drizzle-orm'
import { getDaysSince } from '@/lib/utils'
import path from 'path'
import os from 'os'

const MESSAGES_DB_PATH = path.join(os.homedir(), 'Library/Messages/chat.db')

interface iMessageRow {
  message_id: number
  text: string
  is_from_me: number
  date: number
  handle_id: string
  phone_or_email: string
  display_name: string | null
  chat_id: string
}

// Convert Apple's timestamp (nanoseconds since 2001-01-01) to JS Date
function appleTimestampToDate(timestamp: number): Date {
  // Apple uses nanoseconds since 2001-01-01
  // We need to convert to milliseconds since 1970-01-01
  const appleEpoch = Date.UTC(2001, 0, 1)
  const milliseconds = timestamp / 1000000 // Convert nanoseconds to milliseconds
  return new Date(appleEpoch + milliseconds)
}

// Normalize phone number for matching
function normalizePhone(phone: string): string {
  // Remove all non-numeric characters
  const digits = phone.replace(/\D/g, '')
  // Return last 10 digits (US phone numbers)
  return digits.slice(-10)
}

// Check if a handle is a phone number vs email
function isPhoneNumber(handle: string): boolean {
  const cleaned = handle.replace(/\D/g, '')
  return cleaned.length >= 10
}

// Sync iMessages from local database
export async function syncIMessages(userId: string, daysBack: number = 30): Promise<number> {
  let messagesDb: Database.Database | null = null

  try {
    // Open the Messages database in read-only mode
    messagesDb = new Database(MESSAGES_DB_PATH, { readonly: true })

    // Calculate date threshold
    const thresholdDate = new Date()
    thresholdDate.setDate(thresholdDate.getDate() - daysBack)

    // Apple timestamp for threshold (nanoseconds since 2001-01-01)
    const appleEpoch = Date.UTC(2001, 0, 1)
    const thresholdAppleTimestamp = (thresholdDate.getTime() - appleEpoch) * 1000000

    // Query recent messages with contact info
    const messages = messagesDb.prepare(`
      SELECT
        m.ROWID as message_id,
        m.text,
        m.is_from_me,
        m.date,
        h.ROWID as handle_id,
        h.id as phone_or_email,
        h.uncanonicalized_id as display_name,
        c.chat_identifier as chat_id
      FROM message m
      JOIN handle h ON m.handle_id = h.ROWID
      JOIN chat_message_join cmj ON m.ROWID = cmj.message_id
      JOIN chat c ON cmj.chat_id = c.ROWID
      WHERE m.date > ?
        AND m.text IS NOT NULL
        AND m.text != ''
      ORDER BY m.date DESC
      LIMIT 500
    `).all(thresholdAppleTimestamp) as iMessageRow[]

    let syncedCount = 0
    const processedChats = new Set<string>()

    for (const msg of messages) {
      // Skip if we've already processed this chat's latest message
      const chatKey = msg.phone_or_email
      if (processedChats.has(chatKey)) continue
      processedChats.add(chatKey)

      const contactIdentifier = msg.phone_or_email
      const isInbound = msg.is_from_me === 0
      const messageDate = appleTimestampToDate(msg.date)

      // Skip very old messages
      if (getDaysSince(messageDate) > daysBack) continue

      // Find or create account for this contact
      let account = null

      if (isPhoneNumber(contactIdentifier)) {
        // Try to match by phone number
        const normalizedPhone = normalizePhone(contactIdentifier)
        const allAccounts = await db.select().from(accounts)

        account = allAccounts.find(a => {
          if (!a.phone) return false
          return normalizePhone(a.phone) === normalizedPhone
        })

        if (!account) {
          // Create new account with phone
          const newAccountId = generateId()
          await db.insert(accounts).values({
            id: newAccountId,
            userId,
            name: msg.display_name || contactIdentifier,
            phone: contactIdentifier,
            category: 'fresh',
            lastTouchDate: messageDate,
          })
          account = { id: newAccountId }
        }
      } else {
        // It's an email - try to match
        const [existingAccount] = await db.select()
          .from(accounts)
          .where(eq(accounts.email, contactIdentifier.toLowerCase()))

        if (existingAccount) {
          account = existingAccount
        } else {
          // Create new account with email
          const newAccountId = generateId()
          await db.insert(accounts).values({
            id: newAccountId,
            userId,
            name: msg.display_name || contactIdentifier,
            email: contactIdentifier.toLowerCase(),
            category: 'fresh',
            lastTouchDate: messageDate,
          })
          account = { id: newAccountId }
        }
      }

      if (!account) continue

      // Check if activity already exists
      const externalId = `imsg-${msg.message_id}`
      const existingActivity = await db.select()
        .from(activities)
        .where(eq(activities.externalId, externalId))

      if (existingActivity.length === 0) {
        // Check if this is an unreplied inbound message
        // Look for any outbound message after this one in the same chat
        const hasReplied = messagesDb!.prepare(`
          SELECT 1 FROM message m
          JOIN handle h ON m.handle_id = h.ROWID
          WHERE h.id = ?
            AND m.is_from_me = 1
            AND m.date > ?
          LIMIT 1
        `).get(contactIdentifier, msg.date)

        const needsResponse = isInbound && !hasReplied

        await db.insert(activities).values({
          id: generateId(),
          accountId: account.id,
          userId,
          source: 'sms',
          type: 'message',
          direction: isInbound ? 'inbound' : 'outbound',
          subject: null,
          content: msg.text,
          snippet: msg.text.substring(0, 100),
          externalId,
          threadId: msg.chat_id,
          activityDate: messageDate,
          isUnread: false,
          needsResponse,
        })

        // Update account category if unreplied inbound message > 1 day old
        if (needsResponse && getDaysSince(messageDate) >= 1) {
          await db.update(accounts)
            .set({
              category: 'fire',
              updatedAt: new Date(),
            })
            .where(eq(accounts.id, account.id))
        }

        // Update last touch date
        await db.update(accounts)
          .set({
            lastTouchDate: messageDate,
            updatedAt: new Date(),
          })
          .where(eq(accounts.id, account.id))

        syncedCount++
      }
    }

    return syncedCount
  } catch (error) {
    console.error('iMessage sync error:', error)
    throw error
  } finally {
    if (messagesDb) {
      messagesDb.close()
    }
  }
}
