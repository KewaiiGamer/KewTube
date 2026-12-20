import { NextResponse, type NextRequest } from "next/server";

// The proxy is an optimistic gate: it only checks that a session cookie is
// present, so a signed-out visitor is redirected before any page work starts.
// It is not the authorization boundary. Pages call requirePageUser, server
// actions and API routes call requireUser or requireAdmin, and those validate
// the session against PostgreSQL. Keep this constant local so the proxy does
// not pull the PostgreSQL/auth dependency graph into every request.
const SESSION_COOKIE_NAME = "kewtube_session";

function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/api/health" ||
    pathname.startsWith("/api/auth/")
  );
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  if (isPublicPath(pathname) || request.cookies.has(SESSION_COOKIE_NAME)) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
