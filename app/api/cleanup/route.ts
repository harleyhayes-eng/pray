import { NextRequest, NextResponse } from 'next/server'
import { deduplicateTasks, syncTaskCategories, recategorizeAllAccounts } from '@/lib/categorization'
import { requireAuth } from '@/lib/auth-helpers'

// POST /api/cleanup - Clean up duplicate tasks and sync categories
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    // Step 1: Recategorize all accounts based on current activity
    const recategorized = await recategorizeAllAccounts(userId)
    console.log(`Recategorized ${recategorized.length} accounts`)

    // Step 2: Sync task categories with account categories
    await syncTaskCategories(userId)
    console.log('Synced task categories with account categories')

    // Step 3: Remove duplicate pending tasks (keep only one per account)
    const deletedCount = await deduplicateTasks(userId)
    console.log(`Removed ${deletedCount} duplicate tasks`)

    return NextResponse.json({
      success: true,
      recategorized: recategorized.length,
      duplicatesRemoved: deletedCount,
      message: `Cleaned up ${deletedCount} duplicate tasks and recategorized ${recategorized.length} accounts`,
    })
  } catch (error) {
    console.error('Error during cleanup:', error)
    return NextResponse.json(
      { error: 'Failed to cleanup' },
      { status: 500 }
    )
  }
}
