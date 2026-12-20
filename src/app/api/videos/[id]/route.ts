import { NextResponse } from "next/server";

import {
  ApiValidationError,
  backupResultResponse,
  optionalBoolean,
  readJsonObject,
  withMemberAccess,
} from "../../../../lib/api";
import {
  deleteVideoBackup,
  getVideoBackup,
  refreshVideoBackup,
} from "../../../../lib/backups";

type RouteContext = { params: Promise<{ id: string }> };

async function videoId(context: RouteContext): Promise<string> {
  const { id } = await context.params;
  if (!id.trim()) throw new ApiValidationError("A YouTube video ID is required");
  return id;
}

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  return withMemberAccess(async () => {
    const video = await getVideoBackup(await videoId(context));
    if (!video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }
    return NextResponse.json(video);
  });
}

export async function DELETE(_request: Request, context: RouteContext): Promise<Response> {
  return withMemberAccess(async () => {
    const id = await videoId(context);
    const deleted = await deleteVideoBackup(id);
    if (!deleted) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  });
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  return withMemberAccess(async () => {
    const id = await videoId(context);
    const body = await readJsonObject(request, { optional: true });
    const result = await refreshVideoBackup(id, {
      downloadMedia: optionalBoolean(body, "downloadMedia", true),
    });
    return backupResultResponse(result);
  });
}
