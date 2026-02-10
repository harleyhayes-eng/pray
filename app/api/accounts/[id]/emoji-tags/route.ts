import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { accounts } from '@/lib/db/schema'
import { eq, and } from 'drizzle-orm'
import { requireAuth } from '@/lib/auth-helpers'

// PATCH /api/accounts/[id]/emoji-tags - Update emoji tags for an account
export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const auth = await requireAuth()
    if ('error' in auth) return auth.error
    const { userId } = auth

    const { emojiTags } = await request.json()

    // Validate emoji tags - only allow specific emojis/tags
    const validEmojis = ['📅', '📺', '🎙️', '🤝', 'instagram']
    const filteredTags = (emojiTags || []).filter((tag: string) => validEmojis.includes(tag))

    // Update the account
    await db.update(accounts)
      .set({
        emojiTags: JSON.stringify(filteredTags),
        updatedAt: new Date(),
      })
      .where(and(
        eq(accounts.id, params.id),
        eq(accounts.userId, userId)
      ))

    return NextResponse.json({ success: true, emojiTags: filteredTags })
  } catch (error) {
    console.error('Error updating emoji tags:', error)
    return NextResponse.json({ error: 'Failed to update emoji tags' }, { status: 500 })
  }
}
