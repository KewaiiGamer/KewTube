import "server-only";

import { query, withTransaction } from "./db";
import type {
  AppSettingsRow,
  OAuthConfig,
  OAuthProvider,
  OAuthSettingsInput,
  OAuthSettingsStatus,
} from "./types";

export const OAUTH_PROVIDERS: readonly OAuthProvider[] = ["google", "discord", "github"];

const OAUTH_ENV = {
  google: { clientId: "GOOGLE_CLIENT_ID", clientSecret: "GOOGLE_CLIENT_SECRET", redirectUri: "GOOGLE_REDIRECT_URI" },
  discord: { clientId: "DISCORD_CLIENT_ID", clientSecret: "DISCORD_CLIENT_SECRET", redirectUri: "DISCORD_REDIRECT_URI" },
  github: { clientId: "GITHUB_CLIENT_ID", clientSecret: "GITHUB_CLIENT_SECRET", redirectUri: "GITHUB_REDIRECT_URI" },
} as const;

function settingsKey(provider: OAuthProvider): string {
  return `oauth:${provider}`;
}

function defaultRedirectUri(provider: OAuthProvider): string {
  const baseUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return new URL(`/api/auth/${provider}/callback`, baseUrl).toString();
}

function environmentConfig(provider: OAuthProvider, redirectUri?: string): OAuthConfig | null {
  const env = OAUTH_ENV[provider];
  const clientId = process.env[env.clientId]?.trim();
  const clientSecret = process.env[env.clientSecret]?.trim();
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    redirectUri: redirectUri || process.env[env.redirectUri]?.trim() || defaultRedirectUri(provider),
  };
}

function storedConfig(value: unknown): OAuthConfig {
  const record = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  const stringField = (key: string): string => typeof record[key] === "string" ? record[key] as string : "";
  return {
    clientId: stringField("clientId"),
    clientSecret: stringField("clientSecret"),
    redirectUri: stringField("redirectUri"),
  };
}

async function storedOAuthConfig(provider: OAuthProvider): Promise<OAuthConfig | null> {
  if (!process.env.DATABASE_URL) return null;
  const rows = await query<AppSettingsRow>(
    "SELECT value FROM app_settings WHERE key = $1 LIMIT 1",
    [settingsKey(provider)],
  );
  return rows[0] ? storedConfig(rows[0].value) : null;
}

/** Admin-saved settings take priority over environment defaults. */
export async function getOAuthConfig(
  provider: OAuthProvider,
  redirectUri?: string,
): Promise<OAuthConfig | null> {
  const stored = await storedOAuthConfig(provider);
  if (stored) {
    if (!stored.clientId || !stored.clientSecret) return null;
    return {
      ...stored,
      redirectUri: stored.redirectUri || redirectUri || defaultRedirectUri(provider),
    };
  }
  return environmentConfig(provider, redirectUri);
}

export async function getConfiguredOAuthProviders(): Promise<OAuthProvider[]> {
  const configs = await Promise.all(OAUTH_PROVIDERS.map(async (provider) => ({
    provider,
    config: await getOAuthConfig(provider),
  })));
  return configs.filter((entry) => entry.config !== null).map((entry) => entry.provider);
}

export function toOAuthSettingsStatus(config: OAuthConfig | null): OAuthSettingsStatus {
  return {
    configured: Boolean(config?.clientId && config?.clientSecret),
    clientId: config?.clientId ?? "",
    redirectUri: config?.redirectUri ?? "",
    hasClientSecret: Boolean(config?.clientSecret),
  };
}

export async function getOAuthSettingsStatus(): Promise<Record<OAuthProvider, OAuthSettingsStatus>> {
  const entries = await Promise.all(OAUTH_PROVIDERS.map(async (provider) => [
    provider,
    toOAuthSettingsStatus(await getOAuthConfig(provider)),
  ] as const));
  return Object.fromEntries(entries) as Record<OAuthProvider, OAuthSettingsStatus>;
}

export async function saveOAuthSettings(
  provider: OAuthProvider,
  input: OAuthSettingsInput,
): Promise<OAuthConfig> {
  const current = await storedOAuthConfig(provider) ?? environmentConfig(provider) ?? {
    clientId: "",
    clientSecret: "",
    redirectUri: "",
  };
  const settings: OAuthConfig = {
    clientId: input.clientId !== undefined ? input.clientId.trim() : current.clientId,
    // An empty secret keeps the saved secret, matching the FilePot form behavior.
    clientSecret: input.clientSecret ? input.clientSecret : current.clientSecret,
    redirectUri: input.redirectUri !== undefined ? input.redirectUri.trim() : current.redirectUri,
  };
  return withTransaction(async (tx) => {
    await tx("SELECT pg_advisory_xact_lock(hashtext($1))", [settingsKey(provider)]);
    await tx(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [settingsKey(provider), JSON.stringify(settings)],
    );
    return settings;
  });
}
