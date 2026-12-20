import { NextResponse } from "next/server";

import { withApiErrors } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { getOAuthAccessToken } from "@/lib/oauth-tokens";
import { getYouTubeStreamUrl } from "@/lib/youtube-player";

export async function GET(): Promise<Response> {
  return withApiErrors(async () => {
    const user = await requireAdmin();
    const accessToken = await getOAuthAccessToken(user.id, "google");
    let hasStreamUrl = false;
    let error: string | null = null;
    if (accessToken) {
      try {
        hasStreamUrl = Boolean(await getYouTubeStreamUrl("Zg3kENxzKqE", accessToken));
      } catch (caught) {
        error = caught instanceof Error ? caught.message : String(caught);
      }
    }
    return NextResponse.json({
      userId: user.id,
      hasAccessToken: Boolean(accessToken),
      hasStreamUrl,
      error,
    }, { headers: { "Cache-Control": "no-store" } });
  });
}
