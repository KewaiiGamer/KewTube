import { randomBytes } from "node:crypto";

import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import {
  SESSION_COOKIE_NAME,
  getOAuthAuthorizationUrl,
  getOAuthConfig,
  signInWithOAuth,
  shouldUseSecureCookies,
} from "./auth";
import { appUrl } from "./app-url";
import type { OAuthProvider } from "./types";

const OAUTH_PROVIDERS: readonly OAuthProvider[] = ["google", "discord", "github"];
const OAUTH_COOKIE_MAX_AGE = 10 * 60;

export function isOAuthProvider(value: string): value is OAuthProvider {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

function stateCookieName(provider: OAuthProvider): string {
  return `kewtube_oauth_state_${provider}`;
}

function nextCookieName(provider: OAuthProvider): string {
  return `kewtube_oauth_next_${provider}`;
}

function oauthCookieOptions(maxAge = OAUTH_COOKIE_MAX_AGE) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: shouldUseSecureCookies(),
    path: "/",
    maxAge,
  };
}

export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

function oauthRedirect(request: NextRequest, nextPath: string, redirectUri: string): URL {
  try {
    return new URL(nextPath, new URL(redirectUri).origin);
  } catch {
    return appUrl(nextPath, request.url);
  }
}

function loginRedirect(request: NextRequest, error: string, nextPath: string): NextResponse {
  const url = appUrl("/login", request.url);
  url.searchParams.set("error", error);
  if (nextPath !== "/") url.searchParams.set("next", nextPath);
  return NextResponse.redirect(url);
}

function clearOAuthCookies(response: NextResponse, provider: OAuthProvider): void {
  for (const name of [stateCookieName(provider), nextCookieName(provider)]) {
    response.cookies.set(name, "", {
      ...oauthCookieOptions(0),
      expires: new Date(0),
    });
  }
}

function oauthError(
  request: NextRequest,
  provider: OAuthProvider,
  nextPath: string,
  error: string,
): NextResponse {
  const response = loginRedirect(request, error, nextPath);
  clearOAuthCookies(response, provider);
  return response;
}

/** Start an OAuth flow with a short-lived, HTTP-only CSRF state cookie. */
export async function startOAuth(
  request: NextRequest,
  provider: OAuthProvider,
): Promise<NextResponse> {
  const config = await getOAuthConfig(provider);
  if (!config) {
    return NextResponse.json(
      { error: `OAuth provider ${provider} is not configured` },
      { status: 503 },
    );
  }

  const state = randomBytes(32).toString("base64url");
  const nextPath = safeNextPath(request.nextUrl.searchParams.get("next"));
  const response = NextResponse.redirect(
    await getOAuthAuthorizationUrl(provider, state, config.redirectUri),
  );
  response.cookies.set(stateCookieName(provider), state, oauthCookieOptions());
  response.cookies.set(nextCookieName(provider), nextPath, oauthCookieOptions());
  return response;
}

/** Verify the OAuth state, establish the same session as password login, and redirect. */
export async function completeOAuth(
  request: NextRequest,
  provider: OAuthProvider,
): Promise<NextResponse> {
  const cookieStore = await cookies();
  const nextPath = safeNextPath(cookieStore.get(nextCookieName(provider))?.value);
  const params = request.nextUrl.searchParams;
  const fail = (error: string): NextResponse => oauthError(request, provider, nextPath, error);

  if (params.get("error")) return fail("oauth_failed");

  const expectedState = cookieStore.get(stateCookieName(provider))?.value;
  const returnedState = params.get("state");
  const code = params.get("code");
  if (!expectedState || !returnedState || expectedState !== returnedState) {
    return fail("oauth_state_mismatch");
  }
  if (!code) return fail("oauth_failed");

  try {
    const config = await getOAuthConfig(provider);
    if (!config) return fail("oauth_not_configured");

    const { session } = await signInWithOAuth(provider, code, config.redirectUri);
    const response = NextResponse.redirect(oauthRedirect(request, nextPath, config.redirectUri));
    // signInWithOAuth also sets this through next/headers. Setting it on the
    // redirect response as well keeps the cookie explicit for all runtimes.
    response.cookies.set(SESSION_COOKIE_NAME, session.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: shouldUseSecureCookies(),
      path: "/",
      expires: session.expiresAt,
    });
    clearOAuthCookies(response, provider);
    return response;
  } catch (error) {
    console.error(`OAuth ${provider} callback failed`, error);
    return fail("oauth_failed");
  }
}
