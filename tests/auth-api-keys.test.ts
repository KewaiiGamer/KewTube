import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("../src/lib/db", () => ({ query: vi.fn() }));
vi.mock("../src/lib/api-keys", () => ({ authenticateApiKey: vi.fn() }));
vi.mock("../src/lib/users", () => ({
  findOrCreateOAuthUser: vi.fn(),
  getUserByEmail: vi.fn(),
  hashPassword: vi.fn(),
  seedInitialAdmin: vi.fn(),
  verifyPassword: vi.fn(),
}));
vi.mock("../src/lib/oauth-settings", () => ({
  getConfiguredOAuthProviders: vi.fn(),
  getOAuthConfig: vi.fn(),
}));

import { cookies, headers } from "next/headers";
import { authenticateApiKey } from "../src/lib/api-keys";
import { getCurrentUser, requireSessionUser } from "../src/lib/auth";
import { GET as getAdminUsers } from "../src/app/api/admin/users/route";
import { query } from "../src/lib/db";
import { seedInitialAdmin } from "../src/lib/users";

const cookiesMock = vi.mocked(cookies);
const headersMock = vi.mocked(headers);
const authenticateApiKeyMock = vi.mocked(authenticateApiKey);
const queryMock = vi.mocked(query);
const seedInitialAdminMock = vi.mocked(seedInitialAdmin);
const member = {
  id: 1,
  email: "member@example.com",
  role: "member" as const,
  createdAt: new Date(),
  updatedAt: new Date(),
};

beforeEach(() => {
  vi.resetAllMocks();
  seedInitialAdminMock.mockResolvedValue(null);
  cookiesMock.mockResolvedValue({ get: vi.fn() } as any);
  headersMock.mockResolvedValue({ get: vi.fn() } as any);
});

describe("API key authentication", () => {
  it("authenticates a bearer token when no session cookie exists", async () => {
    const headerGet = vi.fn((name: string) => name === "authorization" ? "Bearer kt_test" : null);
    headersMock.mockResolvedValue({ get: headerGet } as any);
    authenticateApiKeyMock.mockResolvedValue(member);

    expect(await getCurrentUser()).toEqual(member);
    expect(authenticateApiKeyMock).toHaveBeenCalledWith("kt_test");
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("keeps a valid session cookie ahead of bearer authentication", async () => {
    const cookieGet = vi.fn(() => ({ value: "session-token" }));
    cookiesMock.mockResolvedValue({ get: cookieGet } as any);
    queryMock.mockResolvedValue([{
      id: member.id,
      email: member.email,
      password_hash: null,
      role: member.role,
      created_at: member.createdAt,
      updated_at: member.updatedAt,
    }]);

    expect(await getCurrentUser()).toMatchObject({ id: member.id, email: member.email });
    expect(authenticateApiKeyMock).not.toHaveBeenCalled();
    expect(headersMock).not.toHaveBeenCalled();
  });

  it("rejects bearer-only requests for session-only authentication", async () => {
    const headerGet = vi.fn((name: string) => name === "authorization" ? "Bearer kt_test" : null);
    headersMock.mockResolvedValue({ get: headerGet } as any);

    await expect(requireSessionUser()).rejects.toMatchObject({ name: "AuthError", status: 401 });
    expect(authenticateApiKeyMock).not.toHaveBeenCalled();
  });

  it("returns 403 for a member bearer key on an admin route", async () => {
    const headerGet = vi.fn((name: string) => name === "authorization" ? "Bearer kt_test" : null);
    headersMock.mockResolvedValue({ get: headerGet } as any);
    authenticateApiKeyMock.mockResolvedValue(member);

    const response = await getAdminUsers();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Administrator access required" });
    expect(authenticateApiKeyMock).toHaveBeenCalledWith("kt_test");
  });

  it("falls back to a bearer token when the session is invalid", async () => {
    const cookieGet = vi.fn(() => ({ value: "expired-session" }));
    cookiesMock.mockResolvedValue({ get: cookieGet } as any);
    queryMock.mockResolvedValue([]);
    const headerGet = vi.fn((name: string) => name === "authorization" ? "Bearer kt_test" : null);
    headersMock.mockResolvedValue({ get: headerGet } as any);
    authenticateApiKeyMock.mockResolvedValue(member);

    expect(await getCurrentUser()).toEqual(member);
    expect(authenticateApiKeyMock).toHaveBeenCalledWith("kt_test");
  });
});
