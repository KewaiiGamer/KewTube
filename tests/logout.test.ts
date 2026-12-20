import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("../src/lib/auth", () => ({
  SESSION_COOKIE_NAME: "kewtube_session",
  clearSessionCookie: vi.fn(),
  shouldUseSecureCookies: vi.fn(() => false),
}));
vi.mock("../src/lib/db", () => ({ query: vi.fn() }));

import { cookies } from "next/headers";
import { GET as logout } from "../src/app/api/auth/logout/route";
import { proxy } from "../src/proxy";

const savedAppUrl = process.env.APP_URL;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(cookies).mockResolvedValue({ get: vi.fn() } as any);
});

afterEach(() => {
  if (savedAppUrl === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = savedAppUrl;
});

describe("public login redirects", () => {
  it("uses APP_URL instead of the container request host when logging out", async () => {
    process.env.APP_URL = "https://tube.example";
    const response = await logout(new NextRequest("https://0.0.0.0:3000/api/auth/logout", {
      headers: { Accept: "text/html" },
    }));

    expect(response.headers.get("location")).toBe("https://tube.example/login");
  });

  it("uses APP_URL for proxy login redirects", () => {
    process.env.APP_URL = "https://tube.example";
    const response = proxy(new NextRequest("https://0.0.0.0:3000/search?q=cats"));

    expect(response.headers.get("location")).toBe("https://tube.example/login?next=%2Fsearch%3Fq%3Dcats");
  });

  it("falls back to the request URL when APP_URL is unset", async () => {
    delete process.env.APP_URL;
    const response = await logout(new NextRequest("http://localhost:3000/api/auth/logout", {
      headers: { Accept: "text/html" },
    }));

    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
  });
});
