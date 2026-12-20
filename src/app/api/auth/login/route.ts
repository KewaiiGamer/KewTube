import { NextResponse, type NextRequest } from "next/server";

import { AuthError, signInWithPassword } from "@/lib/auth";

function errorResponse(error: unknown): NextResponse {
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("Password sign-in failed", error);
  return NextResponse.json({ error: "Unable to sign in" }, { status: 500 });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Expected a JSON object" }, { status: 400 });
  }
  const record = body as Record<string, unknown>;
  const email = typeof record.email === "string" ? record.email : "";
  const password = typeof record.password === "string" ? record.password : "";
  if (!email.trim() || !password) {
    return NextResponse.json(
      { error: "Email and password are required" },
      { status: 400 },
    );
  }

  try {
    const { user, session } = await signInWithPassword(email, password);
    return NextResponse.json({
      user,
      session: { expiresAt: session.expiresAt },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
