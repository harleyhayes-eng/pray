import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { deals, dealChecklistItems } from '@/lib/db/schema'
import { eq, and } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'
import type { DealStage } from '@/lib/db/schema'

// GET /api/deals/[id] - Get a single deal with its checklist
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const [deal] = await db.select().from(deals)
      .where(and(eq(deals.id, params.id), eq(deals.userId, userId)))

    if (!deal) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
    }

    const checklist = await db.select().from(dealChecklistItems)
      .where(eq(dealChecklistItems.dealId, params.id))
      .orderBy(dealChecklistItems.sortOrder)

    return NextResponse.json({
      deal: { ...deal, effectiveStage: (deal.stageOverride ?? deal.stage) as DealStage },
      checklist,
    })
  } catch (error) {
    console.error('Error fetching deal:', error)
    return NextResponse.json({ error: 'Failed to fetch deal' }, { status: 500 })
  }
}

// DELETE /api/deals/[id] - Delete a deal
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    await db.delete(dealChecklistItems).where(eq(dealChecklistItems.dealId, params.id))
    await db.delete(deals).where(and(eq(deals.id, params.id), eq(deals.userId, userId)))

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting deal:', error)
    return NextResponse.json({ error: 'Failed to delete deal' }, { status: 500 })
  }
}
