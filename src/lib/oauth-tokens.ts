import "server-only";

import { query } from "./db";
import type { OAuthProvider, UserIdentityRow } from "./types";

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

/** Read the Google access token saved during OAuth login, if it is still valid. */
export async function getOAuthAccessToken(
  userId: number,
  provider: OAuthProvider = "google",
): Promise<string | null> {
  const rows = await query<UserIdentityRow>(
    "SELECT profile FROM user_identities WHERE user_id = $1 AND provider = $2 LIMIT 1",
    [userId, provider],
  );
  const profile = asRecord(rows[0]?.profile);
  const tokens = asRecord(profile.kewtubeOAuth);
  const accessToken = typeof tokens.accessToken === "string" ? tokens.accessToken : null;
  const expiresAt = typeof tokens.expiresAt === "string" ? tokens.expiresAt : null;
  if (!accessToken || (expiresAt && new Date(expiresAt).getTime() <= Date.now())) return null;
  return accessToken;
}
