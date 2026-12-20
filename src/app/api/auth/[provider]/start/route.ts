import { NextResponse, type NextRequest } from "next/server";

import { isOAuthProvider, startOAuth } from "@/lib/oauth-routes";

type RouteContext = { params: Promise<{ provider: string }> };

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const { provider } = await context.params;
  if (!isOAuthProvider(provider)) {
    return NextResponse.json({ error: "Unknown OAuth provider" }, { status: 404 });
  }
  return startOAuth(request, provider);
}
