import { NextResponse } from "next/server";

import { withMemberAccess } from "../../../../../lib/api";
import { getVideoBackup } from "../../../../../lib/backups";
import { downloadVideoMedia } from "../../../../../lib/media";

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

export async function POST(_request: Request, context: RouteContext): Promise<Response> {
  return withMemberAccess(async () => {
    const { id } = await context.params;
    if (!id.trim()) {
      return NextResponse.json({ error: "A YouTube video ID is required" }, { status: 400 });
    }
    const video = await getVideoBackup(id);
    if (!video) return NextResponse.json({ error: "Video not found" }, { status: 404 });

    const result = await downloadVideoMedia(id);
    return NextResponse.json(result, {
      status: result.status === "failed" ? 500 : 200,
      headers: { "Cache-Control": "no-store" },
    });
  });
}
