import bcrypt from "bcryptjs";

import { ensureDatabase, query, withTransaction } from "./db";
import { PasswordValidationError, passwordProblem } from "./password-policy";
import type {
  OAuthProfile,
  User,
  UserRecord,
  UserRow,
  UserRole,
  UserIdentityRow,
} from "./types";

const USER_COLUMNS = "id, email, password_hash, role, created_at, updated_at";
const IDENTITY_COLUMNS =
  "id, user_id, provider, provider_subject, profile, created_at, updated_at";

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toUserRecord(row: UserRow): UserRecord {
  return { ...toUser(row), passwordHash: row.password_hash };
}

function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new Error("A valid email address is required");
  }
  return normalized;
}

function normalizeOptionalEmail(email: string | null | undefined): string | null {
  const normalized = email?.trim().toLowerCase();
  return normalized && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
    ? normalized
    : null;
}

async function findUserRowByEmail(email: string): Promise<UserRow | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const rows = await query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE email = $1 LIMIT 1`,
    [normalized],
  );
  return rows[0] ?? null;
}

async function findUserRowById(id: number): Promise<UserRow | null> {
  const rows = await query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE id = $1 LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  passwordHash: string | null,
): Promise<boolean> {
  if (!passwordHash) return false;
  return bcrypt.compare(password, passwordHash);
}

/** Create an email/password member or admin. OAuth-only users have no password hash. */
export async function createUser(
  email: string,
  password: string,
  role: UserRole = "member",
): Promise<User> {
  const normalizedEmail = normalizeEmail(email);
  const problem = passwordProblem(password);
  if (problem) throw new PasswordValidationError(problem);

  const passwordHash = await hashPassword(password);
  const rows = await query<UserRow>(
    `INSERT INTO users (email, password_hash, role)
     VALUES ($1, $2, $3)
     RETURNING ${USER_COLUMNS}`,
    [normalizedEmail, passwordHash, role],
  );
  if (!rows[0]) throw new Error("Unable to create user");
  return toUser(rows[0]);
}

export async function listUsers(): Promise<User[]> {
  const rows = await query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users ORDER BY created_at ASC, id ASC`,
  );
  return rows.map(toUser);
}

export async function updateUserRole(userId: number, role: UserRole): Promise<User> {
  if (role !== "admin" && role !== "member") throw new Error("Role must be admin or member");
  return withTransaction(async (tx) => {
    const rows = await tx<UserRow>(
      `SELECT ${USER_COLUMNS} FROM users WHERE id = $1 FOR UPDATE`,
      [userId],
    );
    const user = rows[0];
    if (!user) throw new Error("User not found");
    if (user.role === "member" && role === "member") return toUser(user);

    if (user.role === "admin" && role === "member") {
      const admins = await tx<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM users WHERE role = 'admin' AND id <> $1",
        [userId],
      );
      if (Number(admins[0]?.count ?? 0) === 0) {
        throw new Error("At least one administrator is required");
      }
    }

    const updated = await tx<UserRow>(
      `UPDATE users SET role = $2, updated_at = NOW() WHERE id = $1
       RETURNING ${USER_COLUMNS}`,
      [userId, role],
    );
    if (!updated[0]) throw new Error("Unable to update user role");
    return toUser(updated[0]);
  });
}

export async function getUserByEmail(email: string): Promise<UserRecord | null> {
  const row = await findUserRowByEmail(email);
  return row ? toUserRecord(row) : null;
}

export async function getUserById(id: number): Promise<UserRecord | null> {
  const row = await findUserRowById(id);
  return row ? toUserRecord(row) : null;
}

/**
 * Seed the configured initial administrator. Existing passwords, OAuth links,
 * and other profile data are preserved; the configured email is kept admin.
 */
export async function seedInitialAdmin(): Promise<User | null> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email || !process.env.ADMIN_PASSWORD) return null;

  // ensureDatabase performs the idempotent insert/role-preserving upsert.
  await ensureDatabase();
  const row = await findUserRowByEmail(email);
  return row ? toUser(row) : null;
}

/**
 * Find an OAuth identity, link it to an existing email account when possible,
 * or create a member account. The returned user can be passed directly to the
 * same createSession flow used by email/password login.
 */
export async function findOrCreateOAuthUser(profile: OAuthProfile): Promise<User> {
  if (!profile.subject) throw new Error("OAuth profile is missing a subject ID");

  const email = normalizeOptionalEmail(profile.email);
  // Only a verified provider email may link an existing password account.
  const verifiedEmail = profile.emailVerified ? email : null;
  const serializedProfile = JSON.stringify(profile.raw);

  return withTransaction(async (tx) => {
    // Serialize first sign-ins for the same provider identity. This prevents
    // two concurrent callbacks from both trying to insert the same identity.
    await tx("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `${profile.provider}:${profile.subject}`,
    ]);

    const findByEmail = async (value: string): Promise<UserRow | null> => {
      const rows = await tx<UserRow>(
        `SELECT ${USER_COLUMNS} FROM users WHERE email = $1 LIMIT 1`,
        [value],
      );
      return rows[0] ?? null;
    };
    const findById = async (id: number): Promise<UserRow | null> => {
      const rows = await tx<UserRow>(
        `SELECT ${USER_COLUMNS} FROM users WHERE id = $1 LIMIT 1`,
        [id],
      );
      return rows[0] ?? null;
    };

    const identities = await tx<UserIdentityRow>(
      `SELECT ${IDENTITY_COLUMNS}
       FROM user_identities
       WHERE provider = $1 AND provider_subject = $2
       LIMIT 1`,
      [profile.provider, profile.subject],
    );
    const existingIdentity = identities[0];

    if (existingIdentity) {
      await tx(
        `UPDATE user_identities SET profile = $2, updated_at = NOW() WHERE id = $1`,
        [existingIdentity.id, serializedProfile],
      );
      let user = await findById(existingIdentity.user_id);
      if (!user) throw new Error("OAuth identity references a missing user");

      if (verifiedEmail) {
        await tx(
          `UPDATE users SET email = $2, updated_at = NOW()
           WHERE id = $1 AND email IS NULL
             AND NOT EXISTS (SELECT 1 FROM users WHERE email = $2 AND id <> $1)`,
          [user.id, verifiedEmail],
        );
        user = await findById(user.id);
      }
      if (!user) throw new Error("Unable to load OAuth user");
      return toUser(user);
    }

    const existingUser = verifiedEmail ? await findByEmail(verifiedEmail) : null;
    if (existingUser) {
      const linkedIdentities = await tx<UserIdentityRow>(
        `SELECT ${IDENTITY_COLUMNS} FROM user_identities
         WHERE user_id = $1 AND provider = $2 LIMIT 1`,
        [existingUser.id, profile.provider],
      );
      const linkedIdentity = linkedIdentities[0];
      if (linkedIdentity && linkedIdentity.provider_subject !== profile.subject) {
        throw new Error(`This email is already linked to a different ${profile.provider} account`);
      }
      await tx(
        `INSERT INTO user_identities (user_id, provider, provider_subject, profile)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, provider) DO UPDATE SET
           provider_subject = EXCLUDED.provider_subject,
           profile = EXCLUDED.profile,
           updated_at = NOW()`,
        [existingUser.id, profile.provider, profile.subject, serializedProfile],
      );
      return toUser(existingUser);
    }

    const insertedUsers = await tx<UserRow>(
      `INSERT INTO users (email, password_hash, role)
       VALUES ($1, NULL, 'member')
       ON CONFLICT (email) DO NOTHING
       RETURNING ${USER_COLUMNS}`,
      [verifiedEmail],
    );
    const user = insertedUsers[0] ?? (verifiedEmail ? await findByEmail(verifiedEmail) : null);
    if (!user) throw new Error("Unable to create OAuth user");

    await tx(
      `INSERT INTO user_identities (user_id, provider, provider_subject, profile)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (provider, provider_subject) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         profile = EXCLUDED.profile,
         updated_at = NOW()`,
      [user.id, profile.provider, profile.subject, serializedProfile],
    );
    return toUser(user);
  });
}
