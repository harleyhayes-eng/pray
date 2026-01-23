import { NextRequest, NextResponse } from 'next/server'
import { db, syncStatus, generateId } from '@/lib/db'
import { eq, and } from 'drizzle-orm'
import { syncHubSpot } from '@/lib/integrations/hubspot'
import { syncNylasEmail, syncNylasCalendar } from '@/lib/integrations/nylas'
import { syncIMessages } from '@/lib/integrations/imessage'
import type { ActivitySource } from '@/lib/db/schema'

// POST /api/sync - Trigger sync for one or all sources
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const source = body.source as ActivitySource | 'all'
    const userId = 'demo-user'

    const results: Record<string, { success: boolean; error?: string; count?: number }> = {}

    const sourcesToSync: ActivitySource[] = source === 'all'
      ? ['hubspot', 'email']
      : [source]

    for (const src of sourcesToSync) {
      try {
        // Update sync status to in progress
        const existingStatus = await db.select()
          .from(syncStatus)
          .where(and(eq(syncStatus.userId, userId), eq(syncStatus.source, src)))

        if (existingStatus.length === 0) {
          await db.insert(syncStatus).values({
            id: generateId(),
            userId,
            source: src,
            lastSyncStatus: 'in_progress',
          })
        } else {
          await db.update(syncStatus)
            .set({ lastSyncStatus: 'in_progress', updatedAt: new Date() })
            .where(and(eq(syncStatus.userId, userId), eq(syncStatus.source, src)))
        }

        // Run the sync
        let count = 0
        switch (src) {
          case 'hubspot':
            count = await syncHubSpot(userId)
            break
          case 'email':
            // Get grant ID from sync status (stored in syncCursor)
            const emailStatus = existingStatus[0]
            if (!emailStatus?.syncCursor) {
              throw new Error('Gmail not connected. Please connect via Settings.')
            }
            count = await syncNylasEmail(userId, emailStatus.syncCursor)
            break
          case 'calendar':
            // Get grant ID from email sync status (same Nylas grant)
            const calEmailStatus = await db.select()
              .from(syncStatus)
              .where(and(eq(syncStatus.userId, userId), eq(syncStatus.source, 'email')))
            if (!calEmailStatus[0]?.syncCursor) {
              throw new Error('Gmail not connected. Please connect via Settings first.')
            }
            count = await syncNylasCalendar(userId, calEmailStatus[0].syncCursor)
            break
          case 'sms':
            // Sync iMessages from local Mac Messages database
            count = await syncIMessages(userId, 30)
            break
          default:
            throw new Error(`Sync not implemented for ${src}`)
        }

        // Update sync status to success
        await db.update(syncStatus)
          .set({
            lastSyncAt: new Date(),
            lastSyncStatus: 'success',
            lastSyncError: null,
            updatedAt: new Date(),
          })
          .where(and(eq(syncStatus.userId, userId), eq(syncStatus.source, src)))

        results[src] = { success: true, count }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error'

        // Update sync status to error
        await db.update(syncStatus)
          .set({
            lastSyncStatus: 'error',
            lastSyncError: errorMessage,
            updatedAt: new Date(),
          })
          .where(and(eq(syncStatus.userId, userId), eq(syncStatus.source, src)))

        results[src] = { success: false, error: errorMessage }
      }
    }

    return NextResponse.json({ results })
  } catch (error) {
    console.error('Error syncing:', error)
    return NextResponse.json(
      { error: 'Failed to sync' },
      { status: 500 }
    )
  }
}

// GET /api/sync - Get sync status for all sources
export async function GET(request: NextRequest) {
  try {
    const userId = 'demo-user'

    const statuses = await db.select()
      .from(syncStatus)
      .where(eq(syncStatus.userId, userId))

    return NextResponse.json({ statuses })
  } catch (error) {
    console.error('Error fetching sync status:', error)
    return NextResponse.json(
      { error: 'Failed to fetch sync status' },
      { status: 500 }
    )
  }
}
