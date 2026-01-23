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

// Casual, direct message templates - Harley's voice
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

  // First touch - introduction with clear value prop
  if (touchesCount === 0) {
    return {
      subject: `${company} + PRAY.COM?`,
      copy: `Hey ${firstName}!

I've loved seeing how boldly ${company} has been sharing the Gospel - your heart for reaching people is super clear.

It got me wondering... would it be worth connecting to explore how your message could reach even more people through the PRAY.COM platform? We've got 20M+ downloads and work with partners like Tony Evans and Family Life Radio to get their teaching in front of families every day.

Would this be worth a quick conversation with your team?

Blessings!

Harley @ PRAY.COM`
    }
  }

  // Deal in progress - keep momentum going
  if (hasDeal) {
    return {
      subject: `Quick follow up - ${company}`,
      copy: `Hey ${firstName}!

Just wanted to check in and see how things are going on your end! Been thinking about ${company} and excited about what we talked about.

Is there anything I can help answer or anyone else on your team I should loop in?

Let me know what would be most helpful!

Harley @ PRAY.COM`
    }
  }

  // Re-engagement after silence (14-30 days)
  if (daysSinceContact >= 14 && daysSinceContact < 30) {
    return {
      subject: `Still thinking about ${company}`,
      copy: `Hey ${firstName}!

Hope you're doing well! Wanted to circle back - I know things get busy in ministry.

Still excited about the possibility of getting ${company}'s message in front of our 20M+ PRAY.COM audience. We've been seeing some awesome results with our partners lately and thought of y'all.

Is this still on your radar? Happy to jump on a quick call whenever works!

Blessings!

Harley @ PRAY.COM`
    }
  }

  // Re-engagement after long silence (30+ days)
  if (daysSinceContact >= 30) {
    return {
      subject: `Hey from PRAY.COM!`,
      copy: `Hey ${firstName}!

It's been a minute! Hope ${company} is thriving - I've been cheering y'all on from here.

Wanted to pop back in and see if there's any interest in exploring a partnership with PRAY.COM. We've got 20M+ people looking for great teaching and content, and I think ${company} would be a perfect fit.

No pressure at all - just wanted to reconnect and see if this is something worth chatting about!

Blessings!

Harley @ PRAY.COM`
    }
  }

  // Follow-up on previous conversation
  if (lastSubject) {
    return {
      subject: `Following up!`,
      copy: `Hey ${firstName}!

Wanted to bump this back up - any thoughts on what we chatted about?

Happy to answer any questions or hop on a quick call if that's easier. Just let me know what works!

Harley @ PRAY.COM`
    }
  }

  // Default nurturing touch
  return {
    subject: `Checking in - ${company}`,
    copy: `Hey ${firstName}!

Hope you're having a great week! Just wanted to check in and see how things are going at ${company}.

Still here if you ever want to chat about getting your message in front of our PRAY.COM audience - we've got 20M+ and always looking for great ministry partners.

Let me know if there's ever anything I can do to help!

Blessings!

Harley @ PRAY.COM`
  }
}

function generateLinkedInCopy(
  contactName: string,
  company: string,
  touchesCount: number
): string {
  const firstName = contactName.split(' ')[0]

  if (touchesCount === 0) {
    return `Hey ${firstName}! Love what ${company} is doing. Would love to connect and chat about how PRAY.COM could help get your message to our 20M+ audience. No pressure - just thought it might be worth a conversation!`
  }

  return `Hey ${firstName}! Hope you're doing well! Just wanted to reconnect - still excited about what ${company} is building. Let me know if you ever want to chat about PRAY.COM!`
}

function generateInstagramCopy(
  contactName: string,
  company: string,
  touchesCount: number
): string {
  const firstName = contactName.split(' ')[0]

  if (touchesCount === 0) {
    return `Hey ${firstName}! 👋 Love what y'all are doing at ${company}! Would love to chat sometime about getting your content on PRAY.COM - we've got 20M+ people who'd love it. Blessings!`
  }

  return `Hey ${firstName}! 🙏 Hope you're doing awesome! Just thinking about ${company} and wanted to say hi. Let me know if you ever want to chat!`
}

function generateTextCopy(
  contactName: string,
  company: string,
  daysSinceContact: number
): string {
  const firstName = contactName.split(' ')[0]

  if (daysSinceContact >= 30) {
    return `Hey ${firstName}! It's Harley from PRAY.COM. Been a minute - hope ${company} is thriving! Would love to catch up sometime if you're open to it 🙏`
  }

  return `Hey ${firstName}! Harley here. Just checking in - any updates on your end? Happy to chat whenever!`
}

function generateCallScript(
  contactName: string,
  company: string,
  daysSinceContact: number,
  touchesCount: number,
  hasDeal: boolean
): string {
  const firstName = contactName.split(' ')[0]

  let script = `**Opening:**
"Hey ${firstName}! It's Harley from PRAY.COM - do you have a quick sec?"

`

  if (touchesCount === 0) {
    script += `**Why I'm calling:**
"I've been following what ${company} is doing and I'm a big fan. Wanted to reach out and see if you'd be open to exploring a partnership with PRAY.COM - we've got 20M+ people looking for great content and I think y'all would be a perfect fit."

**If they're interested:**
"Awesome! What does your content look like right now? Are you doing video, audio, written... all of the above?"

**Value prop:**
"We work with folks like Tony Evans, Family Life Radio, and a bunch of other ministries to get their teaching in front of families every day. Would love to see if there's a fit here."

`
  } else if (hasDeal) {
    script += `**Why I'm calling:**
"Just wanted to check in on where things are at with our conversation. Been thinking about ${company} and excited about the possibilities!"

**Discovery:**
"Any questions come up on your end? Anything I can help clarify?"

**Next steps:**
"What would be most helpful for you at this point?"

`
  } else {
    script += `**Why I'm calling:**
"Wanted to follow up on our conversation and see how things are going at ${company}!"

**Check in:**
"Is a PRAY.COM partnership still on your radar? Happy to answer any questions or chat through what it could look like."

`
  }

  script += `**Close:**
"Thanks so much for your time, ${firstName}! I'll shoot you a quick email with anything we discussed. Talk soon!"

**After the call:**
- Send brief follow-up email
- Log in HubSpot
- Set next follow-up reminder`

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
        reasoning: 'First touch - email lets you introduce yourself and PRAY.COM without being pushy.'
      }
    }
    if (hasDeal && hasPhone) {
      return {
        actionType: 'call',
        reasoning: 'Active deal + urgent - a quick call keeps momentum going and shows you care.'
      }
    }
    if (hasEmail) {
      return {
        actionType: 'email',
        reasoning: 'Needs response - email is the best way to follow up and keep things moving.'
      }
    }
  }

  // Fresh category - nurturing relationship
  if (category === 'fresh') {
    if (touchesCount % 3 === 0 && hasPhone) {
      return {
        actionType: 'call',
        reasoning: 'Time for a personal touch - a call can really strengthen the relationship after a few emails.'
      }
    }
    if (touchesCount % 4 === 1) {
      return {
        actionType: 'linkedin',
        reasoning: 'Mix it up with a social touch - keeps you visible without flooding their inbox.'
      }
    }
    if (hasEmail) {
      return {
        actionType: 'email',
        reasoning: 'Time for a fresh follow-up - keep the conversation warm!'
      }
    }
  }

  // Forgotten category - re-engagement
  if (category === 'forgotten') {
    if (daysSinceContact >= 60) {
      return {
        actionType: 'instagram',
        reasoning: 'Been a while - a casual IG message can re-open the door without pressure.'
      }
    }
    if (daysSinceContact >= 45 && hasPhone) {
      return {
        actionType: 'text',
        reasoning: 'Extended silence - a quick text is personal and low-key.'
      }
    }
    if (hasEmail) {
      return {
        actionType: 'email',
        reasoning: 'Time to reconnect - a friendly email can restart the conversation.'
      }
    }
  }

  // Default to email
  return {
    actionType: 'email',
    reasoning: 'Email is always a solid choice for ministry outreach.'
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: contactId } = await params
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
