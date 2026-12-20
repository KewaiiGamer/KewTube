import { NextResponse } from "next/server";

import { ApiValidationError, withMemberAccess } from "../../../lib/api";
import { searchYouTube, type SearchYouTubeOptions } from "../../../lib/youtube";

export async function GET(request: Request): Promise<Response> {
  return withMemberAccess(async () => {
    const url = new URL(request.url);
    const query = (url.searchParams.get("q") ?? url.searchParams.get("query"))?.trim();
    if (!query) throw new ApiValidationError("A YouTube search query is required");

    const requestedType = url.searchParams.get("type");
    if (requestedType && requestedType !== "video" && requestedType !== "channel") {
      throw new ApiValidationError("Search type must be video or channel");
    }
    const type = requestedType === "video" || requestedType === "channel"
      ? requestedType
      : undefined;

    const options: SearchYouTubeOptions = {
      type,
      pageToken: url.searchParams.get("pageToken") || undefined,
    };
    const rawMaxResults = url.searchParams.get("maxResults");
    if (rawMaxResults !== null) {
      if (!/^\d+$/.test(rawMaxResults)) {
        throw new ApiValidationError("maxResults must be an integer from 1 to 50");
      }
      const maxResults = Number(rawMaxResults);
      if (maxResults < 1 || maxResults > 50) {
        throw new ApiValidationError("maxResults must be an integer from 1 to 50");
      }
      options.maxResults = maxResults;
    }

    const result = await searchYouTube(query, options);
    return NextResponse.json(result);
  });
}
