import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { deals, dealChecklistItems } from '@/lib/db/schema'
import { eq, and, isNotNull } from 'drizzle-orm'
import { sendMilestoneReminder } from '@/lib/email'

const MILESTONE_DAYS = [30, 60, 90]

// GET /api/cron/milestone-reminders - Check and send milestone emails
// Can be triggered by Vercel Cron, external cron, or manually
export async function GET(request: NextRequest) {
  // Optional: verify cron secret for production
  const authHeader = request.headers.get('authorization')
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Find all deals with pilotStartDate set (SF campaign launched)
    const activePilots = await db.select().from(deals)
      .where(isNotNull(deals.pilotStartDate))

    let emailsSent = 0
    const results: string[] = []

    for (const deal of activePilots) {
      if (!deal.pilotStartDate) continue

      const pilotStart = new Date(deal.pilotStartDate)
      const now = new Date()
      const daysSinceStart = Math.floor((now.getTime() - pilotStart.getTime()) / (1000 * 60 * 60 * 24))

      // Parse already-sent milestones
      let sentMilestones: number[] = []
      try {
        sentMilestones = JSON.parse(deal.milestonesSent || '[]')
      } catch { sentMilestones = [] }

      // Get leader name from checklist notes
      let leaderName: string | null = null
      try {
        const checklistItems = await db.select().from(dealChecklistItems)
          .where(and(
            eq(dealChecklistItems.dealId, deal.id),
            eq(dealChecklistItems.itemKey, 'leader_name_chosen'),
          ))
        if (checklistItems.length > 0 && checklistItems[0].notes) {
          leaderName = checklistItems[0].notes
        }
      } catch {}

      for (const milestone of MILESTONE_DAYS) {
        // Send if we've reached or passed the milestone day and haven't sent yet
        if (daysSinceStart >= milestone && !sentMilestones.includes(milestone)) {
          const sent = await sendMilestoneReminder({
            dealName: deal.dealName,
            leaderName,
            milestoneDays: milestone,
            pilotStartDate: pilotStart,
          })

          if (sent) {
            sentMilestones.push(milestone)
            emailsSent++
            results.push(`Sent ${milestone}-day email for ${deal.dealName}`)
          } else {
            results.push(`Failed ${milestone}-day email for ${deal.dealName}`)
          }
        }
      }

      // Update the milestones_sent column if changed
      if (sentMilestones.length > (JSON.parse(deal.milestonesSent || '[]')).length) {
        await db.update(deals)
          .set({ milestonesSent: JSON.stringify(sentMilestones), updatedAt: new Date() })
          .where(eq(deals.id, deal.id))
      }
    }

    return NextResponse.json({
      ok: true,
      checked: activePilots.length,
      emailsSent,
      results,
    })
  } catch (error) {
    console.error('Error in milestone reminders cron:', error)
    return NextResponse.json({ error: 'Failed to process milestone reminders' }, { status: 500 })
  }
}
