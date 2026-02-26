import { Resend } from 'resend'

let _resend: Resend | null = null
function getResend() {
  if (!_resend) {
    if (!process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set')
    _resend = new Resend(process.env.RESEND_API_KEY)
  }
  return _resend
}

const FROM_EMAIL = process.env.MILESTONE_FROM_EMAIL || 'onboarding@resend.dev'
const TO_EMAIL = 'harley.hayes@pray.com'

export async function sendMilestoneReminder({
  dealName,
  leaderName,
  milestoneDays,
  pilotStartDate,
}: {
  dealName: string
  leaderName: string | null
  milestoneDays: number
  pilotStartDate: Date
}) {
  const milestoneDate = new Date(pilotStartDate)
  milestoneDate.setDate(milestoneDate.getDate() + milestoneDays)

  const leader = leaderName || dealName
  const formattedDate = milestoneDate.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  const subject = `${milestoneDays}-Day Super Funnel Review – ${leader}`

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #f97316;">${milestoneDays}-Day Super Funnel Milestone</h2>
      <p>Hey Harley,</p>
      <p>It's been <strong>${milestoneDays} days</strong> since the Super Funnel campaign launched for <strong>${leader}</strong> (${dealName}).</p>
      <p>Time to schedule a review call to check in on performance and next steps.</p>
      <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 16px; margin: 24px 0;">
        <p style="margin: 0 0 8px 0; font-weight: 600; color: #9a3412;">Action Required</p>
        <p style="margin: 0; color: #c2410c;">Get a ${milestoneDays}-day review for <strong>${leader}</strong> on the calendar.</p>
      </div>
      <p style="color: #6b7280; font-size: 14px;">Pilot launched: ${new Date(pilotStartDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}<br/>
      Milestone date: ${formattedDate}</p>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;" />
      <p style="color: #9ca3af; font-size: 12px;">Sent by Follow Up Fairy – Super Funnel Triage</p>
    </div>
  `

  try {
    const { data, error } = await getResend().emails.send({
      from: FROM_EMAIL,
      to: TO_EMAIL,
      subject,
      html,
    })

    if (error) {
      console.error(`Failed to send ${milestoneDays}-day milestone email for ${dealName}:`, error)
      return false
    }

    console.log(`Sent ${milestoneDays}-day milestone email for ${dealName} (id: ${data?.id})`)
    return true
  } catch (error) {
    console.error(`Error sending milestone email:`, error)
    return false
  }
}
