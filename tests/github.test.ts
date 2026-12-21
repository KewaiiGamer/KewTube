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
  it("uses merged PR bodies for customer-readable patch notes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([{
      number: 123,
      html_url: "https://github.com/KewaiiGamer/KewTube/pull/123",
      title: "feat: add API keys",
      body: "## Summary\n\n- Add hashed API keys\n\n## Verification\n\n- Tests pass",
      merged_at: "2026-12-20T10:00:00Z",
      closed_at: null,
    }]), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const notes = await getPatchNotes();
    const note = notes.find((item) => item.id === "pr-123");
    expect(note).toMatchObject({
      id: "pr-123",
      type: "feature",
      title: "Add API keys",
      body: "• Add hashed API keys",
      screenshot: "api-keys",
      createdAt: "2026-12-20T10:00:00Z",
    });
    expect(fetchMock.mock.calls[0][0]).toContain("/pulls?state=closed");
    expect(fetchMock.mock.calls[0][1]?.headers.Authorization).toBeUndefined();
    expect(fetchMock.mock.calls[0][1]?.next).toEqual({ revalidate: 600 });
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("omits unmerged, merge, and chore PRs and supports scoped changes", async () => {
    const pulls = [
      { number: 1, html_url: "https://github.com/example/1", title: "Merge pull request #3", body: null, merged_at: null, closed_at: null },
      { number: 2, html_url: "https://github.com/example/2", title: "chore: merge latest main", body: null, merged_at: "2026-12-20T10:00:00Z", closed_at: null },
      { number: 3, html_url: "https://github.com/example/3", title: "fix(api): improve downloads", body: "## Summary\n\n- Improve retry downloads", merged_at: "2026-12-20T10:00:00Z", closed_at: null },
    ];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(pulls), { status: 200 })));

    const notes = await getPatchNotes();
    const prNotes = notes.filter((note) => note.id.startsWith("pr-"));
    expect(prNotes).toHaveLength(1);
    expect(prNotes[0]).toMatchObject({ id: "pr-3", type: "fix", title: "Improve downloads", screenshot: "downloads" });
    expect(prNotes[0].body).toContain("Improve retry downloads");
  });

  it("excludes the known non-PR duplicate", async () => {
    const pulls = [{
      number: 2,
      html_url: "https://github.com/example/2",
      title: "feat: use Google OAuth for YouTube downloads",
      body: "## Summary\n\n- Use Google sign-in for downloads",
      merged_at: "2026-12-20T10:00:00Z",
      closed_at: null,
    }];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(pulls), { status: 200 })));

    const notes = await getPatchNotes();
    expect(notes.some((note) => note.id.startsWith("commit-01512b9"))).toBe(false);
    expect(notes.filter((note) => note.title === "Use Google OAuth for YouTube downloads")).toHaveLength(1);
  });

  it("uses GITHUB_TOKEN and reports GitHub errors", async () => {
    process.env.GITHUB_TOKEN = "test-token";
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getPatchNotes()).rejects.toThrow("GitHub patch notes request failed (403)");
    expect(fetchMock.mock.calls[0][1]?.headers.Authorization).toBe("Bearer test-token");
  });
});
