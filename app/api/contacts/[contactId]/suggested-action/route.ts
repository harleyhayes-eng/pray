import { NextRequest, NextResponse } from 'next/server'
import { db, accounts, activities } from '@/lib/db'
import { eq, desc, and } from 'drizzle-orm'

interface SuggestedAction {
  actionType: 'email' | 'call' | 'linkedin' | 'instagram' | 'text'
  reasoning: string
  subject?: string
  copy: string
  callToAction: string
}

// Ministry/church-focused message templates
function generateMinistryEmailCopy(
  contactName: string,
  company: string,
  daysSinceContact: number,
  touchesCount: number,
  hasDeal: boolean,
  lastActivityType?: string,
  lastSubject?: string
): { subject: string; copy: string } {
  const firstName = contactName.split(' ')[0]

  // First touch - introduction/connection building
  if (touchesCount === 0) {
    return {
      subject: `Connecting with ${company}`,
      copy: `Hi ${firstName},

I hope this message finds you well. I've been following the incredible work ${company} is doing in the community, and I'm genuinely inspired by your commitment to kingdom impact.

I'd love to learn more about your current initiatives and explore if there might be any way we could support the mission you're building. No pressure at all - I simply believe in what you're doing and wanted to reach out.

Would you be open to a brief conversation sometime? I'm flexible on timing and happy to work around your schedule.

Blessings on all you're doing,`
    }
  }

  // Deal in progress - nurturing the relationship
  if (hasDeal) {
    return {
      subject: `Thinking of you and ${company}`,
      copy: `Hi ${firstName},

I wanted to check in and see how things are progressing on your end. I've been praying for ${company} and the impact you're making.

Is there anything I can do to support you right now? Whether it's providing additional information, connecting you with resources, or simply being a sounding board - I'm here to serve.

Looking forward to continuing our partnership in this kingdom work.

Grace and peace,`
    }
  }

  // Re-engagement after silence (14-30 days)
  if (daysSinceContact >= 14 && daysSinceContact < 30) {
    return {
      subject: `Still cheering for ${company}`,
      copy: `Hi ${firstName},

It's been a few weeks since we connected, and I wanted to reach out to see how you're doing. Ministry seasons can be intense, and I completely understand if things have been busy.

I came across something recently that made me think of ${company} and the work you're doing. I'd love to share it with you if you're interested.

No rush on anything - just wanted you to know I'm still here and still believing in what you're building for the Kingdom.

Blessings,`
    }
  }

  // Re-engagement after long silence (30+ days)
  if (daysSinceContact >= 30) {
    return {
      subject: `Hope you're thriving`,
      copy: `Hi ${firstName},

I hope this note finds you in a good season. It's been a while since we last connected, and I've been thinking about ${company} and wondering how things are going.

I know ministry has its rhythms and demands - no pressure here. I simply wanted to reach out and let you know I'm still interested in supporting the incredible work you're doing.

If there's ever anything I can do to serve you or your team, please don't hesitate to reach out. I'm in your corner.

With gratitude for your faithfulness,`
    }
  }

  // Follow-up on previous conversation
  if (lastSubject) {
    return {
      subject: `Following up: ${lastSubject}`,
      copy: `Hi ${firstName},

I wanted to circle back on our previous conversation. I've been reflecting on what you shared about ${company}'s vision, and I'm even more excited about the possibilities.

Have you had a chance to think through what we discussed? I'm happy to provide any additional information or resources that might be helpful as you discern next steps.

I'm committed to making this as easy as possible for you. Whatever serves the mission best - that's what I want too.

Looking forward to hearing from you,`
    }
  }

  // Default nurturing touch
  return {
    subject: `Checking in from a friend`,
    copy: `Hi ${firstName},

I hope you're having a blessed week. I wanted to take a moment to check in and see how things are going at ${company}.

Is there anything specific I can be praying for or any way I can support you right now? I genuinely care about the kingdom impact you're making and want to be a resource however I can.

No agenda here - just wanted to let you know I'm thinking of you.

Grace and peace,`
  }
}

function generateLinkedInCopy(
  contactName: string,
  company: string,
  touchesCount: number
): string {
  const firstName = contactName.split(' ')[0]

  if (touchesCount === 0) {
    return `Hi ${firstName}! I've been following ${company}'s work and I'm really inspired by what you're doing. Would love to connect and learn more about your mission. Blessings!`
  }

  return `Hey ${firstName}! Thinking of you and ${company} - hope things are going well! Would love to catch up when you have a moment. 🙏`
}

function generateInstagramCopy(
  contactName: string,
  company: string,
  touchesCount: number
): string {
  const firstName = contactName.split(' ')[0]

  if (touchesCount === 0) {
    return `Hey ${firstName}! 👋 Love what ${company} is doing. The kingdom impact is real! Would love to connect sometime. Blessings on all you're building! 🙌`
  }

  return `Hey ${firstName}! 🙏 Just wanted to say hi and see how things are going with ${company}. Cheering you on from here! Let me know if there's anything I can do to support. 💪`
}

function generateTextCopy(
  contactName: string,
  company: string,
  daysSinceContact: number
): string {
  const firstName = contactName.split(' ')[0]

  if (daysSinceContact >= 30) {
    return `Hey ${firstName}! Been thinking about you and ${company}. Hope you're doing well! Would love to catch up soon. 🙏`
  }

  return `Hi ${firstName}! Quick check-in - how are things going? Praying for you and the team. Let me know if there's anything you need!`
}

function generateCallScript(
  contactName: string,
  company: string,
  daysSinceContact: number,
  touchesCount: number,
  hasDeal: boolean
): string {
  const firstName = contactName.split(' ')[0]

  let script = `**Opening:**\n"Hi ${firstName}, this is [Your Name]. Do you have a quick moment?"\n\n`

  if (touchesCount === 0) {
    script += `**Purpose:**\n"I've been following the work ${company} is doing, and I'm genuinely inspired by your commitment to kingdom impact. I wanted to reach out personally because I believe we might be able to support what you're building."\n\n`
    script += `**Discovery:**\n"Can you tell me a bit about what's on your heart for ${company} right now? What are your biggest priorities this season?"\n\n`
  } else if (hasDeal) {
    script += `**Purpose:**\n"I wanted to check in and see how things are progressing. I've been praying for you and the team."\n\n`
    script += `**Discovery:**\n"Where are you at in your thinking? Is there anything I can help clarify or any concerns I can address?"\n\n`
  } else if (daysSinceContact >= 30) {
    script += `**Purpose:**\n"It's been a little while since we talked, and I wanted to reconnect. I'm still excited about what ${company} is doing."\n\n`
    script += `**Discovery:**\n"What's new in your world? Any shifts in priorities or new initiatives I should know about?"\n\n`
  } else {
    script += `**Purpose:**\n"Just wanted to follow up on our previous conversation and see if anything has changed on your end."\n\n`
    script += `**Discovery:**\n"Have you had a chance to think about what we discussed? Any questions I can answer?"\n\n`
  }

  script += `**Listen & Respond:**\n[Take notes, show genuine interest, don't rush to pitch]\n\n`
  script += `**Close:**\n"Thank you for your time, ${firstName}. I'll be praying for ${company}. Is there a specific way I can follow up that would be most helpful for you?"\n\n`
  script += `**After the call:**\n- Send a brief thank-you email summarizing key points\n- Log the call in HubSpot\n- Set a follow-up reminder based on agreed next steps`

  return script
}

function determineBestAction(
  daysSinceContact: number,
  touchesCount: number,
  category: string,
  hasDeal: boolean,
  hasEmail: boolean,
  hasPhone: boolean,
  lastActivityType?: string
): { actionType: SuggestedAction['actionType']; reasoning: string } {
  // Fire category - urgent, prioritize direct contact
  if (category === 'fire') {
    if (touchesCount === 0 && hasEmail) {
      return {
        actionType: 'email',
        reasoning: 'First touch - email allows you to introduce yourself and provide value without being intrusive.'
      }
    }
    if (hasDeal && hasPhone) {
      return {
        actionType: 'call',
        reasoning: 'Active deal + urgent status - a personal call shows commitment and can address concerns immediately.'
      }
    }
    if (hasEmail) {
      return {
        actionType: 'email',
        reasoning: 'Urgent follow-up needed - email provides a paper trail and allows for thoughtful response.'
      }
    }
  }

  // Fresh category - nurturing relationship
  if (category === 'fresh') {
    // Vary the channel based on touches to avoid fatigue
    if (touchesCount % 3 === 0 && hasPhone) {
      return {
        actionType: 'call',
        reasoning: 'Time to add a personal touch - after multiple emails, a call can strengthen the relationship.'
      }
    }
    if (touchesCount % 4 === 1) {
      return {
        actionType: 'linkedin',
        reasoning: 'Social touchpoint - engaging on LinkedIn keeps you visible without being pushy.'
      }
    }
    if (hasEmail) {
      return {
        actionType: 'email',
        reasoning: 'Fresh follow-up - a value-driven email keeps the conversation warm.'
      }
    }
  }

  // Forgotten category - re-engagement
  if (category === 'forgotten') {
    if (daysSinceContact >= 60) {
      return {
        actionType: 'instagram',
        reasoning: 'Long silence - a casual social touch can re-open doors without pressure.'
      }
    }
    if (daysSinceContact >= 45 && hasPhone) {
      return {
        actionType: 'text',
        reasoning: 'Extended silence - a brief text is personal but low-pressure.'
      }
    }
    if (hasEmail) {
      return {
        actionType: 'email',
        reasoning: 'Re-engagement - a thoughtful email can reignite interest after silence.'
      }
    }
  }

  // Default to email
  return {
    actionType: 'email',
    reasoning: 'Email is the most versatile channel for ministry outreach.'
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ contactId: string }> }
) {
  try {
    const { contactId } = await params
    const searchParams = request.nextUrl.searchParams
    const category = searchParams.get('category') || 'fresh'
    const daysSinceContact = parseInt(searchParams.get('daysSinceContact') || '0')
    const touchesCount = parseInt(searchParams.get('touchesCount') || '0')
    const hasDeal = searchParams.get('hasDeal') === 'true'
    const contactName = searchParams.get('contactName') || 'Friend'
    const company = searchParams.get('company') || 'your organization'
    const hasEmail = searchParams.get('hasEmail') === 'true'
    const hasPhone = searchParams.get('hasPhone') === 'true'

    // Get last activity for context
    let lastActivityType: string | undefined
    let lastSubject: string | undefined

    try {
      const [account] = await db.select()
        .from(accounts)
        .where(eq(accounts.hubspotId, contactId))

      if (account) {
        const recentActivities = await db.select()
          .from(activities)
          .where(eq(activities.accountId, account.id))
          .orderBy(desc(activities.activityDate))
          .limit(1)

        if (recentActivities.length > 0) {
          lastActivityType = recentActivities[0].type || undefined
          lastSubject = recentActivities[0].subject || undefined
        }
      }
    } catch {
      // Continue without activity context
    }

    // Determine best action
    const { actionType, reasoning } = determineBestAction(
      daysSinceContact,
      touchesCount,
      category,
      hasDeal,
      hasEmail,
      hasPhone,
      lastActivityType
    )

    // Generate copy based on action type
    let suggestedAction: SuggestedAction

    switch (actionType) {
      case 'email': {
        const { subject, copy } = generateMinistryEmailCopy(
          contactName,
          company,
          daysSinceContact,
          touchesCount,
          hasDeal,
          lastActivityType,
          lastSubject
        )
        suggestedAction = {
          actionType: 'email',
          reasoning,
          subject,
          copy,
          callToAction: `Send email to ${contactName}`
        }
        break
      }

      case 'call': {
        const copy = generateCallScript(
          contactName,
          company,
          daysSinceContact,
          touchesCount,
          hasDeal
        )
        suggestedAction = {
          actionType: 'call',
          reasoning,
          copy,
          callToAction: `Call ${contactName}`
        }
        break
      }

      case 'linkedin': {
        const copy = generateLinkedInCopy(contactName, company, touchesCount)
        suggestedAction = {
          actionType: 'linkedin',
          reasoning,
          copy,
          callToAction: `Message ${contactName} on LinkedIn`
        }
        break
      }

      case 'instagram': {
        const copy = generateInstagramCopy(contactName, company, touchesCount)
        suggestedAction = {
          actionType: 'instagram',
          reasoning,
          copy,
          callToAction: `DM ${contactName} on Instagram`
        }
        break
      }

      case 'text': {
        const copy = generateTextCopy(contactName, company, daysSinceContact)
        suggestedAction = {
          actionType: 'text',
          reasoning,
          copy,
          callToAction: `Text ${contactName}`
        }
        break
      }
    }

    return NextResponse.json({ suggestedAction })
  } catch (error) {
    console.error('Error generating suggested action:', error)
    return NextResponse.json(
      { error: 'Failed to generate suggested action' },
      { status: 500 }
    )
  }
}
