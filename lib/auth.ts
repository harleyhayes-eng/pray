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
      allowDangerousEmailAccountLinking: true,
      authorization: {
        params: {
          scope: [
            'openid',
            'email',
            'profile',
            'https://www.googleapis.com/auth/gmail.readonly',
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
    async signIn({ user, account, profile }) {
      // Ensure user exists in database (needed for data persistence)
      if (user?.email && account?.provider === 'google') {
        try {
          // Check if user exists
          const [existingUser] = await db.select().from(users).where(eq(users.email, user.email))

          if (!existingUser) {
            // Create new user
            const newUserId = generateId()
            await db.insert(users).values({
              id: newUserId,
              email: user.email,
              name: user.name || user.email.split('@')[0],
              image: user.image || null,
              emailVerified: null,
            })
            console.log('Created new user:', newUserId, user.email)
            user.id = newUserId
          } else {
            user.id = existingUser.id
          }

          // Check if auth account link exists
          const [existingAccount] = await db.select()
            .from(authAccountsTable)
            .where(and(
              eq(authAccountsTable.provider, account.provider),
              eq(authAccountsTable.providerAccountId, account.providerAccountId)
            ))

          if (!existingAccount) {
            // Link the OAuth account
            await db.insert(authAccountsTable).values({
              id: generateId(),
              userId: user.id,
              type: account.type || 'oauth',
              provider: account.provider,
              providerAccountId: account.providerAccountId,
              refreshToken: account.refresh_token || null,
              accessToken: account.access_token || null,
              expiresAt: account.expires_at || null,
              tokenType: account.token_type || null,
              scope: account.scope || null,
              idToken: account.id_token || null,
              sessionState: account.session_state || null,
            })
            console.log('Linked OAuth account for user:', user.id)
          } else {
            // Update existing account with new tokens
            await db.update(authAccountsTable)
              .set({
                accessToken: account.access_token || null,
                refreshToken: account.refresh_token || null,
                expiresAt: account.expires_at || null,
              })
              .where(eq(authAccountsTable.id, existingAccount.id))
            console.log('Updated OAuth tokens for user:', user.id)
          }
        } catch (error) {
          console.error('Error in signIn callback:', error)
        }
      }
      console.log('signIn callback:', account?.provider, 'user:', user?.email, 'id:', user?.id)
      return true
    },
    async jwt({ token, user, account }) {
      // On initial sign-in, look up the correct user ID from database
      if (user?.email) {
        const [dbUser] = await db.select().from(users).where(eq(users.email, user.email))
        if (dbUser) {
          token.userId = dbUser.id
          console.log('JWT callback: using database userId:', dbUser.id)
        } else {
          token.userId = user.id
          console.log('JWT callback: using provided userId:', user.id)
        }
      }
      if (account) {
        token.accessToken = account.access_token
        token.refreshToken = account.refresh_token
        token.provider = account.provider
      }
      return token
    },
    async session({ session, token }) {
      // Expose user.id and tokens in the session
      return {
        ...session,
        user: {
          ...session.user,
          id: token.userId as string,
        },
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
