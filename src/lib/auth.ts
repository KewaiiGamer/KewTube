import { randomBytes } from "node:crypto";

import { cookies, headers } from "next/headers";

import { authenticateApiKey } from "./api-keys";
import { query } from "./db";
import type {
  OAuthProfile,
  OAuthProvider,
  Session,
  SessionRow,
  User,
  UserRecord,
  UserRow,
} from "./types";
import {
  findOrCreateOAuthUser,
  getUserByEmail,
  hashPassword,
  seedInitialAdmin,
  verifyPassword,
} from "./users";
import { getConfiguredOAuthProviders, getOAuthConfig } from "./oauth-settings";

export { findOrCreateOAuthUser, hashPassword, seedInitialAdmin, verifyPassword };
export { getConfiguredOAuthProviders, getOAuthConfig };

export const SESSION_COOKIE_NAME = "kewtube_session";
export const OAUTH_STATE_COOKIE_PREFIX = "kewtube_oauth_state";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const AUTHORIZATION_ENDPOINTS: Record<OAuthProvider, string> = {
  google: "https://accounts.google.com/o/oauth2/v2/auth",
  discord: "https://discord.com/oauth2/authorize",
  github: "https://github.com/login/oauth/authorize",
};

const TOKEN_ENDPOINTS: Record<OAuthProvider, string> = {
  google: "https://oauth2.googleapis.com/token",
  discord: "https://discord.com/api/oauth2/token",
  github: "https://github.com/login/oauth/access_token",
};

const SCOPES: Record<OAuthProvider, string> = {
  google: "openid email profile",
  discord: "identify email",
  github: "read:user user:email",
};

/**
 * COOKIE_SECURE=true or false overrides the automatic choice. Compose passes
 * the variable as an empty string when it is unset, so empty means automatic:
 * Secure for an https APP_URL, otherwise Secure only in production.
 */
export function shouldUseSecureCookies(): boolean {
  const override = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (override) return override === "true";
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      return new URL(appUrl).protocol === "https:";
    } catch {
      // Fall back to the runtime default for an invalid APP_URL.
    }
  }
  return process.env.NODE_ENV === "production";
}

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly status: 401 | 403,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

let initialAdminSeed: Promise<unknown> | null = null;

function ensureInitialAdmin(): Promise<unknown> {
  if (!initialAdminSeed) {
    initialAdminSeed = seedInitialAdmin().catch((error: unknown) => {
      initialAdminSeed = null;
      throw error;
    });
  }
  return initialAdminSeed;
}

function toSession(row: SessionRow): Session {
  return {
    token: row.token,
    userId: row.user_id,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

function toPublicUser(user: UserRecord): User {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/** Create a random, database-backed persistent session. */
export async function createSession(userId: number): Promise<Session> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const rows = await query<SessionRow>(
    `INSERT INTO sessions (token, user_id, expires_at)
     VALUES ($1, $2, $3)
     RETURNING token, user_id, expires_at, created_at`,
    [token, userId, expiresAt],
  );
  if (!rows[0]) throw new Error("Unable to create session");
  return toSession(rows[0]);
}

/** Set the HTTP-only cookie used by all password and OAuth sign-in flows. */
export async function setSessionCookie(session: Session): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set({
    name: SESSION_COOKIE_NAME,
    value: session.token,
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookies(),
    path: "/",
    expires: session.expiresAt,
  });
}

export function createOAuthState(): string {
  return randomBytes(32).toString("base64url");
}

export async function setOAuthStateCookie(
  provider: OAuthProvider,
  state: string,
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set({
    name: `${OAUTH_STATE_COOKIE_PREFIX}:${provider}`,
    value: state,
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookies(),
    path: "/",
    maxAge: 10 * 60,
  });
}

export async function validateOAuthState(
  provider: OAuthProvider,
  state: string | null | undefined,
): Promise<void> {
  const cookieStore = await cookies();
  const name = `${OAUTH_STATE_COOKIE_PREFIX}:${provider}`;
  const expected = cookieStore.get(name)?.value;
  if (!state || !expected || expected !== state) {
    throw new AuthError("Invalid or expired OAuth state", 401);
  }
  cookieStore.delete(name);
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookies(),
    path: "/",
    expires: new Date(0),
    maxAge: 0,
  });
}

async function getSessionUser(token: string): Promise<User | null> {
  const rows = await query<UserRow>(
    `SELECT u.id, u.email, u.password_hash, u.role, u.created_at, u.updated_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND s.expires_at > NOW()
     LIMIT 1`,
    [token],
  );
  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getSessionUserFromRequest(): Promise<User | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return token ? getSessionUser(token) : null;
}

async function getBearerToken(): Promise<string | null> {
  const headerStore = await headers();
  const authorization = headerStore.get("authorization");
  if (!authorization) return null;
  const match = /^\s*Bearer\s+(\S+)\s*$/i.exec(authorization);
  return match?.[1] ?? null;
}

export async function getCurrentUser(): Promise<User | null> {
  await ensureInitialAdmin();
  const sessionUser = await getSessionUserFromRequest();
  if (sessionUser) return sessionUser;

  const bearerToken = await getBearerToken();
  return bearerToken ? authenticateApiKey(bearerToken) : null;
}

export async function requireSessionUser(): Promise<User> {
  await ensureInitialAdmin();
  const user = await getSessionUserFromRequest();
  if (!user) throw new AuthError("Authentication required", 401);
  return user;
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Authentication required", 401);
  return user;
}

export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (user.role !== "admin") throw new AuthError("Administrator access required", 403);
  return user;
}

export async function getOAuthAuthorizationUrl(
  provider: OAuthProvider,
  state?: string,
  redirectUri?: string,
): Promise<string> {
  const config = await getOAuthConfig(provider, redirectUri);
  if (!config) throw new Error(`OAuth provider ${provider} is not configured`);

  const url = new URL(AUTHORIZATION_ENDPOINTS[provider]);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPES[provider]);
  if (state) url.searchParams.set("state", state);

  if (provider === "google") url.searchParams.set("access_type", "offline");
  if (provider === "discord") url.searchParams.set("prompt", "consent");
  if (provider === "github") url.searchParams.set("allow_signup", "true");
  return url.toString();
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function normalizeOAuthProfile(
  provider: OAuthProvider,
  raw: Record<string, unknown>,
): OAuthProfile {
  let subject: string | null = null;
  let email: string | null = null;
  let emailVerified = false;
  let name: string | null = null;
  let avatarUrl: string | null = null;

  if (provider === "google") {
    subject = stringValue(raw.sub);
    email = stringValue(raw.email);
    emailVerified = raw.email_verified === true;
    name = stringValue(raw.name);
    avatarUrl = stringValue(raw.picture);
  } else if (provider === "discord") {
    subject = stringValue(raw.id);
    email = stringValue(raw.email);
    emailVerified = raw.verified === true;
    name = stringValue(raw.global_name) || stringValue(raw.username);
    const avatar = stringValue(raw.avatar);
    avatarUrl = avatar && subject
      ? `https://cdn.discordapp.com/avatars/${subject}/${avatar}.png?size=256`
      : null;
  } else {
    subject = raw.id === undefined || raw.id === null ? null : String(raw.id);
    email = stringValue(raw.email);
    name = stringValue(raw.name) || stringValue(raw.login);
    avatarUrl = stringValue(raw.avatar_url);

    const emails = Array.isArray(raw.emails) ? raw.emails : [];
    const emailEntries = emails.map(asRecord);
    const primaryEmail =
      emailEntries.find((entry) => entry.primary === true && entry.verified === true) ||
      emailEntries.find((entry) => entry.verified === true);
    if (primaryEmail) {
      email = stringValue(primaryEmail.email);
      emailVerified = primaryEmail.verified === true;
    }
  }

  if (!subject) throw new Error(`OAuth provider ${provider} did not return a subject ID`);
  return { provider, subject, email, emailVerified, name, avatarUrl, raw };
}

/** Exchange an authorization code and normalize the provider's profile payload. */
export async function exchangeOAuthCode(
  provider: OAuthProvider,
  code: string,
  redirectUri?: string,
): Promise<OAuthProfile> {
  if (!code) throw new Error("OAuth authorization code is required");
  const config = await getOAuthConfig(provider, redirectUri);
  if (!config) throw new Error(`OAuth provider ${provider} is not configured`);

  const tokenResponse = await fetch(TOKEN_ENDPOINTS[provider], {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: config.redirectUri,
    }),
    cache: "no-store",
  });
  const tokens = asRecord(await readJson(tokenResponse));
  const accessToken = stringValue(tokens.access_token);
  if (!tokenResponse.ok || !accessToken) {
    const detail = stringValue(tokens.error_description) || stringValue(tokens.error);
    throw new Error(`OAuth token exchange failed for ${provider}${detail ? `: ${detail}` : ""}`);
  }

  let profileResponse: Response;
  if (provider === "google") {
    profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
  } else if (provider === "discord") {
    profileResponse = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
  } else {
    profileResponse = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": "KewTube",
      },
      cache: "no-store",
    });
  }

  if (!profileResponse.ok) {
    throw new Error(`OAuth profile request failed for ${provider} (${profileResponse.status})`);
  }
  const raw = asRecord(await readJson(profileResponse));
  const expiresIn = Number(tokens.expires_in);
  const rawWithTokens = {
    ...raw,
    kewtubeOAuth: {
      accessToken,
      refreshToken: stringValue(tokens.refresh_token),
      expiresAt: Number.isFinite(expiresIn) && expiresIn > 0
        ? new Date(Date.now() + expiresIn * 1000).toISOString()
        : null,
    },
  };

  if (provider === "github") {
    // GitHub's public profile email can be null; use its verified email list.
    let emails: unknown[] = [];
    try {
      const emailsResponse = await fetch("https://api.github.com/user/emails", {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${accessToken}`,
          "User-Agent": "KewTube",
        },
        cache: "no-store",
      });
      if (emailsResponse.ok) {
        const value = await readJson(emailsResponse);
        if (Array.isArray(value)) emails = value;
      }
    } catch {
      // A public profile can still be used when the email-list request fails.
    }
    return normalizeOAuthProfile(provider, { ...rawWithTokens, emails });
  }

  return normalizeOAuthProfile(provider, rawWithTokens);
}

/** Complete an OAuth callback using the same session cookie as password login. */
export async function signInWithOAuth(
  provider: OAuthProvider,
  code: string,
  redirectUri?: string,
): Promise<{ user: User; session: Session }> {
  await ensureInitialAdmin();
  const profile = await exchangeOAuthCode(provider, code, redirectUri);
  const user = await findOrCreateOAuthUser(profile);
  const session = await createSession(user.id);
  await setSessionCookie(session);
  return { user, session };
}

/** Email/password counterpart to signInWithOAuth. */
export async function signInWithPassword(
  email: string,
  password: string,
): Promise<{ user: User; session: Session }> {
  await ensureInitialAdmin();
  const record = await getUserByEmail(email);
  if (!record || !(await verifyPassword(password, record.passwordHash))) {
    throw new AuthError("Invalid email or password", 401);
  }

  const session = await createSession(record.id);
  await setSessionCookie(session);
  return { user: toPublicUser(record), session };
}

// Google-specific convenience helpers for the later Google auth routes.
export async function getGoogleAuthorizationUrl(state?: string): Promise<string> {
  return getOAuthAuthorizationUrl("google", state);
}

export async function exchangeGoogleCode(code: string): Promise<OAuthProfile> {
  return exchangeOAuthCode("google", code);
}

export async function signInWithGoogle(
  code: string,
): Promise<{ user: User; session: Session }> {
  return signInWithOAuth("google", code);
}
