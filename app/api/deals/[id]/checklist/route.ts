import { NextRequest, NextResponse } from 'next/server'
import { db, generateId } from '@/lib/db'
import { deals, dealChecklistItems } from '@/lib/db/schema'
import { eq, and } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'
import type { ChecklistItemKey } from '@/lib/db/schema'

const CHECKLIST_TEMPLATE: { key: ChecklistItemKey; label: string; sortOrder: number }[] = [
  { key: 'leader_name_chosen', label: 'Leader name chosen', sortOrder: 1 },
  { key: 'onboarding_call_set', label: 'Onboarding call set up', sortOrder: 2 },
  { key: 'leader_form_sent', label: 'Leader form sent', sortOrder: 3 },
  { key: 'leader_form_filled', label: 'Leader form filled out', sortOrder: 4 },
  { key: 'billing_set_up', label: 'Billing set up', sortOrder: 5 },
  { key: 'sf_campaign_launched', label: 'SF Campaign launched', sortOrder: 6 },
]

// GET /api/deals/[id]/checklist - Get checklist items (creates them if starting Super Funnel)
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    // Verify deal ownership
    const [deal] = await db.select().from(deals)
      .where(and(eq(deals.id, params.id), eq(deals.userId, userId)))

    if (!deal) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
    }

    let items = await db.select().from(dealChecklistItems)
      .where(eq(dealChecklistItems.dealId, params.id))
      .orderBy(dealChecklistItems.sortOrder)

    // If no items exist and superFunnelStarted, create them
    if (items.length === 0 && deal.superFunnelStarted) {
      for (const template of CHECKLIST_TEMPLATE) {
        await db.insert(dealChecklistItems).values({
          id: generateId(),
          dealId: params.id,
          userId,
          itemKey: template.key,
          label: template.label,
          sortOrder: template.sortOrder,
          isCompleted: false,
          createdAt: new Date(),
        })
      }
      items = await db.select().from(dealChecklistItems)
        .where(eq(dealChecklistItems.dealId, params.id))
        .orderBy(dealChecklistItems.sortOrder)
    }

    // Backfill missing checklist items and fix stale labels
    if (items.length > 0) {
      const existingKeys = new Set(items.map(i => i.itemKey))
      const missing = CHECKLIST_TEMPLATE.filter(t => !existingKeys.has(t.key))
      let needsRefresh = missing.length > 0
      if (missing.length > 0) {
        for (const template of missing) {
          await db.insert(dealChecklistItems).values({
            id: generateId(),
            dealId: params.id,
            userId,
            itemKey: template.key,
            label: template.label,
            sortOrder: template.sortOrder,
            isCompleted: false,
            createdAt: new Date(),
          })
        }
      }
      // Fix stale labels and sort orders from template changes
      for (const item of items) {
        const template = CHECKLIST_TEMPLATE.find(t => t.key === item.itemKey)
        if (template && (item.label !== template.label || item.sortOrder !== template.sortOrder)) {
          await db.update(dealChecklistItems)
            .set({ label: template.label, sortOrder: template.sortOrder })
            .where(eq(dealChecklistItems.id, item.id))
          needsRefresh = true
        }
      }
      if (needsRefresh) {
        items = await db.select().from(dealChecklistItems)
          .where(eq(dealChecklistItems.dealId, params.id))
          .orderBy(dealChecklistItems.sortOrder)
      }
    }

    return NextResponse.json({ items })
  } catch (error) {
    console.error('Error fetching checklist:', error)
    return NextResponse.json({ error: 'Failed to fetch checklist' }, { status: 500 })
  }
}

// PATCH /api/deals/[id]/checklist - Toggle a checklist item
export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const body = await request.json()
    const { itemId, isCompleted, notes } = body

    if (!itemId && notes === undefined) {
      return NextResponse.json({ error: 'itemId is required' }, { status: 400 })
    }

    // Verify deal ownership
    const [deal] = await db.select().from(deals)
      .where(and(eq(deals.id, params.id), eq(deals.userId, userId)))

    if (!deal) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
    }

    // Build update payload
    const updates: Record<string, unknown> = {}
    if (isCompleted !== undefined) {
      updates.isCompleted = isCompleted
      updates.completedAt = isCompleted ? new Date() : null
    }
    if (notes !== undefined) {
      updates.notes = notes || null
    }

    if (Object.keys(updates).length > 0) {
      await db.update(dealChecklistItems)
        .set(updates)
        .where(and(
          eq(dealChecklistItems.id, itemId),
          eq(dealChecklistItems.dealId, params.id),
        ))
    }

    // Check if the item is sf_campaign_launched for pilot start date
    const [completedItem] = await db.select().from(dealChecklistItems)
      .where(eq(dealChecklistItems.id, itemId))

    if (completedItem?.itemKey === 'sf_campaign_launched') {
      if (isCompleted === true) {
        // Use the notes value as the date if provided, otherwise use today
        const launchDate = notes ? new Date(notes) : new Date()
        await db.update(deals)
          .set({ pilotStartDate: launchDate, updatedAt: new Date() })
          .where(eq(deals.id, params.id))
      } else if (notes !== undefined && completedItem.isCompleted) {
        // User updated the date after already checking the box — sync pilotStartDate
        const launchDate = notes ? new Date(notes) : new Date()
        await db.update(deals)
          .set({ pilotStartDate: launchDate, updatedAt: new Date() })
          .where(eq(deals.id, params.id))
      } else if (isCompleted === false) {
        await db.update(deals)
          .set({ pilotStartDate: null, updatedAt: new Date() })
          .where(eq(deals.id, params.id))
      }
    }

    // Return all items
    const items = await db.select().from(dealChecklistItems)
      .where(eq(dealChecklistItems.dealId, params.id))
      .orderBy(dealChecklistItems.sortOrder)

    // Return updated deal too
    const [updatedDeal] = await db.select().from(deals)
      .where(eq(deals.id, params.id))

    return NextResponse.json({ items, deal: updatedDeal })
  } catch (error) {
    console.error('Error updating checklist:', error)
    return NextResponse.json({ error: 'Failed to update checklist' }, { status: 500 })
  }
}
