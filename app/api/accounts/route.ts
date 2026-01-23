import { NextRequest, NextResponse } from 'next/server'
import { db, accounts, generateId } from '@/lib/db'
import { eq, and, desc, type SQL } from 'drizzle-orm'

// GET /api/accounts - List all accounts
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const category = searchParams.get('category')
    const includeIgnored = searchParams.get('includeIgnored') === 'true'

    // For now, use a demo user ID
    const userId = 'demo-user'

    // Build conditions array
    const conditions: SQL<unknown>[] = [eq(accounts.userId, userId)]

    if (!includeIgnored) {
      conditions.push(eq(accounts.isIgnored, false))
    }

    if (category) {
      conditions.push(eq(accounts.category, category as any))
    }

    const result = await db.select()
      .from(accounts)
      .where(and(...conditions))
      .orderBy(desc(accounts.updatedAt))

    return NextResponse.json({ accounts: result })
  } catch (error) {
    console.error('Error fetching accounts:', error)
    return NextResponse.json(
      { error: 'Failed to fetch accounts' },
      { status: 500 }
    )
  }
}

// POST /api/accounts - Create a new account
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const userId = 'demo-user'

    const newAccount = {
      id: generateId(),
      userId,
      name: body.name,
      email: body.email,
      company: body.company,
      phone: body.phone,
      hubspotId: body.hubspotId,
      linkedinUrl: body.linkedinUrl,
      category: body.category || 'fresh',
      industryTags: body.industryTags ? JSON.stringify(body.industryTags) : null,
      accountType: body.accountType,
      notes: body.notes,
    }

    await db.insert(accounts).values(newAccount)

    return NextResponse.json({ account: newAccount }, { status: 201 })
  } catch (error) {
    console.error('Error creating account:', error)
    return NextResponse.json(
      { error: 'Failed to create account' },
      { status: 500 }
    )
  }
}

// PATCH /api/accounts - Update an account
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json()
    const { id, ...updates } = body

    if (!id) {
      return NextResponse.json(
        { error: 'Account ID is required' },
        { status: 400 }
      )
    }

    await db.update(accounts)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(accounts.id, id))

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error updating account:', error)
    return NextResponse.json(
      { error: 'Failed to update account' },
      { status: 500 }
    )
  }
}
