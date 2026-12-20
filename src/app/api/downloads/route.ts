import { NextResponse } from "next/server";

import { withMemberAccess } from "../../../lib/api";
import { listMediaDownloads } from "../../../components/server-content";

export async function GET(): Promise<Response> {
  return withMemberAccess(async () => {
    const downloads = await listMediaDownloads(200);
    return NextResponse.json({ downloads }, { headers: { "Cache-Control": "no-store" } });
  });
}
