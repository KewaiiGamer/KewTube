import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { query } from "./db";
import type { ApiKey, ApiKeyRow, CreatedApiKey, User, UserRow } from "./types";

const API_KEY_COLUMNS =
  "id, user_id, name, key_prefix, token_hash, created_at, last_used_at, revoked_at";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function toApiKey(row: ApiKeyRow): ApiKey {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    keyPrefix: row.key_prefix,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  };
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Create a key and return its raw token once; only its hash is persisted. */
export async function createApiKey(userId: number, name: string): Promise<CreatedApiKey> {
  const token = `kt_${randomBytes(32).toString("base64url")}`;
  const rows = await query<ApiKeyRow>(
    `INSERT INTO api_keys (user_id, name, token_hash, key_prefix)
     VALUES ($1, $2, $3, $4)
     RETURNING ${API_KEY_COLUMNS}`,
    [userId, name, hashToken(token), token.slice(0, 12)],
  );
  if (!rows[0]) throw new Error("Unable to create API key");
  return { ...toApiKey(rows[0]), token };
}

/** List active keys without exposing their hashes or raw tokens. */
export async function listApiKeys(userId: number): Promise<ApiKey[]> {
  const rows = await query<ApiKeyRow>(
    `SELECT ${API_KEY_COLUMNS} FROM api_keys
     WHERE user_id = $1 AND revoked_at IS NULL
     ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return rows.map(toApiKey);
}

/** Revoke a key owned by the user. Returns false for a missing or foreign key. */
export async function revokeApiKey(id: number, userId: number): Promise<boolean> {
  const rows = await query<{ id: number }>(
    `UPDATE api_keys SET revoked_at = NOW()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
     RETURNING id`,
    [id, userId],
  );
  return rows.length > 0;
}

/** Authenticate a bearer token and refresh a stale last-used timestamp. */
export async function authenticateApiKey(token: string): Promise<User | null> {
  const rows = await query<UserRow>(
    `WITH matched AS (
       SELECT id, user_id FROM api_keys
       WHERE token_hash = $1 AND revoked_at IS NULL
     ),
     updated AS (
       UPDATE api_keys SET last_used_at = NOW()
       FROM matched
       WHERE api_keys.id = matched.id
         AND (
           api_keys.last_used_at IS NULL
           OR api_keys.last_used_at < NOW() - INTERVAL '1 minute'
         )
       RETURNING api_keys.user_id
     )
     SELECT u.id, u.email, u.password_hash, u.role, u.created_at, u.updated_at
     FROM matched
     -- The left join keeps authentication independent of the throttled write.
     LEFT JOIN updated ON updated.user_id = matched.user_id
     JOIN users u ON u.id = matched.user_id
     LIMIT 1`,
    [hashToken(token)],
  );
  return rows[0] ? toUser(rows[0]) : null;
}
