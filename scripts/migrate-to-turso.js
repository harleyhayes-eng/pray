const { createClient } = require('@libsql/client');
const fs = require('fs');
const path = require('path');

async function migrate() {
  const client = createClient({
    url: 'libsql://follow-up-fairy-harleyhayes-eng.aws-us-east-2.turso.io',
    authToken: 'eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJpYXQiOjE3Njk0NTE2MDIsImlkIjoiZTQzY2MzMjctYTJkOC00MzRjLTk5MTItNTkzMWIxZmNkZjlkIiwicmlkIjoiNjU1NzMwNjgtYjU5Mi00MjZiLWJkNDQtOGJhYTUzOGY4Y2EwIn0.vhPNNHdOqal7uQGstdJY4hKM-0BZmT2Uuv8Op5xNe8sqf6xtynRcm9grmqKIsvulYP-zCpL9TJWst8KP3cIMAw',
  });

  const Database = require('better-sqlite3');
  const localDb = new Database(path.join(__dirname, '../data/follow-up-fairy.db'));

  console.log('Starting migration...');

  // Migrate users
  console.log('Migrating users...');
  const users = localDb.prepare('SELECT * FROM users').all();
  for (const user of users) {
    try {
      await client.execute({
        sql: 'INSERT OR REPLACE INTO users (id, name, email, email_verified, image, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        args: [user.id, user.name, user.email, user.email_verified, user.image, user.created_at]
      });
    } catch (e) {
      console.error('Error inserting user:', e.message);
    }
  }
  console.log(`Migrated ${users.length} users`);

  // Migrate auth_accounts
  console.log('Migrating auth_accounts...');
  const authAccounts = localDb.prepare('SELECT * FROM auth_accounts').all();
  for (const acc of authAccounts) {
    try {
      await client.execute({
        sql: 'INSERT OR REPLACE INTO auth_accounts (id, user_id, type, provider, provider_account_id, refresh_token, access_token, expires_at, token_type, scope, id_token, session_state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        args: [acc.id, acc.user_id, acc.type, acc.provider, acc.provider_account_id, acc.refresh_token, acc.access_token, acc.expires_at, acc.token_type, acc.scope, acc.id_token, acc.session_state]
      });
    } catch (e) {
      console.error('Error inserting auth_account:', e.message);
    }
  }
  console.log(`Migrated ${authAccounts.length} auth_accounts`);

  // Migrate accounts
  console.log('Migrating accounts...');
  const accounts = localDb.prepare('SELECT * FROM accounts').all();
  let count = 0;
  for (const acc of accounts) {
    try {
      await client.execute({
        sql: `INSERT OR REPLACE INTO accounts (id, user_id, name, email, company, phone, hubspot_id, hubspot_url, linkedin_url, category, account_status, is_ignored, last_touch_date, next_follow_up, sentiment_score, urgency_score, deal_value, deal_stage, pipeline_id, industry_tags, account_type, notes, touches_count, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [acc.id, acc.user_id, acc.name, acc.email, acc.company, acc.phone, acc.hubspot_id, acc.hubspot_url, acc.linkedin_url, acc.category, acc.account_status || 'prospect', acc.is_ignored, acc.last_touch_date, acc.next_follow_up, acc.sentiment_score, acc.urgency_score, acc.deal_value, acc.deal_stage, acc.pipeline_id, acc.industry_tags, acc.account_type, acc.notes, acc.touches_count || 0, acc.created_at, acc.updated_at]
      });
      count++;
      if (count % 500 === 0) console.log(`  Migrated ${count} accounts...`);
    } catch (e) {
      console.error('Error inserting account:', acc.id, e.message);
    }
  }
  console.log(`Migrated ${count} accounts`);

  // Migrate activities
  console.log('Migrating activities...');
  const activities = localDb.prepare('SELECT * FROM activities').all();
  count = 0;
  for (const act of activities) {
    try {
      await client.execute({
        sql: `INSERT OR REPLACE INTO activities (id, account_id, user_id, source, type, direction, subject, content, snippet, external_id, thread_id, sentiment, sentiment_score, has_action_item, action_item_text, is_unread, needs_response, activity_date, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [act.id, act.account_id, act.user_id, act.source, act.type, act.direction, act.subject, act.content, act.snippet, act.external_id, act.thread_id, act.sentiment, act.sentiment_score, act.has_action_item, act.action_item_text, act.is_unread, act.needs_response, act.activity_date, act.created_at]
      });
      count++;
      if (count % 500 === 0) console.log(`  Migrated ${count} activities...`);
    } catch (e) {
      console.error('Error inserting activity:', act.id, e.message);
    }
  }
  console.log(`Migrated ${count} activities`);

  // Migrate tasks
  console.log('Migrating tasks...');
  const tasks = localDb.prepare('SELECT * FROM tasks').all();
  count = 0;
  for (const task of tasks) {
    try {
      await client.execute({
        sql: `INSERT OR REPLACE INTO tasks (id, account_id, user_id, activity_id, category, title, description, last_message_preview, source, urgency_reason, suggested_content_url, suggested_content_title, suggested_content_type, suggested_outreach, due_date, days_since_contact, status, completed_at, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [task.id, task.account_id, task.user_id, task.activity_id, task.category, task.title, task.description, task.last_message_preview, task.source, task.urgency_reason, task.suggested_content_url, task.suggested_content_title, task.suggested_content_type, task.suggested_outreach, task.due_date, task.days_since_contact, task.status, task.completed_at, task.created_at, task.updated_at]
      });
      count++;
      if (count % 500 === 0) console.log(`  Migrated ${count} tasks...`);
    } catch (e) {
      console.error('Error inserting task:', task.id, e.message);
    }
  }
  console.log(`Migrated ${count} tasks`);

  // Migrate sync_status
  console.log('Migrating sync_status...');
  try {
    const syncStatuses = localDb.prepare('SELECT * FROM sync_status').all();
    for (const ss of syncStatuses) {
      await client.execute({
        sql: `INSERT OR REPLACE INTO sync_status (id, user_id, source, last_sync_at, last_sync_status, last_sync_error, sync_cursor, is_connected, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [ss.id, ss.user_id, ss.source, ss.last_sync_at, ss.last_sync_status, ss.last_sync_error, ss.sync_cursor, ss.is_connected, ss.created_at, ss.updated_at]
      });
    }
    console.log(`Migrated ${syncStatuses.length} sync_status records`);
  } catch (e) {
    console.log('No sync_status to migrate or error:', e.message);
  }

  // Migrate category_history
  console.log('Migrating category_history...');
  try {
    const histories = localDb.prepare('SELECT * FROM category_history').all();
    for (const h of histories) {
      await client.execute({
        sql: `INSERT OR REPLACE INTO category_history (id, account_id, user_id, from_category, to_category, reason, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [h.id, h.account_id, h.user_id, h.from_category, h.to_category, h.reason, h.created_at]
      });
    }
    console.log(`Migrated ${histories.length} category_history records`);
  } catch (e) {
    console.log('No category_history to migrate or error:', e.message);
  }

  localDb.close();
  console.log('Migration complete!');
}

migrate().catch(console.error);
