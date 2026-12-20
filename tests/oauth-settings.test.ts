import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// An in-memory app_settings table: key -> JSON value.
const settingsTable = vi.hoisted(() => new Map<string, unknown>());

vi.mock("../src/lib/db", () => ({
  query: vi.fn(async (_sql: string, params: unknown[] = []) => {
    const value = settingsTable.get(String(params[0]));
    return value === undefined ? [] : [{ value }];
  }),
  withTransaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
    callback(async (sql: string, params: unknown[] = []) => {
      if (sql.includes("INSERT INTO app_settings")) {
        settingsTable.set(String(params[0]), JSON.parse(String(params[1])));
      }
      return [];
    }),
  ),
}));

import {
  getConfiguredOAuthProviders,
  getOAuthConfig,
  getOAuthSettingsStatus,
  saveOAuthSettings,
} from "../src/lib/oauth-settings";

const ENV_KEYS = [
  "DATABASE_URL",
  "APP_URL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REDIRECT_URI",
] as const;
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

beforeEach(() => {
  settingsTable.clear();
  for (const key of ENV_KEYS) delete process.env[key];
  process.env.DATABASE_URL = "postgresql://test/kewtube";
  process.env.APP_URL = "https://old.example";
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

describe("OAuth redirect URIs", () => {
  it("follows APP_URL for environment-configured providers without an explicit redirect", async () => {
    process.env.GOOGLE_CLIENT_ID = "env-id";
    process.env.GOOGLE_CLIENT_SECRET = "env-secret";
    await expect(getOAuthConfig("google")).resolves.toMatchObject({
      redirectUri: "https://old.example/api/auth/google/callback",
    });

    process.env.APP_URL = "https://new.example";
    await expect(getOAuthConfig("google")).resolves.toMatchObject({
      redirectUri: "https://new.example/api/auth/google/callback",
    });
  });

  it("keeps an empty redirect URI automatic after saving in the dashboard", async () => {
    await saveOAuthSettings("google", { clientId: "id", clientSecret: "secret", redirectUri: "" });
    expect(settingsTable.get("oauth:google")).toEqual({ clientId: "id", clientSecret: "secret", redirectUri: "" });

    process.env.APP_URL = "https://new.example";
    await expect(getOAuthConfig("google")).resolves.toEqual({
      clientId: "id",
      clientSecret: "secret",
      redirectUri: "https://new.example/api/auth/google/callback",
    });
  });

  it("does not pin the computed default when the first save starts from environment values", async () => {
    process.env.GOOGLE_CLIENT_ID = "env-id";
    process.env.GOOGLE_CLIENT_SECRET = "env-secret";

    // The form sends a blank secret to keep the current one.
    await saveOAuthSettings("google", { clientId: "env-id", clientSecret: "", redirectUri: "" });
    expect(settingsTable.get("oauth:google")).toEqual({
      clientId: "env-id",
      clientSecret: "env-secret",
      redirectUri: "",
    });
  });

  it("treats legacy localhost redirect values as automatic", async () => {
    settingsTable.set("oauth:google", {
      clientId: "id",
      clientSecret: "secret",
      redirectUri: "http://localhost:3000/api/auth/google/callback",
    });
    process.env.APP_URL = "https://new.example";
    await expect(getOAuthConfig("google")).resolves.toMatchObject({
      redirectUri: "https://new.example/api/auth/google/callback",
    });
  });

  it("uses an explicit redirect URI and lets a saved row replace the environment", async () => {
    process.env.GOOGLE_CLIENT_ID = "env-id";
    process.env.GOOGLE_CLIENT_SECRET = "env-secret";
    process.env.GOOGLE_REDIRECT_URI = "https://env.example/api/auth/google/callback";
    await expect(getOAuthConfig("google")).resolves.toMatchObject({
      redirectUri: "https://env.example/api/auth/google/callback",
    });

    await saveOAuthSettings("google", {
      clientId: "saved-id",
      clientSecret: "saved-secret",
      redirectUri: "https://pinned.example/oauth/google",
    });
    process.env.APP_URL = "https://new.example";
    await expect(getOAuthConfig("google")).resolves.toEqual({
      clientId: "saved-id",
      clientSecret: "saved-secret",
      redirectUri: "https://pinned.example/oauth/google",
    });
  });

  it("disables a provider saved with an empty client ID even when the environment has values", async () => {
    process.env.GOOGLE_CLIENT_ID = "env-id";
    process.env.GOOGLE_CLIENT_SECRET = "env-secret";
    await saveOAuthSettings("google", { clientId: "", redirectUri: "" });

    await expect(getOAuthConfig("google")).resolves.toBeNull();
    await expect(getConfiguredOAuthProviders()).resolves.toEqual([]);
  });

  it("reports the explicit redirect URI and the automatic one without the secret", async () => {
    await saveOAuthSettings("google", { clientId: "id", clientSecret: "secret", redirectUri: "" });
    const status = await getOAuthSettingsStatus();

    expect(status.google).toEqual({
      configured: true,
      clientId: "id",
      redirectUri: "",
      defaultRedirectUri: "https://old.example/api/auth/google/callback",
      hasClientSecret: true,
    });
    expect(status.github).toMatchObject({ configured: false, redirectUri: "" });
    expect(status.google).not.toHaveProperty("clientSecret");
  });
});
