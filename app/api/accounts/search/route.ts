import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { accounts } from '@/lib/db/schema'
import { eq, like, or, and } from 'drizzle-orm'
import { sql } from 'drizzle-orm'

const DEMO_USER_ID = 'demo-user'

// GET /api/accounts/search?q=query - Search accounts by name or company
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const query = searchParams.get('q')

    if (!query || query.length < 2) {
      return NextResponse.json({ accounts: [] })
    }

    const searchPattern = `%${query}%`

    const results = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        company: accounts.company,
        email: accounts.email,
      })
      .from(accounts)
      .where(and(
        eq(accounts.userId, DEMO_USER_ID),
        eq(accounts.isIgnored, false),
        or(
          like(accounts.name, searchPattern),
          like(accounts.company, searchPattern)
        )
      ))
      .limit(10)

    return NextResponse.json({ accounts: results })
  } catch (error) {
    console.error('Error searching accounts:', error)
    return NextResponse.json({ error: 'Failed to search accounts' }, { status: 500 })
  }
}
