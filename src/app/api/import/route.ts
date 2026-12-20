import { NextResponse } from "next/server";

import { requireUser } from "@/lib/auth";
import { ApiValidationError, readJsonObject, requiredString, withApiErrors } from "@/lib/api";
import { importChannelBackup, importVideoBackup } from "@/lib/backups";
import { parseYouTubeUrl } from "@/lib/url";

export async function POST(request: Request): Promise<Response> {
  return withApiErrors(async () => {
    await requireUser();
    const body = await readJsonObject(request);
    const url = requiredString(body, "url");
    const parsed = parseYouTubeUrl(url);
    if (!parsed) throw new ApiValidationError("Enter a valid YouTube video or channel URL");

    if (parsed.kind === "video") {
      const result = await importVideoBackup(url, { downloadMedia: true });
      if (result.status === "failed") {
        return NextResponse.json({ error: result.error ?? "The video could not be imported." }, { status: 500 });
      }
      return NextResponse.json({ status: result.status, destination: `/watch/${result.videoId ?? parsed.id}` });
    }

    const result = await importChannelBackup(url, { downloadMedia: false });
    const channelId = result.channelId ?? (parsed.id.startsWith("UC") ? parsed.id : null);
    if (!channelId) {
      return NextResponse.json({ error: result.error ?? "The channel could not be imported." }, { status: 500 });
    }
    return NextResponse.json({ status: result.status, destination: `/channel/${channelId}` });
  });
}
