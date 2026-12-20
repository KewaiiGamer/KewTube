import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth";

export async function GET(): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    return NextResponse.json(
      { user, authenticated: Boolean(user) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Unable to read session", error);
    return NextResponse.json({ error: "Unable to read session" }, { status: 500 });
  }
}
