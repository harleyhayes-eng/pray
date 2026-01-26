import { type NextAuthOptions } from 'next-auth'
import GoogleProvider from 'next-auth/providers/google'
import { db, users, authAccounts as authAccountsTable, sessions, verificationTokens, generateId } from '@/lib/db'
import { eq, and } from 'drizzle-orm'

// Custom SQLite adapter
const sqliteAdapter = {
  async createUser(user: any) {
    const id = generateId()
    await db.insert(users).values({
      id,
      email: user.email,
      name: user.name,
      image: user.image,
      emailVerified: user.emailVerified ? new Date(user.emailVerified) : null,
    })
    return { ...user, id }
  },

  async getUser(id: string) {
    const [user] = await db.select().from(users).where(eq(users.id, id))
    return user || null
  },

  async getUserByEmail(email: string) {
    const [user] = await db.select().from(users).where(eq(users.email, email))
    return user || null
  },

  async getUserByAccount({ providerAccountId, provider }: { providerAccountId: string; provider: string }) {
    const [account] = await db.select()
      .from(authAccountsTable)
      .where(and(
        eq(authAccountsTable.providerAccountId, providerAccountId),
        eq(authAccountsTable.provider, provider)
      ))

    if (!account) return null

    const [user] = await db.select().from(users).where(eq(users.id, account.userId))
    return user || null
  },

  async updateUser(user: any) {
    await db.update(users)
      .set({
        name: user.name,
        email: user.email,
        image: user.image,
        emailVerified: user.emailVerified ? new Date(user.emailVerified) : null,
      })
      .where(eq(users.id, user.id))
    return user
  },

  async linkAccount(account: any) {
    await db.insert(authAccountsTable).values({
      id: generateId(),
      userId: account.userId,
      type: account.type,
      provider: account.provider,
      providerAccountId: account.providerAccountId,
      refreshToken: account.refresh_token,
      accessToken: account.access_token,
      expiresAt: account.expires_at,
      tokenType: account.token_type,
      scope: account.scope,
      idToken: account.id_token,
      sessionState: account.session_state,
    })
  },

  async createSession(session: any) {
    await db.insert(sessions).values({
      id: generateId(),
      sessionToken: session.sessionToken,
      userId: session.userId,
      expires: new Date(session.expires),
    })
    return session
  },

  async getSessionAndUser(sessionToken: string) {
    const [session] = await db.select()
      .from(sessions)
      .where(eq(sessions.sessionToken, sessionToken))

    if (!session) return null

    const [user] = await db.select().from(users).where(eq(users.id, session.userId))
    if (!user) return null

    return {
      session: {
        ...session,
        expires: session.expires,
      },
      user,
    }
  },

  async updateSession(session: any) {
    await db.update(sessions)
      .set({ expires: new Date(session.expires) })
      .where(eq(sessions.sessionToken, session.sessionToken))
    return session
  },

  async deleteSession(sessionToken: string) {
    await db.delete(sessions).where(eq(sessions.sessionToken, sessionToken))
  },

  async createVerificationToken(token: any) {
    await db.insert(verificationTokens).values({
      identifier: token.identifier,
      token: token.token,
      expires: new Date(token.expires),
    })
    return token
  },

  async useVerificationToken({ identifier, token }: { identifier: string; token: string }) {
    const [verificationToken] = await db.select()
      .from(verificationTokens)
      .where(and(
        eq(verificationTokens.identifier, identifier),
        eq(verificationTokens.token, token)
      ))

    if (verificationToken) {
      await db.delete(verificationTokens)
        .where(and(
          eq(verificationTokens.identifier, identifier),
          eq(verificationTokens.token, token)
        ))
    }

    return verificationToken || null
  },
}

export const authOptions: NextAuthOptions = {
  adapter: sqliteAdapter as any,
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: [
            'openid',
            'email',
            'profile',
            'https://www.googleapis.com/auth/gmail.readonly',
            'https://www.googleapis.com/auth/gmail.metadata',
          ].join(' '),
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    }),
    // HubSpot OAuth can be added as a custom provider
    {
      id: 'hubspot',
      name: 'HubSpot',
      type: 'oauth',
      authorization: {
        url: 'https://app.hubspot.com/oauth/authorize',
        params: {
          scope: 'crm.objects.contacts.read crm.objects.deals.read crm.objects.companies.read sales-email-read',
        },
      },
      token: 'https://api.hubapi.com/oauth/v1/token',
      userinfo: {
        url: 'https://api.hubapi.com/oauth/v1/access-tokens',
        async request({ tokens }: { tokens: any }) {
          const response = await fetch(
            `https://api.hubapi.com/oauth/v1/access-tokens/${tokens.access_token}`
          )
          return response.json()
        },
      },
      clientId: process.env.HUBSPOT_CLIENT_ID,
      clientSecret: process.env.HUBSPOT_CLIENT_SECRET,
      profile(profile) {
        return {
          id: profile.user_id?.toString() || profile.hub_id?.toString(),
          email: profile.user || '',
          name: profile.user || '',
        }
      },
    },
  ],
  callbacks: {
    async signIn({ account }) {
      console.log('signIn callback called with account:', account?.provider, 'has access_token:', !!account?.access_token)

      // Store tokens for demo-user when signing in with Google
      if (account?.provider === 'google') {
        const DEMO_USER_ID = 'demo-user'

        try {
          // Check if Google account already exists for demo-user
          const [existing] = await db.select()
            .from(authAccountsTable)
            .where(and(
              eq(authAccountsTable.userId, DEMO_USER_ID),
              eq(authAccountsTable.provider, 'google')
            ))

          console.log('Existing Google account:', existing?.id)

          if (existing) {
            // Update existing tokens
            await db.update(authAccountsTable)
              .set({
                accessToken: account.access_token,
                refreshToken: account.refresh_token || existing.refreshToken,
                expiresAt: account.expires_at,
                idToken: account.id_token,
                scope: account.scope,
              })
              .where(eq(authAccountsTable.id, existing.id))
            console.log('Updated existing Google account tokens')
          } else {
            // Create new auth account for demo-user
            await db.insert(authAccountsTable).values({
              id: generateId(),
              userId: DEMO_USER_ID,
              type: account.type || 'oauth',
              provider: 'google',
              providerAccountId: account.providerAccountId || 'unknown',
              refreshToken: account.refresh_token,
              accessToken: account.access_token,
              expiresAt: account.expires_at,
              tokenType: account.token_type,
              scope: account.scope,
              idToken: account.id_token,
            })
            console.log('Created new Google account for demo-user')
          }
        } catch (error) {
          console.error('Error storing Google tokens:', error)
        }
      }
      return true
    },
    async jwt({ token, account }) {
      // Persist the OAuth access_token to the token
      if (account) {
        token.accessToken = account.access_token
        token.refreshToken = account.refresh_token
        token.provider = account.provider
      }
      return token
    },
    async session({ session, token }) {
      // Send properties to the client
      return {
        ...session,
        accessToken: token.accessToken,
        provider: token.provider,
      }
    },
  },
  pages: {
    signIn: '/auth/signin',
  },
  session: {
    strategy: 'jwt',
  },
  secret: process.env.NEXTAUTH_SECRET,
}
