import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import { appUrl } from "@/lib/app-url";
import { SESSION_COOKIE_NAME, clearSessionCookie, shouldUseSecureCookies } from "@/lib/auth";
import { query } from "@/lib/db";

async function logout(request: NextRequest): Promise<NextResponse> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  let failure: unknown = null;

  try {
    if (token) await query("DELETE FROM sessions WHERE token = $1", [token]);
  } catch (error) {
    failure = error;
  } finally {
    await clearSessionCookie();
  }

  const acceptsHtml = request.headers.get("accept")?.includes("text/html");
  const isForm = request.headers.get("content-type")?.includes("application/x-www-form-urlencoded");
  if (request.method === "GET" || acceptsHtml || isForm) {
    const response = NextResponse.redirect(appUrl("/login", request.url));
    // Make the expiry explicit on redirect responses as well as through
    // next/headers, so the browser cannot retain an old session cookie.
    response.cookies.set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: shouldUseSecureCookies(),
      path: "/",
      expires: new Date(0),
      maxAge: 0,
    });
    return response;
  }

  if (failure) {
    console.error("Unable to destroy session", failure);
    return NextResponse.json({ error: "Unable to log out" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return logout(request);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  return logout(request);
}
