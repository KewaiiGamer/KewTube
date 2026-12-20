import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { RedirectSignal } = vi.hoisted(() => {
  class RedirectSignal extends Error {
    constructor(public readonly url: string) {
      super(`redirect to ${url}`);
    }
  }
  return { RedirectSignal };
});

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new RedirectSignal(url);
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../src/lib/auth", () => {
  class AuthError extends Error {
    constructor(message: string, public readonly status: 401 | 403) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireSessionUser: vi.fn(), requireUser: vi.fn() };
});
vi.mock("../src/lib/backups", () => ({
  importVideoBackup: vi.fn(),
  importChannelBackup: vi.fn(),
  refreshChannelBackup: vi.fn(),
}));
vi.mock("../src/components/server-content", () => ({ listSavedVideos: vi.fn(async () => []) }));

import { AuthError, requireSessionUser, requireUser } from "../src/lib/auth";
import { importChannelBackup, importVideoBackup, refreshChannelBackup } from "../src/lib/backups";
import { listSavedVideos } from "../src/components/server-content";
import { importUrlAction, saveVideoAction, syncChannelAction } from "../src/components/actions";
import { initialActionState } from "../src/components/action-types";
import { requirePageAdmin, requirePageUser } from "../src/lib/page-auth";
import { proxy } from "../src/proxy";
import HomePage from "../src/app/page";

const requireSessionUserMock = vi.mocked(requireSessionUser);
const requireUserMock = vi.mocked(requireUser);

const member = {
  id: 2,
  email: "member@example.com",
  role: "member" as const,
  createdAt: new Date("2026-12-20T00:00:00Z"),
  updatedAt: new Date("2026-12-20T00:00:00Z"),
};

async function redirectTarget(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof RedirectSignal) return error.url;
    throw error;
  }
  throw new Error("Expected a redirect");
}

function formData(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("proxy", () => {
  it("lets public paths through without a session cookie", () => {
    for (const path of ["/login", "/register", "/api/health", "/api/auth/google/start"]) {
      const response = proxy(new NextRequest(`http://localhost:3000${path}`));
      expect(response.headers.get("x-middleware-next"), path).toBe("1");
    }
  });

  it("answers 401 for API routes and redirects pages when the cookie is missing", async () => {
    const api = proxy(new NextRequest("http://localhost:3000/api/videos"));
    expect(api.status).toBe(401);
    await expect(api.json()).resolves.toEqual({ error: "Authentication required" });

    const page = proxy(new NextRequest("http://localhost:3000/search?q=cats"));
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toBe("http://localhost:3000/login?next=%2Fsearch%3Fq%3Dcats");
  });

  it("passes requests that carry a session cookie on to the page checks", () => {
    const response = proxy(new NextRequest("http://localhost:3000/library", {
      headers: { cookie: "kewtube_session=any-value" },
    }));
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});

describe("page session checks", () => {
  it("redirects to sign-in when the cookie does not match a valid session", async () => {
    requireSessionUserMock.mockRejectedValue(new AuthError("Authentication required", 401));
    await expect(redirectTarget(requirePageUser("/watch/abc"))).resolves.toBe("/login?next=%2Fwatch%2Fabc");
  });

  it("returns the signed-in user and keeps members out of admin pages", async () => {
    requireSessionUserMock.mockResolvedValue(member);
    await expect(requirePageUser("/library")).resolves.toEqual(member);
    await expect(redirectTarget(requirePageAdmin("/admin"))).resolves.toBe("/?error=admin_required");

    requireSessionUserMock.mockResolvedValue({ ...member, role: "admin" });
    await expect(requirePageAdmin("/admin")).resolves.toMatchObject({ role: "admin" });
  });

  it("does not read saved videos for a forged or expired session", async () => {
    requireSessionUserMock.mockRejectedValue(new AuthError("Authentication required", 401));
    await expect(redirectTarget(HomePage())).resolves.toBe("/login?next=%2F");
    expect(listSavedVideos).not.toHaveBeenCalled();

    requireSessionUserMock.mockResolvedValue(member);
    await HomePage();
    expect(listSavedVideos).toHaveBeenCalledTimes(1);
  });

  it("guards every page except sign-in and registration", () => {
    const appDirectory = join(__dirname, "../src/app");
    const pages: string[] = [];
    const walk = (directory: string) => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name === "page.tsx") pages.push(path);
      }
    };
    walk(appDirectory);

    const publicPages = new Set(["login/page.tsx", "register/page.tsx"]);
    const unguarded = pages
      .map((path) => relative(appDirectory, path))
      .filter((path) => !publicPages.has(path))
      .filter((path) => !/requirePage(User|Admin)\(/.test(readFileSync(join(appDirectory, path), "utf8")));
    expect(pages.length).toBeGreaterThanOrEqual(8);
    expect(unguarded).toEqual([]);
  });
});

describe("server action session checks", () => {
  it("refuses imports, saves, and syncs without a valid session", async () => {
    requireUserMock.mockRejectedValue(new AuthError("Authentication required", 401));
    const expired = { status: "error", message: "Your session has expired. Sign in again to continue." };

    await expect(importUrlAction(initialActionState, formData({ url: "https://youtu.be/dQw4w9WgXcQ" })))
      .resolves.toEqual(expired);
    await expect(saveVideoAction(initialActionState, formData({ videoId: "dQw4w9WgXcQ" })))
      .resolves.toEqual(expired);
    await expect(syncChannelAction(initialActionState, formData({ channelId: "UC123" })))
      .resolves.toEqual(expired);

    expect(importVideoBackup).not.toHaveBeenCalled();
    expect(importChannelBackup).not.toHaveBeenCalled();
    expect(refreshChannelBackup).not.toHaveBeenCalled();
  });

  it("runs the action for a valid session", async () => {
    requireUserMock.mockResolvedValue(member);
    vi.mocked(refreshChannelBackup).mockResolvedValue({
      jobId: 1,
      status: "completed",
      channelId: "UC123",
      videoId: null,
      channel: null,
      video: null,
      videos: [],
      errors: [],
      error: null,
    });

    await expect(syncChannelAction(initialActionState, formData({ channelId: "UC123" })))
      .resolves.toEqual({ status: "success", message: "All channel videos synced" });
    expect(refreshChannelBackup).toHaveBeenCalledWith("UC123", { downloadMedia: false });
  });
});
