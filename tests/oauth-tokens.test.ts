import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/db", () => ({ query: vi.fn() }));

import { query } from "../src/lib/db";
import { getOAuthAccessToken } from "../src/lib/oauth-tokens";

const queryMock = vi.mocked(query);

beforeEach(() => {
  vi.clearAllMocks();
  process.env.DATABASE_URL = "postgresql://test/kewtube";
});

describe("getOAuthAccessToken", () => {
  it("returns a valid Google token saved during OAuth login", async () => {
    queryMock.mockResolvedValue([{ profile: { kewtubeOAuth: { accessToken: "google-token", expiresAt: new Date(Date.now() + 60_000).toISOString() } } }] as any);
    await expect(getOAuthAccessToken(7, "google")).resolves.toBe("google-token");
  });

  it("returns null for an expired token", async () => {
    queryMock.mockResolvedValue([{ profile: { kewtubeOAuth: { accessToken: "google-token", expiresAt: new Date(Date.now() - 60_000).toISOString() } } }] as any);
    await expect(getOAuthAccessToken(7, "google")).resolves.toBeNull();
  });
});
