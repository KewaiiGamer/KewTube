import { NextResponse, type NextRequest } from "next/server";

import { signInWithPassword } from "@/lib/auth";
import {
  ApiValidationError,
  readJsonObject,
  requiredString,
  withApiErrors,
} from "@/lib/api";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { createUser } from "@/lib/users";

export async function POST(request: NextRequest): Promise<Response> {
  return withApiErrors(async () => {
    const body = await readJsonObject(request);
    const email = requiredString(body, "email");
    const password = requiredString(body, "password");
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new ApiValidationError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    }

    try {
      await createUser(email, password, "member");
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
        return NextResponse.json({ error: "A user with that email already exists" }, { status: 409 });
      }
      throw error;
    }

    const { user } = await signInWithPassword(email, password);
    return NextResponse.json({ user }, { status: 201 });
  });
}
