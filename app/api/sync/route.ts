import { NextRequest, NextResponse } from 'next/server'
import { db, syncStatus, generateId } from '@/lib/db'
import { eq, and } from 'drizzle-orm'
import { syncHubSpot } from '@/lib/integrations/hubspot'
import { syncGmail } from '@/lib/integrations/gmail'
import { syncIMessages } from '@/lib/integrations/imessage'
import { generateTasks, deduplicateTasks } from '@/lib/categorization'
import type { ActivitySource } from '@/lib/db/schema'
import { requireAuth } from '@/lib/auth-helpers'

// POST /api/sync - Trigger sync for one or all sources
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const body = await request.json()
    const source = body.source as ActivitySource | 'all'

    const results: Record<string, { success: boolean; error?: string; count?: number; tasksCreated?: number }> = {}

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
            // Use Google OAuth tokens from authAccounts table
            count = await syncGmail(userId)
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

        // Generate tasks for any new activities
        const tasksCreated = await generateTasks(userId)
        console.log(`Generated ${tasksCreated} tasks after ${src} sync`)

        // Clean up any duplicate pending tasks (keep only one per account)
        const deletedDuplicates = await deduplicateTasks(userId)
        if (deletedDuplicates > 0) {
          console.log(`Cleaned up ${deletedDuplicates} duplicate tasks`)
        }

        results[src] = { success: true, count, tasksCreated }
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
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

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
