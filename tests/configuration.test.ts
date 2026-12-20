import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Every SQL statement the fake pool receives, in order.
const executedSql = vi.hoisted(() => [] as string[]);

vi.mock("pg", () => ({
  Pool: class {
    async query(sql: string) {
      executedSql.push(sql);
      return { rows: [] };
    }
  },
}));
vi.mock("bcryptjs", () => ({ default: { hash: vi.fn(async () => "bcrypt-hash"), compare: vi.fn() } }));

import { shouldUseSecureCookies } from "../src/lib/auth";
import { MIN_PASSWORD_LENGTH, initialAdminPasswordProblem } from "../src/lib/password-policy";

const ENV_KEYS = ["COOKIE_SECURE", "APP_URL", "NODE_ENV", "DATABASE_URL", "ADMIN_EMAIL", "ADMIN_PASSWORD"] as const;
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
const env = process.env as Record<string, string | undefined>;

beforeEach(() => {
  for (const key of ENV_KEYS) delete env[key];
  executedSql.length = 0;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete env[key];
    else env[key] = savedEnv[key];
  }
  vi.restoreAllMocks();
});

describe("Secure session cookies", () => {
  it("follows APP_URL when COOKIE_SECURE is unset or empty, as Compose passes it", () => {
    env.APP_URL = "https://tube.example";
    expect(shouldUseSecureCookies()).toBe(true);
    env.COOKIE_SECURE = "";
    expect(shouldUseSecureCookies()).toBe(true);

    env.APP_URL = "http://localhost:3000";
    env.NODE_ENV = "production";
    expect(shouldUseSecureCookies()).toBe(false);
  });

  it("lets COOKIE_SECURE override APP_URL in both directions", () => {
    env.APP_URL = "http://tube.internal";
    env.COOKIE_SECURE = "TRUE";
    expect(shouldUseSecureCookies()).toBe(true);

    env.APP_URL = "https://tube.example";
    env.COOKIE_SECURE = "false";
    expect(shouldUseSecureCookies()).toBe(false);
  });

  it("falls back to NODE_ENV without APP_URL", () => {
    env.NODE_ENV = "production";
    expect(shouldUseSecureCookies()).toBe(true);
    env.NODE_ENV = "development";
    expect(shouldUseSecureCookies()).toBe(false);
  });
});

describe("initial administrator", () => {
  async function initializeDatabase(): Promise<void> {
    vi.resetModules();
    const { ensureDatabase } = await import("../src/lib/db");
    await ensureDatabase();
  }

  const seeded = () => executedSql.some((sql) => sql.includes("INSERT INTO users"));

  beforeEach(() => {
    env.DATABASE_URL = "postgresql://test/kewtube";
    env.ADMIN_EMAIL = "Admin@Example.com";
  });

  it("rejects short passwords and the old example password", () => {
    expect(initialAdminPasswordProblem("x".repeat(MIN_PASSWORD_LENGTH - 1))).toMatch(/at least 8/);
    expect(initialAdminPasswordProblem("change-me-before-first-start")).toMatch(/example value/);
    expect(initialAdminPasswordProblem("a long and private passphrase")).toBeNull();
  });

  it("rejects an admin with the example password and logs why", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    env.ADMIN_PASSWORD = "change-me-before-first-start";

    await expect(initializeDatabase()).rejects.toThrow(/example value/);

    expect(seeded()).toBe(false);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/initial administrator not seeded: .*example value/));
  });

  it("requires admin credentials when no admin exists", async () => {
    env.ADMIN_PASSWORD = "";
    await expect(initializeDatabase()).rejects.toThrow(/ADMIN_EMAIL and ADMIN_PASSWORD/);
    expect(seeded()).toBe(false);
  });

  it("seeds the admin with a strong password", async () => {
    env.ADMIN_PASSWORD = "a long and private passphrase";
    await initializeDatabase();
    expect(seeded()).toBe(true);
  });
});
