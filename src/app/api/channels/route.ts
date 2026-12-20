import { NextResponse } from "next/server";

import {
  ApiValidationError,
  backupResultResponse,
  optionalBoolean,
  readJsonObject,
  requiredString,
  withMemberAccess,
} from "../../../lib/api";
import { getChannelBackup, importChannelBackup, refreshChannelBackup } from "../../../lib/backups";
import { parseYouTubeUrl } from "../../../lib/url";

export async function POST(request: Request): Promise<Response> {
  return withMemberAccess(async () => {
    const body = await readJsonObject(request);
    const downloadMedia = optionalBoolean(body, "downloadMedia", false);

    if (body.url !== undefined) {
      const url = requiredString(body, "url");
      const parsed = parseYouTubeUrl(url);
      if (!parsed || parsed.kind !== "channel") {
        throw new ApiValidationError("A valid YouTube channel URL is required");
      }
      const result = await importChannelBackup(url, { downloadMedia });
      return backupResultResponse(result);
    }

    // A canonical channel ID can be synchronized without resolving a URL
    // again. refreshChannelBackup uses the complete uploads playlist.
    const channelId = body.channelId !== undefined
      ? requiredString(body, "channelId")
      : requiredString(body, "id");
    const existing = await getChannelBackup(channelId);
    if (existing?.syncStatus === "syncing") {
      return NextResponse.json(
        { error: "Channel sync is already in progress", status: "partial", channelId },
        { status: 409 },
      );
    }
    const result = await refreshChannelBackup(channelId, { downloadMedia });
    return backupResultResponse(result);
  });
}
