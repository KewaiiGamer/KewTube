import { NextResponse } from "next/server";

/** Public liveness endpoint; database and upstream checks remain service concerns. */
export async function GET(): Promise<Response> {
  return NextResponse.json({ status: "ok" });
}
