import { NextResponse } from "next/server";

import { ApiValidationError, withSessionAccess } from "../../../../lib/api";
import { revokeApiKey } from "../../../../lib/api-keys";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, context: RouteContext): Promise<Response> {
  return withSessionAccess(async (user) => {
    const rawId = (await context.params).id;
    const id = Number(rawId);
    if (!/^\d+$/.test(rawId) || !Number.isSafeInteger(id) || id < 1) {
      throw new ApiValidationError("A valid API key id is required");
    }

    const revoked = await revokeApiKey(id, user.id);
    if (!revoked) {
      return NextResponse.json({ error: "API key not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  });
}
