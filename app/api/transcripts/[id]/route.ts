import { NextRequest, NextResponse } from 'next/server'
import { db, transcripts } from '@/lib/db'
import { eq, and } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'
import { analyzeTranscript } from '@/lib/ai/transcript-analysis'

// GET /api/transcripts/[id] - Get a single transcript
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const { id } = await params

    const [transcript] = await db.select()
      .from(transcripts)
      .where(and(
        eq(transcripts.id, id),
        eq(transcripts.userId, userId)
      ))

    if (!transcript) {
      return NextResponse.json(
        { error: 'Transcript not found' },
        { status: 404 }
      )
    }

    // Parse JSON fields
    const response = {
      ...transcript,
      keyPoints: transcript.keyPoints ? JSON.parse(transcript.keyPoints) : [],
      actionItems: transcript.actionItems ? JSON.parse(transcript.actionItems) : [],
      suggestedNextSteps: transcript.suggestedNextSteps ? JSON.parse(transcript.suggestedNextSteps) : [],
      participants: transcript.participants ? JSON.parse(transcript.participants) : [],
    }

    return NextResponse.json({ transcript: response })
  } catch (error) {
    console.error('Error fetching transcript:', error)
    return NextResponse.json(
      { error: 'Failed to fetch transcript' },
      { status: 500 }
    )
  }
}

// PATCH /api/transcripts/[id] - Update or re-analyze a transcript
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const { id } = await params
    const body = await request.json()
    const { reanalyze, title, transcript: newTranscript } = body

    // Get existing transcript
    const [existing] = await db.select()
      .from(transcripts)
      .where(and(
        eq(transcripts.id, id),
        eq(transcripts.userId, userId)
      ))

    if (!existing) {
      return NextResponse.json(
        { error: 'Transcript not found' },
        { status: 404 }
      )
    }

    const updates: Record<string, unknown> = {
      updatedAt: new Date(),
    }

    if (title) updates.title = title
    if (newTranscript) updates.transcript = newTranscript

    // Re-analyze if requested
    if (reanalyze) {
      const textToAnalyze = newTranscript || existing.transcript
      const analysis = await analyzeTranscript(textToAnalyze)

      updates.summary = analysis.summary
      updates.sentiment = analysis.sentiment
      updates.keyPoints = JSON.stringify(analysis.keyPoints)
      updates.actionItems = JSON.stringify(analysis.actionItems)
      updates.suggestedNextSteps = JSON.stringify(analysis.suggestedNextSteps)
      updates.isAnalyzed = true
    }

    await db.update(transcripts)
      .set(updates)
      .where(eq(transcripts.id, id))

    // Fetch updated transcript
    const [updated] = await db.select()
      .from(transcripts)
      .where(eq(transcripts.id, id))

    const response = {
      ...updated,
      keyPoints: updated.keyPoints ? JSON.parse(updated.keyPoints) : [],
      actionItems: updated.actionItems ? JSON.parse(updated.actionItems) : [],
      suggestedNextSteps: updated.suggestedNextSteps ? JSON.parse(updated.suggestedNextSteps) : [],
      participants: updated.participants ? JSON.parse(updated.participants) : [],
    }

    return NextResponse.json({ transcript: response })
  } catch (error) {
    console.error('Error updating transcript:', error)
    return NextResponse.json(
      { error: 'Failed to update transcript' },
      { status: 500 }
    )
  }
}

// DELETE /api/transcripts/[id] - Delete a transcript
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const { id } = await params

    // Verify ownership
    const [existing] = await db.select()
      .from(transcripts)
      .where(and(
        eq(transcripts.id, id),
        eq(transcripts.userId, userId)
      ))

    if (!existing) {
      return NextResponse.json(
        { error: 'Transcript not found' },
        { status: 404 }
      )
    }

    await db.delete(transcripts)
      .where(eq(transcripts.id, id))

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting transcript:', error)
    return NextResponse.json(
      { error: 'Failed to delete transcript' },
      { status: 500 }
    )
  }
}
