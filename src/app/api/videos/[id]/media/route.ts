import { NextResponse } from "next/server";

import { withMemberAccess } from "../../../../../lib/api";
import { getVideoBackup } from "../../../../../lib/backups";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  return withMemberAccess(async () => {
    const { id } = await context.params;
    const video = await getVideoBackup(id);
    if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });
    return NextResponse.json({
      id: video.id,
      mediaStatus: video.mediaStatus,
      mediaProgress: video.mediaProgress,
      mediaProgressDetail: video.mediaProgressDetail,
      mediaError: video.mediaError,
    }, { headers: { "Cache-Control": "no-store" } });
  });
}
