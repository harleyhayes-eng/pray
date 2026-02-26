import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core'

// Account categories
export type AccountCategory = 'fire' | 'fresh' | 'forgotten' | 'found' | 'lost' | 'flip'

// Deal types
export type DealStage = 'discovery_call_completed' | 'demonstration_complete' | 'solution_scoping_completed' | 'proposal_sent' | 'negotiation_objections' | 'quote_sent' | 'closed_won' | 'closed_lost'
export type PartnershipType = 'radio' | 'tv' | 'superfunnel'
export type ChecklistItemKey = 'leader_name_chosen' | 'onboarding_call_set' | 'leader_form_sent' | 'leader_form_filled' | 'billing_set_up' | 'sf_campaign_launched'
export type AccountStatus = 'prospect' | 'client' | 'churned' | 'disqualified'
export type TaskStatus = 'pending' | 'completed'
export type ActivitySource = 'hubspot' | 'email' | 'sms' | 'avoma' | 'slack' | 'linkedin'
export type ActivityType = 'email' | 'call' | 'meeting' | 'message' | 'note' | 'task'
export type ActivityDirection = 'inbound' | 'outbound'
export type SentimentType = 'positive' | 'negative' | 'neutral'

// User accounts (for auth)
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name'),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'timestamp' }),
  image: text('image'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

export const authAccounts = sqliteTable('auth_accounts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  provider: text('provider').notNull(),
  providerAccountId: text('provider_account_id').notNull(),
  refreshToken: text('refresh_token'),
  accessToken: text('access_token'),
  expiresAt: integer('expires_at'),
  tokenType: text('token_type'),
  scope: text('scope'),
  idToken: text('id_token'),
  sessionState: text('session_state'),
})

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  sessionToken: text('session_token').notNull().unique(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expires: integer('expires', { mode: 'timestamp' }).notNull(),
})

export const verificationTokens = sqliteTable('verification_tokens', {
  identifier: text('identifier').notNull(),
  token: text('token').notNull().unique(),
  expires: integer('expires', { mode: 'timestamp' }).notNull(),
})

// CRM Accounts (contacts/companies)
export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  email: text('email'),
  company: text('company'),
  phone: text('phone'),
  hubspotId: text('hubspot_id'),
  hubspotCompanyId: text('hubspot_company_id'),
  hubspotUrl: text('hubspot_url'),
  linkedinUrl: text('linkedin_url'),

  // Categorization
  category: text('category').$type<AccountCategory>().notNull().default('fresh'),
  accountStatus: text('account_status').$type<AccountStatus>().notNull().default('prospect'),
  isIgnored: integer('is_ignored', { mode: 'boolean' }).notNull().default(false),

  // Timing
  lastTouchDate: integer('last_touch_date', { mode: 'timestamp' }),
  nextFollowUp: integer('next_follow_up', { mode: 'timestamp' }),
  ownershipAssignedAt: integer('ownership_assigned_at', { mode: 'timestamp' }), // When HubSpot ownership was assigned

  // Scoring
  sentimentScore: real('sentiment_score'),
  urgencyScore: real('urgency_score'),
  dealValue: real('deal_value'),

  // Deal info
  dealStage: text('deal_stage'),
  pipelineId: text('pipeline_id'),

  // Tags/classification
  industryTags: text('industry_tags'), // JSON array: ["church", "media ministry", etc.]
  accountType: text('account_type'), // e.g., "mega church", "radio ministry"
  emojiTags: text('emoji_tags'), // JSON array: ["📺", "🎙️"]

  // Metadata
  notes: text('notes'),
  touchesCount: integer('touches_count').default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

// Activities from all sources
export const activities = sqliteTable('activities', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),

  // Source and type
  source: text('source').$type<ActivitySource>().notNull(),
  type: text('type').$type<ActivityType>().notNull(),
  direction: text('direction').$type<ActivityDirection>().notNull(),

  // Content
  subject: text('subject'),
  content: text('content'),
  snippet: text('snippet'), // Short preview

  // External references
  externalId: text('external_id'), // ID from source system
  threadId: text('thread_id'), // For email threads

  // Analysis
  sentiment: text('sentiment').$type<SentimentType>(),
  sentimentScore: real('sentiment_score'),
  hasActionItem: integer('has_action_item', { mode: 'boolean' }).default(false),
  actionItemText: text('action_item_text'),

  // Status
  isUnread: integer('is_unread', { mode: 'boolean' }).default(false),
  needsResponse: integer('needs_response', { mode: 'boolean' }).default(false),

  // Timing
  activityDate: integer('activity_date', { mode: 'timestamp' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

// Transcripts (call/meeting recordings with AI analysis)
export const transcripts = sqliteTable('transcripts', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),

  // Content
  title: text('title').notNull(),
  transcript: text('transcript').notNull(), // Full transcript text

  // AI Analysis
  summary: text('summary'), // AI-generated summary
  sentiment: text('sentiment').$type<SentimentType>(),
  keyPoints: text('key_points'), // JSON array of key discussion points
  actionItems: text('action_items'), // JSON array of action items
  suggestedNextSteps: text('suggested_next_steps'), // JSON array of AI suggestions

  // Metadata
  duration: integer('duration'), // Duration in seconds
  meetingDate: integer('meeting_date', { mode: 'timestamp' }),
  participants: text('participants'), // JSON array of participant names

  // Status
  isAnalyzed: integer('is_analyzed', { mode: 'boolean' }).default(false),

  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

// Follow-up tasks
export const tasks = sqliteTable('tasks', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  activityId: text('activity_id').references(() => activities.id, { onDelete: 'set null' }),

  // Task details
  category: text('category').$type<AccountCategory>().notNull(),
  title: text('title').notNull(),
  description: text('description'),

  // Context
  lastMessagePreview: text('last_message_preview'),
  source: text('source').$type<ActivitySource>(),
  urgencyReason: text('urgency_reason'),

  // For Fresh follow-ups
  suggestedContentUrl: text('suggested_content_url'),
  suggestedContentTitle: text('suggested_content_title'),
  suggestedContentType: text('suggested_content_type'), // article, video, news
  suggestedOutreach: text('suggested_outreach'),

  // Timing
  dueDate: integer('due_date', { mode: 'timestamp' }),
  daysSinceContact: integer('days_since_contact'),

  // Status
  status: text('status').$type<TaskStatus>().notNull().default('pending'),
  completedAt: integer('completed_at', { mode: 'timestamp' }),

  // Metadata
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

// Content suggestions for Fresh follow-ups
export const contentSuggestions = sqliteTable('content_suggestions', {
  id: text('id').primaryKey(),
  accountId: text('account_id').references(() => accounts.id, { onDelete: 'cascade' }),

  // Content details
  type: text('type').notNull(), // article, video, news, social
  url: text('url').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  thumbnailUrl: text('thumbnail_url'),

  // Relevance
  relevanceScore: real('relevance_score'),
  matchedTags: text('matched_tags'), // JSON array of matched industry tags

  // Source
  sourceName: text('source_name'), // e.g., "YouTube", "Christianity Today"
  publishedAt: integer('published_at', { mode: 'timestamp' }),

  // Status
  isUsed: integer('is_used', { mode: 'boolean' }).default(false),
  usedAt: integer('used_at', { mode: 'timestamp' }),

  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

// Category change history
export const categoryHistory = sqliteTable('category_history', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),

  fromCategory: text('from_category').$type<AccountCategory>(),
  toCategory: text('to_category').$type<AccountCategory>().notNull(),
  reason: text('reason'),

  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

// Sync status for integrations
export const syncStatus = sqliteTable('sync_status', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  source: text('source').$type<ActivitySource>().notNull(),

  lastSyncAt: integer('last_sync_at', { mode: 'timestamp' }),
  lastSyncStatus: text('last_sync_status'), // success, error, partial
  lastSyncError: text('last_sync_error'),
  syncCursor: text('sync_cursor'), // For pagination/incremental sync

  isConnected: integer('is_connected', { mode: 'boolean' }).default(false),

  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

// Custom follow-up tasks (manually created)
export const customTasks = sqliteTable('custom_tasks', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),

  // Task details
  priority: text('priority').$type<'fire' | 'fresh' | 'forgotten'>().notNull().default('fresh'),
  description: text('description').notNull(),
  dueDate: integer('due_date', { mode: 'timestamp' }).notNull(),

  // Status
  status: text('status').$type<TaskStatus>().notNull().default('pending'),
  completedAt: integer('completed_at', { mode: 'timestamp' }),

  // Metadata
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

// HubSpot connections per user
export const hubspotConnections = sqliteTable('hubspot_connections', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  portalId: text('portal_id').notNull(),
  accessToken: text('access_token').notNull(),
  refreshToken: text('refresh_token').notNull(),
  expiresAt: integer('expires_at').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

// User settings
export const userSettings = sqliteTable('user_settings', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),

  // Thresholds
  freshThresholdDays: integer('fresh_threshold_days').default(14),
  forgottenThresholdDays: integer('forgotten_threshold_days').default(30),
  fireUrgencyHours: integer('fire_urgency_hours').default(24),

  // Notifications
  emailDigest: integer('email_digest', { mode: 'boolean' }).default(true),
  browserNotifications: integer('browser_notifications', { mode: 'boolean' }).default(false),

  // Content preferences
  industryFocus: text('industry_focus'), // JSON array

  // UI preferences
  darkMode: integer('dark_mode', { mode: 'boolean' }).default(false),

  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

// Deals (sales pipeline tracking)
export const deals = sqliteTable('deals', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accountId: text('account_id').references(() => accounts.id, { onDelete: 'set null' }),
  hubspotDealId: text('hubspot_deal_id'),
  hubspotUrl: text('hubspot_url'),
  dealName: text('deal_name').notNull(),
  contactName: text('contact_name'),
  companyName: text('company_name'),
  dealValue: real('deal_value'),
  stage: text('stage').$type<DealStage>().notNull().default('discovery_call_completed'),
  stageOverride: text('stage_override').$type<DealStage>(),
  stageEnteredAt: integer('stage_entered_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  pipelineId: text('pipeline_id'),
  closeDate: integer('close_date', { mode: 'timestamp' }),
  isWon: integer('is_won', { mode: 'boolean' }).default(false),
  superFunnelStarted: integer('super_funnel_started', { mode: 'boolean' }).default(false),
  pilotStartDate: integer('pilot_start_date', { mode: 'timestamp' }),
  partnershipTypes: text('partnership_types'), // JSON array: ["radio", "tv", "superfunnel"]
  milestonesSent: text('milestones_sent').default('[]'), // JSON array of sent milestone days: [30, 60, 90]
  notes: text('notes'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})

// Deal checklist items (for Super Funnel onboarding)
export const dealChecklistItems = sqliteTable('deal_checklist_items', {
  id: text('id').primaryKey(),
  dealId: text('deal_id').notNull().references(() => deals.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  itemKey: text('item_key').$type<ChecklistItemKey>().notNull(),
  label: text('label').notNull(),
  sortOrder: integer('sort_order').notNull(),
  isCompleted: integer('is_completed', { mode: 'boolean' }).notNull().default(false),
  completedAt: integer('completed_at', { mode: 'timestamp' }),
  notes: text('notes'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
})
