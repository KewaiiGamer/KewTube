import { NextResponse, type NextRequest } from "next/server";

import { AuthError, requireAdmin } from "@/lib/auth";
import { createUser, listUsers, updateUserRole } from "@/lib/users";
import type { UserRole } from "@/lib/types";

function authError(error: unknown): NextResponse | null {
  if (!(error instanceof AuthError)) return null;
  return NextResponse.json({ error: error.message }, { status: error.status });
}

function serverError(error: unknown): NextResponse {
  console.error("User management request failed", error);
  return NextResponse.json({ error: "Unable to manage users" }, { status: 500 });
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: unknown }).code === "23505",
  );
}

function isValidationError(error: unknown): boolean {
  return error instanceof Error && /valid email address|Password is required/.test(error.message);
}

export async function GET(): Promise<NextResponse> {
  try {
    await requireAdmin();
    const users = await listUsers();
    return NextResponse.json({ users }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return authError(error) ?? serverError(error);
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  try {
    await requireAdmin();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const id = typeof body?.id === "number" ? body.id : Number(body?.id);
    const role = body?.role;
    if (!Number.isInteger(id) || (role !== "admin" && role !== "member")) {
      return NextResponse.json({ error: "A user id and valid role are required" }, { status: 400 });
    }
    const user = await updateUserRole(id, role);
    return NextResponse.json({ user });
  } catch (error) {
    const authResponse = authError(error);
    if (authResponse) return authResponse;
    if (error instanceof Error && /administrator|User not found|Role must/.test(error.message)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return serverError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    await requireAdmin();
  } catch (error) {
    return authError(error) ?? serverError(error);
  }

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
  const role = record.role === undefined ? "member" : record.role;
  if (!email.trim() || !password) {
    return NextResponse.json(
      { error: "Email and password are required" },
      { status: 400 },
    );
  }
  if (role !== "admin" && role !== "member") {
    return NextResponse.json({ error: "Role must be admin or member" }, { status: 400 });
  }

  try {
    const user = await createUser(email, password, role as UserRole);
    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    const authResponse = authError(error);
    if (authResponse) return authResponse;
    if (isUniqueViolation(error)) {
      return NextResponse.json(
        { error: "A user with that email already exists" },
        { status: 409 },
      );
    }
    if (isValidationError(error)) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Invalid user" },
        { status: 400 },
      );
    }
    return serverError(error);
  }
}
