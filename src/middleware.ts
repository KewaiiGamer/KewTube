import { NextResponse, type NextRequest } from "next/server";

// Keep this constant local so middleware does not pull the PostgreSQL/auth
// dependency graph into its runtime. Route handlers still perform the full
// database-backed authentication and role checks.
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

export function middleware(request: NextRequest): NextResponse {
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

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
