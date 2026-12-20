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

/** The callback URL used when no explicit redirect URI is configured. */
export function defaultRedirectUri(provider: OAuthProvider): string {
  const baseUrl = process.env.APP_URL?.trim() || "http://localhost:3000";
  return new URL(`/api/auth/${provider}/callback`, baseUrl).toString();
}

/**
 * Explicit settings only. An empty redirectUri means "automatic": it is
 * resolved from APP_URL when the configuration is used, never stored.
 */
function environmentSettings(provider: OAuthProvider): OAuthConfig | null {
  const env = OAUTH_ENV[provider];
  const clientId = process.env[env.clientId]?.trim();
  const clientSecret = process.env[env.clientSecret]?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, redirectUri: process.env[env.redirectUri]?.trim() ?? "" };
}

function storedSettings(provider: OAuthProvider, value: unknown): OAuthConfig {
  const record = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  const stringField = (key: string): string => typeof record[key] === "string" ? record[key] as string : "";
  const redirectUri = stringField("redirectUri");
  // Older dashboards saved the automatic localhost URL explicitly. Treat that
  // legacy value as automatic so future APP_URL changes take effect.
  const legacyDefaults = new Set([
    `http://localhost:3000/api/auth/${provider}/callback`,
    `http://0.0.0.0:3000/api/auth/${provider}/callback`,
  ]);
  return {
    clientId: stringField("clientId"),
    clientSecret: stringField("clientSecret"),
    redirectUri: legacyDefaults.has(redirectUri) ? "" : redirectUri,
  };
}

async function storedOAuthSettings(provider: OAuthProvider): Promise<OAuthConfig | null> {
  if (!process.env.DATABASE_URL) return null;
  const rows = await query<AppSettingsRow>(
    "SELECT value FROM app_settings WHERE key = $1 LIMIT 1",
    [settingsKey(provider)],
  );
  return rows[0] ? storedSettings(provider, rows[0].value) : null;
}

/** A saved dashboard row replaces the provider's environment variables entirely. */
async function configuredOAuthSettings(provider: OAuthProvider): Promise<OAuthConfig | null> {
  return (await storedOAuthSettings(provider)) ?? environmentSettings(provider);
}

/** The configuration used to talk to the provider, with the redirect URI resolved. */
export async function getOAuthConfig(
  provider: OAuthProvider,
  redirectUri?: string,
): Promise<OAuthConfig | null> {
  const settings = await configuredOAuthSettings(provider);
  if (!settings?.clientId || !settings.clientSecret) return null;
  return {
    ...settings,
    redirectUri: settings.redirectUri || redirectUri || defaultRedirectUri(provider),
  };
}

export async function getConfiguredOAuthProviders(): Promise<OAuthProvider[]> {
  const configs = await Promise.all(OAUTH_PROVIDERS.map(async (provider) => ({
    provider,
    config: await getOAuthConfig(provider),
  })));
  return configs.filter((entry) => entry.config !== null).map((entry) => entry.provider);
}

/** Browser-safe status: the explicit redirect URI ("" when automatic), never the secret. */
export function toOAuthSettingsStatus(
  provider: OAuthProvider,
  settings: OAuthConfig | null,
): OAuthSettingsStatus {
  return {
    configured: Boolean(settings?.clientId && settings?.clientSecret),
    clientId: settings?.clientId ?? "",
    redirectUri: settings?.redirectUri ?? "",
    defaultRedirectUri: defaultRedirectUri(provider),
    hasClientSecret: Boolean(settings?.clientSecret),
  };
}

export async function getOAuthSettingsStatus(): Promise<Record<OAuthProvider, OAuthSettingsStatus>> {
  const entries = await Promise.all(OAUTH_PROVIDERS.map(async (provider) => [
    provider,
    toOAuthSettingsStatus(provider, await configuredOAuthSettings(provider)),
  ] as const));
  return Object.fromEntries(entries) as Record<OAuthProvider, OAuthSettingsStatus>;
}

export async function saveOAuthSettings(
  provider: OAuthProvider,
  input: OAuthSettingsInput,
): Promise<OAuthConfig> {
  const current = await storedOAuthSettings(provider) ?? environmentSettings(provider) ?? {
    clientId: "",
    clientSecret: "",
    redirectUri: "",
  };
  const settings: OAuthConfig = {
    clientId: input.clientId !== undefined ? input.clientId.trim() : current.clientId,
    // An empty secret keeps the saved secret, matching the FilePot form behavior.
    clientSecret: input.clientSecret ? input.clientSecret : current.clientSecret,
    // An empty redirect URI is stored as "" so the provider keeps following APP_URL.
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
