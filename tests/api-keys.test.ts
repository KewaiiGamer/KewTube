import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/db", () => ({ query: vi.fn() }));

import { query } from "../src/lib/db";
import {
  authenticateApiKey,
  createApiKey,
  listApiKeys,
  revokeApiKey,
} from "../src/lib/api-keys";
import { middleware } from "../src/middleware";

const queryMock = vi.mocked(query);
const createdAt = new Date("2026-01-01T00:00:00Z");
const userRow = {
  id: 7,
  email: "member@example.com",
  password_hash: null,
  role: "member" as const,
  created_at: createdAt,
  updated_at: createdAt,
};
const keyRow = {
  id: 4,
  user_id: 7,
  name: "Automation",
  key_prefix: "kt_123456789",
  token_hash: "stored-hash",
  created_at: createdAt,
  last_used_at: null,
  revoked_at: null,
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("API key service", () => {
  it("stores a hash and returns the raw token only at creation", async () => {
    queryMock.mockResolvedValue([keyRow]);
    const result = await createApiKey(7, "Automation");

    expect(result.token).toMatch(/^kt_/);
    expect(result).not.toHaveProperty("tokenHash");
    const [sql, params] = queryMock.mock.calls[0];
    expect(sql).toContain("INSERT INTO api_keys");
    expect(params?.[0]).toBe(7);
    expect(params?.[2]).toMatch(/^[a-f0-9]{64}$/);
    expect(params?.[2]).not.toBe(result.token);
  });

  it("lists active keys without exposing token hashes", async () => {
    queryMock.mockResolvedValue([keyRow]);
    const keys = await listApiKeys(7);

    expect(keys).toEqual([{
      id: 4,
      userId: 7,
      name: "Automation",
      keyPrefix: "kt_123456789",
      createdAt,
      lastUsedAt: null,
    }]);
    expect(keys[0]).not.toHaveProperty("tokenHash");
    expect(queryMock.mock.calls[0][1]).toEqual([7]);
  });

  it("revokes only a key owned by the authenticated user", async () => {
    queryMock.mockResolvedValueOnce([{ id: 4 }]);
    expect(await revokeApiKey(4, 7)).toBe(true);
    expect(queryMock.mock.calls[0][1]).toEqual([4, 7]);

    queryMock.mockResolvedValueOnce([]);
    expect(await revokeApiKey(4, 8)).toBe(false);
  });

  it("authenticates an active token and throttles last-used updates", async () => {
    queryMock.mockResolvedValue([userRow]);
    const user = await authenticateApiKey("kt_secret");

    expect(user).toMatchObject({ id: 7, email: "member@example.com", role: "member" });
    const [sql, params] = queryMock.mock.calls[0];
    expect(sql).toContain("UPDATE api_keys SET last_used_at = NOW()");
    expect(sql).toContain("INTERVAL '1 minute'");
    expect(sql).toContain("revoked_at IS NULL");
    expect(params?.[0]).toMatch(/^[a-f0-9]{64}$/);
  });

  it("rejects an unknown or revoked token", async () => {
    queryMock.mockResolvedValue([]);
    expect(await authenticateApiKey("kt_missing")).toBeNull();
  });
});

describe("API key middleware", () => {
  it("allows a bearer API request without a session cookie", () => {
    const response = middleware(new NextRequest("http://localhost/api/videos", {
      headers: { Authorization: "Bearer kt_test" },
    }));
    expect(response.status).not.toBe(401);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("still rejects an API request without credentials", async () => {
    const response = middleware(new NextRequest("http://localhost/api/videos"));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Authentication required" });
  });
});
