import { NextResponse } from "next/server";

import {
  ApiValidationError,
  backupResultResponse,
  optionalBoolean,
  readJsonObject,
  requiredString,
  withMemberAccess,
} from "../../../lib/api";
import { importVideoBackup } from "../../../lib/backups";
import { parseYouTubeUrl } from "../../../lib/url";

export async function POST(request: Request): Promise<Response> {
  return withMemberAccess(async () => {
    const body = await readJsonObject(request);
    const url = requiredString(body, "url");
    const parsed = parseYouTubeUrl(url);
    if (!parsed || parsed.kind !== "video") {
      throw new ApiValidationError("A valid YouTube video URL is required");
    }

    const result = await importVideoBackup(url, {
      downloadMedia: optionalBoolean(body, "downloadMedia", true),
    });
    return backupResultResponse(result);
  });
}
