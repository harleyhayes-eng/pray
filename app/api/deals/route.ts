import { NextRequest, NextResponse } from 'next/server'
import { db, generateId } from '@/lib/db'
import { deals } from '@/lib/db/schema'
import { eq, and, or } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'
import type { DealStage } from '@/lib/db/schema'

// GET /api/deals - List deals, optionally filtered by stage/section
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const { searchParams } = new URL(request.url)
    const section = searchParams.get('section') // pipeline, closed, superfunnel

    let results
    if (section === 'closed') {
      results = await db.select().from(deals)
        .where(and(
          eq(deals.userId, userId),
          eq(deals.isWon, true),
        ))
        .orderBy(deals.closeDate)
    } else if (section === 'superfunnel') {
      results = await db.select().from(deals)
        .where(and(
          eq(deals.userId, userId),
          eq(deals.superFunnelStarted, true),
        ))
        .orderBy(deals.pilotStartDate)
    } else {
      // Pipeline: all active (non-won, non-lost) deals
      results = await db.select().from(deals)
        .where(and(
          eq(deals.userId, userId),
          eq(deals.isWon, false),
        ))
        .orderBy(deals.stageEnteredAt)
    }

    // Compute effective stage for each deal
    const dealsWithEffectiveStage = results.map(deal => ({
      ...deal,
      effectiveStage: (deal.stageOverride ?? deal.stage) as DealStage,
    }))

    return NextResponse.json({ deals: dealsWithEffectiveStage })
  } catch (error) {
    console.error('Error fetching deals:', error)
    return NextResponse.json({ error: 'Failed to fetch deals' }, { status: 500 })
  }
}

// POST /api/deals - Create a new deal
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const body = await request.json()
    const { dealName, contactName, companyName, dealValue, stage, notes, partnershipTypes, superFunnelStarted } = body

    if (!dealName) {
      return NextResponse.json({ error: 'dealName is required' }, { status: 400 })
    }

    const validStages: DealStage[] = ['discovery_call_completed', 'demonstration_complete', 'solution_scoping_completed', 'proposal_sent', 'negotiation_objections', 'quote_sent', 'closed_won', 'closed_lost']
    const dealStage = validStages.includes(stage) ? stage : 'discovery_call_completed'

    const newDeal = {
      id: generateId(),
      userId,
      dealName,
      contactName: contactName || null,
      companyName: companyName || null,
      dealValue: dealValue ? parseFloat(dealValue) : null,
      stage: dealStage as DealStage,
      stageEnteredAt: new Date(),
      isWon: dealStage === 'closed_won',
      closeDate: dealStage === 'closed_won' ? new Date() : null,
      superFunnelStarted: superFunnelStarted === true,
      partnershipTypes: partnershipTypes ? JSON.stringify(partnershipTypes) : null,
      notes: notes || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    await db.insert(deals).values(newDeal)

    return NextResponse.json({ deal: { ...newDeal, effectiveStage: newDeal.stage } }, { status: 201 })
  } catch (error) {
    console.error('Error creating deal:', error)
    return NextResponse.json({ error: 'Failed to create deal' }, { status: 500 })
  }
}

// PATCH /api/deals - Update a deal (stage change, etc.)
export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const body = await request.json()
    const { id, stage, notes, dealValue, isWon, startSuperFunnel, partnershipTypes } = body

    if (!id) {
      return NextResponse.json({ error: 'id is required' }, { status: 400 })
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() }

    if (stage) {
      updates.stageOverride = stage
      updates.stageEnteredAt = new Date()

      if (stage === 'closed_won') {
        updates.isWon = true
        updates.closeDate = new Date()
      } else if (stage === 'closed_lost') {
        updates.isWon = false
      }
    }

    if (notes !== undefined) updates.notes = notes
    if (dealValue !== undefined) updates.dealValue = dealValue ? parseFloat(dealValue) : null
    if (isWon !== undefined) updates.isWon = isWon
    if (startSuperFunnel) updates.superFunnelStarted = true
    if (partnershipTypes !== undefined) updates.partnershipTypes = partnershipTypes ? JSON.stringify(partnershipTypes) : null

    await db.update(deals)
      .set(updates)
      .where(and(eq(deals.id, id), eq(deals.userId, userId)))

    // Return updated deal
    const [updated] = await db.select().from(deals)
      .where(and(eq(deals.id, id), eq(deals.userId, userId)))

    if (!updated) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
    }

    return NextResponse.json({
      deal: { ...updated, effectiveStage: (updated.stageOverride ?? updated.stage) as DealStage }
    })
  } catch (error) {
    console.error('Error updating deal:', error)
    return NextResponse.json({ error: 'Failed to update deal' }, { status: 500 })
  }
}
