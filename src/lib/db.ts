import bcrypt from "bcryptjs";
import { Pool, type QueryResultRow } from "pg";

import { initialAdminPasswordProblem } from "./password-policy";

let pool: Pool | null = null;
let databaseInitialization: Promise<void> | null = null;
const globalForDatabase = globalThis as unknown as {
  kewtubeDatabaseInitialization?: Promise<void> | null;
};

/**
 * Idempotent schema for the durable application state. The additional
 * user_identities table stores provider subject IDs and raw OAuth profiles so
 * multiple providers can be linked to one user without duplicating accounts.
 */
export const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email TEXT UNIQUE,
    password_hash TEXT,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS user_identities (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('google', 'discord', 'github')),
    provider_subject TEXT NOT NULL,
    profile JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, provider_subject),
    UNIQUE (user_id, provider)
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS api_keys (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    key_prefix TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ
  );

  CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY,
    handle TEXT,
    username TEXT,
    custom_name TEXT,
    title TEXT NOT NULL DEFAULT '',
    description TEXT,
    avatar_url TEXT,
    banner_url TEXT,
    subscriber_count BIGINT,
    video_count BIGINT,
    view_count BIGINT,
    social_links JSONB NOT NULL DEFAULT '[]'::jsonb,
    sync_status TEXT NOT NULL DEFAULT 'unsynced'
      CHECK (sync_status IN ('unsynced', 'syncing', 'synced', 'failed')),
    sync_error TEXT,
    last_synced_at TIMESTAMPTZ,
    raw JSONB,
    backed_up_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS videos (
    id TEXT PRIMARY KEY,
    channel_id TEXT REFERENCES channels(id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT '',
    description TEXT,
    thumbnail_url TEXT,
    duration_seconds INTEGER,
    view_count BIGINT,
    like_count BIGINT,
    dislike_count BIGINT,
    published_at TIMESTAMPTZ,
    media_status TEXT NOT NULL DEFAULT 'not_configured'
      CHECK (media_status IN ('pending', 'downloading', 'ready', 'failed', 'not_configured')),
    media_object_key TEXT,
    media_content_type TEXT,
    media_size_bytes BIGINT,
    media_error TEXT,
    media_progress INTEGER,
    media_progress_detail TEXT,
    media_updated_at TIMESTAMPTZ,
    sync_status TEXT NOT NULL DEFAULT 'unsynced'
      CHECK (sync_status IN ('unsynced', 'syncing', 'synced', 'failed')),
    sync_error TEXT,
    last_synced_at TIMESTAMPTZ,
    raw JSONB,
    backed_up_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    parent_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
    author_name TEXT,
    author_profile_image_url TEXT,
    author_channel_id TEXT,
    text TEXT NOT NULL DEFAULT '',
    like_count INTEGER,
    reply_count INTEGER,
    published_at TIMESTAMPTZ,
    raw JSONB,
    backed_up_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
  );

  CREATE TABLE IF NOT EXISTS backup_jobs (
    id SERIAL PRIMARY KEY,
    channel_id TEXT REFERENCES channels(id) ON DELETE CASCADE,
    video_id TEXT REFERENCES videos(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending', 'running', 'completed', 'failed', 'partial')),
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('comment_added', 'comment_deleted', 'description_changed', 'video_synced')),
    message TEXT NOT NULL,
    video_id TEXT REFERENCES videos(id) ON DELETE CASCADE,
    channel_id TEXT REFERENCES channels(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS activity_events (
    id SERIAL PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('video_downloaded', 'download_failed', 'like_changed', 'comment_added', 'subscriber_changed')),
    resource_id TEXT,
    message TEXT NOT NULL,
    value INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

`;

const INDEX_SQL = `
  CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);
  CREATE INDEX IF NOT EXISTS api_keys_user_id_idx ON api_keys(user_id);
  CREATE INDEX IF NOT EXISTS user_identities_user_id_idx ON user_identities(user_id);
  CREATE INDEX IF NOT EXISTS videos_channel_id_idx ON videos(channel_id);
  CREATE INDEX IF NOT EXISTS videos_backed_up_at_idx ON videos(backed_up_at);
  CREATE INDEX IF NOT EXISTS comments_video_id_idx ON comments(video_id);
  CREATE INDEX IF NOT EXISTS comments_parent_id_idx ON comments(parent_id);
  CREATE INDEX IF NOT EXISTS notifications_created_at_idx ON notifications(created_at);
  CREATE INDEX IF NOT EXISTS notifications_video_id_idx ON notifications(video_id);
  CREATE INDEX IF NOT EXISTS notifications_channel_id_idx ON notifications(channel_id);
  CREATE INDEX IF NOT EXISTS activity_events_created_at_idx ON activity_events(created_at);
  CREATE INDEX IF NOT EXISTS activity_events_type_created_at_idx ON activity_events(type, created_at);
  CREATE INDEX IF NOT EXISTS backup_jobs_status_idx ON backup_jobs(status);
`;

/** Additive migrations keep existing installations compatible with new fields. */
const MIGRATION_SQL = `
  ALTER TABLE channels ADD COLUMN IF NOT EXISTS description TEXT;
  ALTER TABLE channels ADD COLUMN IF NOT EXISTS social_links JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE channels ADD COLUMN IF NOT EXISTS sync_status TEXT NOT NULL DEFAULT 'unsynced';
  ALTER TABLE channels ADD COLUMN IF NOT EXISTS sync_error TEXT;
  ALTER TABLE channels ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;
  ALTER TABLE channels ADD COLUMN IF NOT EXISTS backed_up_at TIMESTAMPTZ;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS like_count BIGINT;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS dislike_count BIGINT;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS media_status TEXT NOT NULL DEFAULT 'not_configured';
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS media_object_key TEXT;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS media_content_type TEXT;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS media_size_bytes BIGINT;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS media_error TEXT;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS media_progress INTEGER;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS media_progress_detail TEXT;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS media_updated_at TIMESTAMPTZ;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS sync_status TEXT NOT NULL DEFAULT 'unsynced';
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS sync_error TEXT;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;
  ALTER TABLE videos ADD COLUMN IF NOT EXISTS backed_up_at TIMESTAMPTZ;
  ALTER TABLE comments ADD COLUMN IF NOT EXISTS reply_count INTEGER;
  ALTER TABLE comments ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
  ALTER TABLE backup_jobs ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
  ALTER TABLE backup_jobs ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ;
`;

function getPool(): Pool {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to connect to PostgreSQL");
  }

  pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  return pool;
}

async function initializeDatabase(): Promise<void> {
  // Pool.query uses the simple query protocol for this parameterless DDL batch.
  const db = getPool();
  await db.query(SCHEMA_SQL);
  await db.query(MIGRATION_SQL);
  await db.query(INDEX_SQL);
  await db.query(
    "INSERT INTO schema_migrations (version) VALUES (1) ON CONFLICT (version) DO NOTHING",
  );

  const adminResult = await db.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM users WHERE role = 'admin'",
  );
  const hasAdmin = Number(adminResult.rows[0]?.count ?? 0) > 0;
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("ADMIN_EMAIL must be a valid email address");
  }
  const passwordProblem = password ? initialAdminPasswordProblem(password) : null;
  if ((email || password) && passwordProblem) {
    const message = `KewTube initial administrator not seeded: ${passwordProblem}`;
    console.error(message);
    if (!hasAdmin) throw new Error(message);
    // An existing administrator keeps working during an upgrade with an old .env.
    return;
  }
  if (!hasAdmin && (!email || !password)) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be configured");
  }
  if (passwordProblem || !password) return;

  const passwordHash = await bcrypt.hash(password, 12);
  await db.query(
    `INSERT INTO users (email, password_hash, role)
     VALUES ($1, $2, 'admin')
     ON CONFLICT (email) DO UPDATE SET
       role = 'admin',
       password_hash = COALESCE(users.password_hash, EXCLUDED.password_hash)`,
    [email, passwordHash],
  );
}

/** Initialize the schema once per process, sharing concurrent callers. */
export function ensureDatabase(): Promise<void> {
  // Next can load separate module instances in production. Share the promise
  // through globalThis so schema setup and admin logging happen only once.
  if (process.env.NODE_ENV === "production") {
    if (!globalForDatabase.kewtubeDatabaseInitialization) {
      globalForDatabase.kewtubeDatabaseInitialization = initializeDatabase().catch((error: unknown) => {
        globalForDatabase.kewtubeDatabaseInitialization = null;
        throw error;
      });
    }
    return globalForDatabase.kewtubeDatabaseInitialization;
  }

  if (!databaseInitialization) {
    const initialization = initializeDatabase().catch((error: unknown) => {
      databaseInitialization = null;
      throw error;
    });
    databaseInitialization = initialization;
    return initialization;
  }
  return databaseInitialization;
}

/** Run a parameterized query after ensuring the schema exists. */
export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: readonly unknown[] = [],
): Promise<T[]> {
  await ensureDatabase();
  const result = await getPool().query<T>(sql, params as any[]);
  return result.rows;
}

export type TransactionQuery = <T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params?: readonly unknown[],
) => Promise<T[]>;

/**
 * Execute related upserts on one PostgreSQL connection. A callback receives a
 * query function bound to the transaction, so a failure rolls back the whole
 * group rather than leaving a channel, video, and comments half-written.
 */
export async function withTransaction<T>(
  callback: (transactionQuery: TransactionQuery) => Promise<T>,
): Promise<T> {
  await ensureDatabase();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const transactionQuery: TransactionQuery = async <R extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: readonly unknown[] = [],
    ) => {
      const result = await client.query<R>(sql, params as any[]);
      return result.rows;
    };
    const value = await callback(transactionQuery);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
