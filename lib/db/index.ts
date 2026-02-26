import { drizzle as drizzleSqlite, BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { drizzle as drizzleLibsql, LibSQLDatabase } from 'drizzle-orm/libsql'
import { createClient } from '@libsql/client'
import * as schema from './schema'

// Generate a unique ID
export function generateId(): string {
  return crypto.randomUUID()
}

// Database type that works with both SQLite and LibSQL
type DatabaseType = BetterSQLite3Database<typeof schema> | LibSQLDatabase<typeof schema>

// Lazy-load the database connection
let _db: DatabaseType | null = null

function getDatabase(): DatabaseType {
  if (_db) return _db

  // Use Turso if TURSO_DATABASE_URL is set (production)
  if (process.env.TURSO_DATABASE_URL) {
    const client = createClient({
      url: process.env.TURSO_DATABASE_URL,
      authToken: process.env.TURSO_AUTH_TOKEN,
    })
    _db = drizzleLibsql(client, { schema })
    return _db
  }

  // Use local SQLite for development
  // Dynamic import to avoid bundling better-sqlite3 in production
  const Database = require('better-sqlite3')
  const path = require('path')
  const fs = require('fs')

  const dataDir = path.join(process.cwd(), 'data')
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true })
  }

  const dbPath = path.join(dataDir, 'follow-up-fairy.db')
  const sqlite = new Database(dbPath)
  sqlite.pragma('journal_mode = WAL')

  _db = drizzleSqlite(sqlite, { schema })
  return _db
}

// Export db as a getter - use LibSQLDatabase type since that's what Vercel uses
export const db: LibSQLDatabase<typeof schema> = new Proxy({} as LibSQLDatabase<typeof schema>, {
  get(_, prop) {
    const database = getDatabase()
    const value = (database as any)[prop]
    if (typeof value === 'function') {
      return value.bind(database)
    }
    return value
  },
})

// Initialize database tables (for Turso, run migrations)
export async function initializeDatabase() {
  // Use Turso if TURSO_DATABASE_URL is set
  if (process.env.TURSO_DATABASE_URL) {
    const client = createClient({
      url: process.env.TURSO_DATABASE_URL,
      authToken: process.env.TURSO_AUTH_TOKEN,
    })

    const statements = `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT,
        email TEXT NOT NULL UNIQUE,
        email_verified INTEGER,
        image TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS auth_accounts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        provider TEXT NOT NULL,
        provider_account_id TEXT NOT NULL,
        refresh_token TEXT,
        access_token TEXT,
        expires_at INTEGER,
        token_type TEXT,
        scope TEXT,
        id_token TEXT,
        session_state TEXT
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        session_token TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL,
        expires INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS verification_tokens (
        identifier TEXT NOT NULL,
        token TEXT NOT NULL UNIQUE,
        expires INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        email TEXT,
        company TEXT,
        phone TEXT,
        hubspot_id TEXT,
        hubspot_company_id TEXT,
        hubspot_url TEXT,
        linkedin_url TEXT,
        category TEXT NOT NULL DEFAULT 'fresh',
        account_status TEXT NOT NULL DEFAULT 'prospect',
        is_ignored INTEGER NOT NULL DEFAULT 0,
        last_touch_date INTEGER,
        next_follow_up INTEGER,
        sentiment_score REAL,
        urgency_score REAL,
        deal_value REAL,
        deal_stage TEXT,
        pipeline_id TEXT,
        industry_tags TEXT,
        account_type TEXT,
        notes TEXT,
        touches_count INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS activities (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        source TEXT NOT NULL,
        type TEXT NOT NULL,
        direction TEXT NOT NULL,
        subject TEXT,
        content TEXT,
        snippet TEXT,
        external_id TEXT,
        thread_id TEXT,
        sentiment TEXT,
        sentiment_score REAL,
        has_action_item INTEGER DEFAULT 0,
        action_item_text TEXT,
        is_unread INTEGER DEFAULT 0,
        needs_response INTEGER DEFAULT 0,
        activity_date INTEGER NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        activity_id TEXT,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        last_message_preview TEXT,
        source TEXT,
        urgency_reason TEXT,
        suggested_content_url TEXT,
        suggested_content_title TEXT,
        suggested_content_type TEXT,
        suggested_outreach TEXT,
        due_date INTEGER,
        days_since_contact INTEGER,
        status TEXT NOT NULL DEFAULT 'pending',
        completed_at INTEGER,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS content_suggestions (
        id TEXT PRIMARY KEY,
        account_id TEXT,
        type TEXT NOT NULL,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        thumbnail_url TEXT,
        relevance_score REAL,
        matched_tags TEXT,
        source_name TEXT,
        published_at INTEGER,
        is_used INTEGER DEFAULT 0,
        used_at INTEGER,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS category_history (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        from_category TEXT,
        to_category TEXT NOT NULL,
        reason TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS sync_status (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        source TEXT NOT NULL,
        last_sync_at INTEGER,
        last_sync_status TEXT,
        last_sync_error TEXT,
        sync_cursor TEXT,
        is_connected INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE,
        fresh_threshold_days INTEGER DEFAULT 14,
        forgotten_threshold_days INTEGER DEFAULT 30,
        fire_urgency_hours INTEGER DEFAULT 24,
        email_digest INTEGER DEFAULT 1,
        browser_notifications INTEGER DEFAULT 0,
        industry_focus TEXT,
        dark_mode INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS hubspot_connections (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE,
        portal_id TEXT NOT NULL,
        access_token TEXT NOT NULL,
        refresh_token TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS custom_tasks (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'fresh',
        description TEXT NOT NULL,
        due_date INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        completed_at INTEGER,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS transcripts (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        transcript TEXT NOT NULL,
        summary TEXT,
        sentiment TEXT,
        key_points TEXT,
        action_items TEXT,
        suggested_next_steps TEXT,
        duration INTEGER,
        meeting_date INTEGER,
        participants TEXT,
        is_analyzed INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS deals (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        account_id TEXT,
        hubspot_deal_id TEXT,
        hubspot_url TEXT,
        deal_name TEXT NOT NULL,
        contact_name TEXT,
        company_name TEXT,
        deal_value REAL,
        stage TEXT NOT NULL DEFAULT 'discovery_call_completed',
        stage_override TEXT,
        stage_entered_at INTEGER NOT NULL DEFAULT (unixepoch()),
        pipeline_id TEXT,
        close_date INTEGER,
        is_won INTEGER DEFAULT 0,
        super_funnel_started INTEGER DEFAULT 0,
        pilot_start_date INTEGER,
        partnership_types TEXT,
        milestones_sent TEXT DEFAULT '[]',
        notes TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS deal_checklist_items (
        id TEXT PRIMARY KEY,
        deal_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        item_key TEXT NOT NULL,
        label TEXT NOT NULL,
        sort_order INTEGER NOT NULL,
        is_completed INTEGER NOT NULL DEFAULT 0,
        completed_at INTEGER,
        notes TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );
    `.split(';').filter(s => s.trim())

    for (const statement of statements) {
      if (statement.trim()) {
        await client.execute(statement + ';')
      }
    }

    // Create indexes
    const indexes = [
      'CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON accounts(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_accounts_category ON accounts(category)',
      'CREATE INDEX IF NOT EXISTS idx_accounts_last_touch ON accounts(last_touch_date)',
      'CREATE INDEX IF NOT EXISTS idx_activities_account_id ON activities(account_id)',
      'CREATE INDEX IF NOT EXISTS idx_activities_user_id ON activities(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_activities_date ON activities(activity_date)',
      'CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON tasks(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_tasks_category ON tasks(category)',
      'CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status)',
      'CREATE INDEX IF NOT EXISTS idx_transcripts_account_id ON transcripts(account_id)',
      'CREATE INDEX IF NOT EXISTS idx_transcripts_user_id ON transcripts(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_deals_user_id ON deals(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_deals_stage ON deals(stage)',
      'CREATE INDEX IF NOT EXISTS idx_deals_hubspot_deal_id ON deals(hubspot_deal_id)',
      'CREATE INDEX IF NOT EXISTS idx_deal_checklist_deal_id ON deal_checklist_items(deal_id)',
    ]

    for (const index of indexes) {
      await client.execute(index)
    }

    return
  }

  // Local SQLite initialization
  const Database = require('better-sqlite3')
  const path = require('path')
  const fs = require('fs')

  const dataDir = path.join(process.cwd(), 'data')
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true })
  }

  const dbPath = path.join(dataDir, 'follow-up-fairy.db')
  const sqlite = new Database(dbPath)

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT,
      email TEXT NOT NULL UNIQUE,
      email_verified INTEGER,
      image TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS auth_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_account_id TEXT NOT NULL,
      refresh_token TEXT,
      access_token TEXT,
      expires_at INTEGER,
      token_type TEXT,
      scope TEXT,
      id_token TEXT,
      session_state TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      session_token TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verification_tokens (
      identifier TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      expires INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      email TEXT,
      company TEXT,
      phone TEXT,
      hubspot_id TEXT,
      hubspot_company_id TEXT,
      hubspot_url TEXT,
      linkedin_url TEXT,
      category TEXT NOT NULL DEFAULT 'fresh',
      account_status TEXT NOT NULL DEFAULT 'prospect',
      is_ignored INTEGER NOT NULL DEFAULT 0,
      last_touch_date INTEGER,
      next_follow_up INTEGER,
      sentiment_score REAL,
      urgency_score REAL,
      deal_value REAL,
      deal_stage TEXT,
      pipeline_id TEXT,
      industry_tags TEXT,
      account_type TEXT,
      notes TEXT,
      touches_count INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS activities (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source TEXT NOT NULL,
      type TEXT NOT NULL,
      direction TEXT NOT NULL,
      subject TEXT,
      content TEXT,
      snippet TEXT,
      external_id TEXT,
      thread_id TEXT,
      sentiment TEXT,
      sentiment_score REAL,
      has_action_item INTEGER DEFAULT 0,
      action_item_text TEXT,
      is_unread INTEGER DEFAULT 0,
      needs_response INTEGER DEFAULT 0,
      activity_date INTEGER NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      activity_id TEXT REFERENCES activities(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      last_message_preview TEXT,
      source TEXT,
      urgency_reason TEXT,
      suggested_content_url TEXT,
      suggested_content_title TEXT,
      suggested_content_type TEXT,
      suggested_outreach TEXT,
      due_date INTEGER,
      days_since_contact INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      completed_at INTEGER,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS content_suggestions (
      id TEXT PRIMARY KEY,
      account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      url TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      thumbnail_url TEXT,
      relevance_score REAL,
      matched_tags TEXT,
      source_name TEXT,
      published_at INTEGER,
      is_used INTEGER DEFAULT 0,
      used_at INTEGER,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS category_history (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      from_category TEXT,
      to_category TEXT NOT NULL,
      reason TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS sync_status (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source TEXT NOT NULL,
      last_sync_at INTEGER,
      last_sync_status TEXT,
      last_sync_error TEXT,
      sync_cursor TEXT,
      is_connected INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      fresh_threshold_days INTEGER DEFAULT 14,
      forgotten_threshold_days INTEGER DEFAULT 30,
      fire_urgency_hours INTEGER DEFAULT 24,
      email_digest INTEGER DEFAULT 1,
      browser_notifications INTEGER DEFAULT 0,
      industry_focus TEXT,
      dark_mode INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS hubspot_connections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      portal_id TEXT NOT NULL,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS custom_tasks (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      priority TEXT NOT NULL DEFAULT 'fresh',
      description TEXT NOT NULL,
      due_date INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      completed_at INTEGER,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS transcripts (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      transcript TEXT NOT NULL,
      summary TEXT,
      sentiment TEXT,
      key_points TEXT,
      action_items TEXT,
      suggested_next_steps TEXT,
      duration INTEGER,
      meeting_date INTEGER,
      participants TEXT,
      is_analyzed INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS deals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
      hubspot_deal_id TEXT,
      hubspot_url TEXT,
      deal_name TEXT NOT NULL,
      contact_name TEXT,
      company_name TEXT,
      deal_value REAL,
      stage TEXT NOT NULL DEFAULT 'discovery_call_completed',
      stage_override TEXT,
      stage_entered_at INTEGER NOT NULL DEFAULT (unixepoch()),
      pipeline_id TEXT,
      close_date INTEGER,
      is_won INTEGER DEFAULT 0,
      super_funnel_started INTEGER DEFAULT 0,
      pilot_start_date INTEGER,
      notes TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS deal_checklist_items (
      id TEXT PRIMARY KEY,
      deal_id TEXT NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_key TEXT NOT NULL,
      label TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      is_completed INTEGER NOT NULL DEFAULT 0,
      completed_at INTEGER,
      notes TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    -- Indexes for performance
    CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON accounts(user_id);
    CREATE INDEX IF NOT EXISTS idx_accounts_category ON accounts(category);
    CREATE INDEX IF NOT EXISTS idx_accounts_last_touch ON accounts(last_touch_date);
    CREATE INDEX IF NOT EXISTS idx_activities_account_id ON activities(account_id);
    CREATE INDEX IF NOT EXISTS idx_activities_user_id ON activities(user_id);
    CREATE INDEX IF NOT EXISTS idx_activities_date ON activities(activity_date);
    CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON tasks(user_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_category ON tasks(category);
    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_transcripts_account_id ON transcripts(account_id);
    CREATE INDEX IF NOT EXISTS idx_transcripts_user_id ON transcripts(user_id);
    CREATE INDEX IF NOT EXISTS idx_deals_user_id ON deals(user_id);
    CREATE INDEX IF NOT EXISTS idx_deals_stage ON deals(stage);
    CREATE INDEX IF NOT EXISTS idx_deals_hubspot_deal_id ON deals(hubspot_deal_id);
    CREATE INDEX IF NOT EXISTS idx_deal_checklist_deal_id ON deal_checklist_items(deal_id);
  `)

  sqlite.close()
}

// Export schema for use elsewhere
export * from './schema'
