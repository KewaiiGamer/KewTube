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
      parents: [{}],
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
      title: "Add API keys",
      screenshot: "api-keys",
      createdAt: "2026-12-20T10:00:00Z",
    });
    expect(fetchMock.mock.calls[0][1]?.headers.Authorization).toBeUndefined();
    expect(fetchMock.mock.calls[0][1]?.next).toEqual({ revalidate: 600 });
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("omits merge and chore commits and supports scoped changes", async () => {
    const commits = [
      {
        sha: "merge",
        parents: [{}, {}],
        html_url: "https://github.com/example/merge",
        commit: { message: "Merge pull request #3", author: { date: "2026-12-20T10:00:00Z" } },
      },
      {
        sha: "chore",
        parents: [{}],
        html_url: "https://github.com/example/chore",
        commit: { message: "chore: merge latest main", author: { date: "2026-12-20T10:00:00Z" } },
      },
      {
        sha: "scope",
        parents: [{}],
        html_url: "https://github.com/example/scope",
        commit: { message: "fix(api): improve downloads", author: { date: "2026-12-20T10:00:00Z" } },
      },
    ];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(commits), { status: 200 })));

    const notes = await getPatchNotes();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ id: "scope", type: "fix", title: "Improve downloads", screenshot: "downloads" });
  });

  it("uses GITHUB_TOKEN and reports GitHub errors", async () => {
    process.env.GITHUB_TOKEN = "test-token";
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPatchNotes()).rejects.toThrow("GitHub patch notes request failed (403)");
    expect(fetchMock.mock.calls[0][1]?.headers.Authorization).toBe("Bearer test-token");
  });
});
