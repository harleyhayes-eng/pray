import { NextRequest, NextResponse } from 'next/server'
import { db, contentSuggestions, accounts, generateId } from '@/lib/db'
import { eq, desc } from 'drizzle-orm'
import { fetchContentSuggestions } from '@/lib/ai/content-suggestions'

// GET /api/content - Get content suggestions for an account
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const accountId = searchParams.get('accountId')

    if (!accountId) {
      return NextResponse.json(
        { error: 'Account ID is required' },
        { status: 400 }
      )
    }

    // Get existing suggestions
    const suggestions = await db.select()
      .from(contentSuggestions)
      .where(eq(contentSuggestions.accountId, accountId))
      .orderBy(desc(contentSuggestions.relevanceScore))
      .limit(5)

    return NextResponse.json({ suggestions })
  } catch (error) {
    console.error('Error fetching content suggestions:', error)
    return NextResponse.json(
      { error: 'Failed to fetch content suggestions' },
      { status: 500 }
    )
  }
}

// POST /api/content - Generate new content suggestions for an account
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { accountId } = body

    if (!accountId) {
      return NextResponse.json(
        { error: 'Account ID is required' },
        { status: 400 }
      )
    }

    // Get account details for context
    const [account] = await db.select()
      .from(accounts)
      .where(eq(accounts.id, accountId))

    if (!account) {
      return NextResponse.json(
        { error: 'Account not found' },
        { status: 404 }
      )
    }

    // Parse industry tags
    const industryTags = account.industryTags
      ? JSON.parse(account.industryTags)
      : []

    // Fetch new content suggestions
    const newSuggestions = await fetchContentSuggestions({
      accountName: account.name,
      company: account.company || '',
      accountType: account.accountType || '',
      industryTags,
    })

    // Save to database
    for (const suggestion of newSuggestions) {
      await db.insert(contentSuggestions).values({
        id: generateId(),
        accountId,
        type: suggestion.type,
        url: suggestion.url,
        title: suggestion.title,
        description: suggestion.description,
        thumbnailUrl: suggestion.thumbnailUrl,
        relevanceScore: suggestion.relevanceScore,
        matchedTags: JSON.stringify(suggestion.matchedTags),
        sourceName: suggestion.sourceName,
        publishedAt: suggestion.publishedAt ? new Date(suggestion.publishedAt) : null,
      })
    }

    return NextResponse.json({
      suggestions: newSuggestions,
      count: newSuggestions.length
    })
  } catch (error) {
    console.error('Error generating content suggestions:', error)
    return NextResponse.json(
      { error: 'Failed to generate content suggestions' },
      { status: 500 }
    )
  }
}

// PATCH /api/content - Mark suggestion as used
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json()
    const { id } = body

    if (!id) {
      return NextResponse.json(
        { error: 'Suggestion ID is required' },
        { status: 400 }
      )
    }

    await db.update(contentSuggestions)
      .set({
        isUsed: true,
        usedAt: new Date(),
      })
      .where(eq(contentSuggestions.id, id))

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error updating content suggestion:', error)
    return NextResponse.json(
      { error: 'Failed to update content suggestion' },
      { status: 500 }
    )
  }
}
