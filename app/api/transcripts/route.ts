import { NextRequest, NextResponse } from 'next/server'
import { db, transcripts, accounts, generateId } from '@/lib/db'
import { eq, and, desc } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'
import { analyzeTranscript } from '@/lib/ai/transcript-analysis'

// GET /api/transcripts - List transcripts (optionally by account)
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const searchParams = request.nextUrl.searchParams
    const accountId = searchParams.get('accountId')

    let result
    if (accountId) {
      result = await db.select()
        .from(transcripts)
        .where(and(
          eq(transcripts.userId, userId),
          eq(transcripts.accountId, accountId)
        ))
        .orderBy(desc(transcripts.meetingDate))
    } else {
      result = await db.select()
        .from(transcripts)
        .where(eq(transcripts.userId, userId))
        .orderBy(desc(transcripts.meetingDate))
    }

    // Parse JSON fields for each transcript
    const parsedTranscripts = result.map(t => ({
      ...t,
      keyPoints: t.keyPoints ? JSON.parse(t.keyPoints) : [],
      actionItems: t.actionItems ? JSON.parse(t.actionItems) : [],
      suggestedNextSteps: t.suggestedNextSteps ? JSON.parse(t.suggestedNextSteps) : [],
      participants: t.participants ? JSON.parse(t.participants) : [],
    }))

    return NextResponse.json({ transcripts: parsedTranscripts })
  } catch (error) {
    console.error('Error fetching transcripts:', error)
    return NextResponse.json(
      { error: 'Failed to fetch transcripts' },
      { status: 500 }
    )
  }
}

// POST /api/transcripts - Create a new transcript and optionally analyze it
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const body = await request.json()
    const { accountId, title, transcript, meetingDate, duration, participants, analyze = true } = body

    if (!accountId || !title || !transcript) {
      return NextResponse.json(
        { error: 'accountId, title, and transcript are required' },
        { status: 400 }
      )
    }

    // Verify the account belongs to this user
    const [account] = await db.select()
      .from(accounts)
      .where(and(
        eq(accounts.id, accountId),
        eq(accounts.userId, userId)
      ))

    if (!account) {
      return NextResponse.json(
        { error: 'Account not found' },
        { status: 404 }
      )
    }

    // Analyze the transcript if requested
    let analysis = null
    if (analyze) {
      analysis = await analyzeTranscript(transcript)
    }

    const newTranscript = {
      id: generateId(),
      accountId,
      userId,
      title,
      transcript,
      meetingDate: meetingDate ? new Date(meetingDate) : new Date(),
      duration: duration || null,
      participants: participants ? JSON.stringify(participants) : null,
      summary: analysis?.summary || null,
      sentiment: analysis?.sentiment || null,
      keyPoints: analysis?.keyPoints ? JSON.stringify(analysis.keyPoints) : null,
      actionItems: analysis?.actionItems ? JSON.stringify(analysis.actionItems) : null,
      suggestedNextSteps: analysis?.suggestedNextSteps ? JSON.stringify(analysis.suggestedNextSteps) : null,
      isAnalyzed: analyze ? true : false,
    }

    await db.insert(transcripts).values(newTranscript)

    // Parse JSON fields for response
    const responseTranscript = {
      ...newTranscript,
      keyPoints: analysis?.keyPoints || [],
      actionItems: analysis?.actionItems || [],
      suggestedNextSteps: analysis?.suggestedNextSteps || [],
      participants: participants || [],
    }

    return NextResponse.json({ transcript: responseTranscript }, { status: 201 })
  } catch (error) {
    console.error('Error creating transcript:', error)
    return NextResponse.json(
      { error: 'Failed to create transcript' },
      { status: 500 }
    )
  }
}
