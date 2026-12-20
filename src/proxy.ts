import { NextResponse, type NextRequest } from "next/server";

import { appUrl } from "./lib/app-url";

// The proxy is an optimistic gate: it checks for a session cookie and allows
// bearer-token API requests through for route-level validation. Signed-out
// visitors are redirected before any page work starts. It is not the
// authorization boundary. Pages call requirePageUser, server actions and API
// routes call their auth guards, which validate credentials against PostgreSQL.
// Keep this constant local so the proxy does not pull the PostgreSQL/auth
// dependency graph into every request.
const SESSION_COOKIE_NAME = "kewtube_session";

function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/api/health" ||
    pathname.startsWith("/api/auth/")
  );
}

function hasBearerToken(request: NextRequest): boolean {
  const authorization = request.headers.get("authorization");
  return authorization !== null && /^Bearer\s+\S+/i.test(authorization);
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const isApiRequest = pathname.startsWith("/api/");
  if (
    isPublicPath(pathname) ||
    request.cookies.has(SESSION_COOKIE_NAME) ||
    (isApiRequest && hasBearerToken(request))
  ) {
    return NextResponse.next();
  }

  if (isApiRequest) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const loginUrl = appUrl("/login", request.url);
  loginUrl.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
