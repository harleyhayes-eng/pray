import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { accounts } from '@/lib/db/schema'
import { eq, like, or, and } from 'drizzle-orm'
import { sql } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'

// GET /api/accounts/search?q=query - Search accounts by name or company
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const searchParams = request.nextUrl.searchParams
    const query = searchParams.get('q')

    if (!query || query.length < 2) {
      return NextResponse.json({ accounts: [] })
    }

    const searchPattern = `%${query.toLowerCase()}%`

    // Use case-insensitive search with LOWER()
    const results = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        company: accounts.company,
        email: accounts.email,
        category: accounts.category,
        dealValue: accounts.dealValue,
      })
      .from(accounts)
      .where(and(
        eq(accounts.userId, userId),
        eq(accounts.isIgnored, false),
        or(
          sql`LOWER(${accounts.name}) LIKE ${searchPattern}`,
          sql`LOWER(${accounts.company}) LIKE ${searchPattern}`,
          sql`LOWER(${accounts.email}) LIKE ${searchPattern}`
        )
      ))
      .limit(20)

    return NextResponse.json({ accounts: results })
  } catch (error) {
    console.error('Error searching accounts:', error)
    return NextResponse.json({ error: 'Failed to search accounts' }, { status: 500 })
  }
}
