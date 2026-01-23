import { NextRequest, NextResponse } from 'next/server'
import { db, activities, accounts, generateId } from '@/lib/db'
import { eq } from 'drizzle-orm'
import { analyzeSentiment } from '@/lib/ai/sentiment'

// POST /api/sentiment - Analyze sentiment of a message
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { text, activityId, accountId } = body

    if (!text) {
      return NextResponse.json(
        { error: 'Text is required' },
        { status: 400 }
      )
    }

    // Analyze sentiment using OpenAI
    const result = await analyzeSentiment(text)

    // If activityId is provided, update the activity record
    if (activityId) {
      await db.update(activities)
        .set({
          sentiment: result.sentiment,
          sentimentScore: result.score,
        })
        .where(eq(activities.id, activityId))
    }

    // If accountId is provided, update the account's sentiment score
    if (accountId) {
      await db.update(accounts)
        .set({
          sentimentScore: result.score,
          // Update category based on sentiment if it's a response
          category: result.sentiment === 'positive' ? 'found' :
                   result.sentiment === 'negative' ? 'lost' : 'flip',
          updatedAt: new Date(),
        })
        .where(eq(accounts.id, accountId))
    }

    return NextResponse.json({
      sentiment: result.sentiment,
      score: result.score,
      confidence: result.confidence,
      category: result.suggestedCategory,
      suggestedStrategy: result.suggestedStrategy,
    })
  } catch (error) {
    console.error('Error analyzing sentiment:', error)
    return NextResponse.json(
      { error: 'Failed to analyze sentiment' },
      { status: 500 }
    )
  }
}

// POST /api/sentiment/batch - Analyze multiple messages
export async function PUT(request: NextRequest) {
  try {
    const body = await request.json()
    const { messages } = body // Array of { id, text }

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json(
        { error: 'Messages array is required' },
        { status: 400 }
      )
    }

    const results = []

    for (const message of messages) {
      try {
        const result = await analyzeSentiment(message.text)
        results.push({
          id: message.id,
          ...result,
        })
      } catch (error) {
        results.push({
          id: message.id,
          error: 'Failed to analyze',
        })
      }
    }

    return NextResponse.json({ results })
  } catch (error) {
    console.error('Error in batch sentiment analysis:', error)
    return NextResponse.json(
      { error: 'Failed to analyze messages' },
      { status: 500 }
    )
  }
}
