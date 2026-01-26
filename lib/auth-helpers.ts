import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'
import { authOptions } from '@/lib/auth'

type AuthSuccess = { userId: string }
type AuthError = { error: NextResponse }
type AuthResult = AuthSuccess | AuthError

/**
 * Require authentication for an API route.
 * Returns the userId if authenticated, or an error response if not.
 *
 * Usage:
 * ```ts
 * const auth = await requireAuth()
 * if ('error' in auth) return auth.error
 * const { userId } = auth
 * ```
 */
export async function requireAuth(): Promise<AuthResult> {
  const session = await getServerSession(authOptions)
  const userId = session?.user?.id

  if (!userId) {
    return {
      error: NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }
  }

  return { userId }
}

/**
 * Get the current user ID if authenticated, or null if not.
 * Use this when authentication is optional.
 */
export async function getAuthUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions)
  return session?.user?.id || null
}
