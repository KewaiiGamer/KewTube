import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getPatchNotes } from "../src/lib/github";

const savedToken = process.env.GITHUB_TOKEN;

beforeEach(() => {
  vi.restoreAllMocks();
  delete process.env.GITHUB_TOKEN;
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (savedToken === undefined) delete process.env.GITHUB_TOKEN;
  else process.env.GITHUB_TOKEN = savedToken;
});

describe("GitHub patch notes", () => {
  it("maps commits to dated patch notes with feature screenshots", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([{
      sha: "abc123",
      html_url: "https://github.com/KewaiiGamer/KewTube/commit/abc123",
      commit: {
        message: "feat: add API keys",
        author: { date: "2026-12-20T10:00:00Z" },
      },
    }]), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const notes = await getPatchNotes();
    expect(notes[0]).toMatchObject({
      id: "abc123",
      type: "feature",
      title: "feat: add API keys",
      screenshot: "api-keys",
      createdAt: "2026-12-20T10:00:00Z",
    });
    expect(fetchMock.mock.calls[0][1]?.headers.Authorization).toBeUndefined();
  });

  it("uses GITHUB_TOKEN and reports GitHub errors", async () => {
    process.env.GITHUB_TOKEN = "test-token";
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPatchNotes()).rejects.toThrow("GitHub patch notes request failed (500)");
    expect(fetchMock.mock.calls[0][1]?.headers.Authorization).toBe("Bearer test-token");
  });
});
