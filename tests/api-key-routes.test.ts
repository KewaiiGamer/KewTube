import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/auth", () => ({ requireSessionUser: vi.fn(), requireUser: vi.fn() }));
vi.mock("../src/lib/api-keys", () => ({
  createApiKey: vi.fn(),
  listApiKeys: vi.fn(),
  revokeApiKey: vi.fn(),
}));

import { requireSessionUser, requireUser } from "../src/lib/auth";
import { createApiKey, listApiKeys, revokeApiKey } from "../src/lib/api-keys";
import { GET as listKeys, POST as createKey } from "../src/app/api/api-keys/route";
import { DELETE as revokeKey } from "../src/app/api/api-keys/[id]/route";

const requireSessionUserMock = vi.mocked(requireSessionUser);
const requireUserMock = vi.mocked(requireUser);
const createApiKeyMock = vi.mocked(createApiKey);
const listApiKeysMock = vi.mocked(listApiKeys);
const revokeApiKeyMock = vi.mocked(revokeApiKey);
const member = {
  id: 1,
  email: "member@example.com",
  role: "member" as const,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function postJson(body: unknown): Request {
  return new Request("http://localhost/api/api-keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function context(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.resetAllMocks();
  requireSessionUserMock.mockResolvedValue(member);
});

describe("API key routes", () => {
  it("rejects every key-management route without a session", async () => {
    requireSessionUserMock.mockRejectedValue(Object.assign(new Error("Authentication required"), {
      name: "AuthError",
      status: 401,
    }));
    const responses = await Promise.all([
      listKeys(),
      createKey(postJson({ name: "Automation" })),
      revokeKey(new Request("http://localhost/api/api-keys/4", { method: "DELETE" }), context("4")),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Authentication required" });
    }
    expect(requireUserMock).not.toHaveBeenCalled();
    expect(createApiKeyMock).not.toHaveBeenCalled();
    expect(revokeApiKeyMock).not.toHaveBeenCalled();
  });

  it("creates a key for the authenticated user and returns its token once", async () => {
    createApiKeyMock.mockResolvedValue({
      id: 4,
      userId: 1,
      name: "Automation",
      keyPrefix: "kt_123456789",
      createdAt: new Date(),
      lastUsedAt: null,
      token: "kt_secret",
    });
    const response = await createKey(postJson({ name: "Automation" }));

    expect(response.status).toBe(201);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ apiKey: { token: "kt_secret", name: "Automation" } });
    expect(createApiKeyMock).toHaveBeenCalledWith(1, "Automation");
  });

  it("lists keys and validates the creation name", async () => {
    listApiKeysMock.mockResolvedValue([{
      id: 4,
      userId: 1,
      name: "Automation",
      keyPrefix: "kt_123456789",
      createdAt: new Date(),
      lastUsedAt: null,
    }]);
    const listed = await listKeys();
    expect(listed.status).toBe(200);
    expect(await listed.json()).toMatchObject({ apiKeys: [{ id: 4, name: "Automation" }] });

    const invalid = await createKey(postJson({ name: "   " }));
    expect(invalid.status).toBe(400);
    expect(createApiKeyMock).not.toHaveBeenCalled();
  });

  it("revokes an owned key and returns 404 for a missing key", async () => {
    revokeApiKeyMock.mockResolvedValueOnce(true);
    const revoked = await revokeKey(new Request("http://localhost/api/api-keys/4", {
      method: "DELETE",
    }), context("4"));
    expect(revoked.status).toBe(200);
    expect(revokeApiKeyMock).toHaveBeenCalledWith(4, 1);

    revokeApiKeyMock.mockResolvedValueOnce(false);
    const missing = await revokeKey(new Request("http://localhost/api/api-keys/4", {
      method: "DELETE",
    }), context("4"));
    expect(missing.status).toBe(404);
  });
});
