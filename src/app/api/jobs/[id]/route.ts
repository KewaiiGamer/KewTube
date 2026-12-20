import { NextResponse } from "next/server";

import { ApiValidationError, withMemberAccess } from "../../../../lib/api";
import { getBackupJob } from "../../../../lib/backups";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  return withMemberAccess(async () => {
    const rawId = (await context.params).id;
    const id = Number(rawId);
    if (!/^\d+$/.test(rawId) || !Number.isSafeInteger(id) || id < 1) {
      throw new ApiValidationError("A valid backup job id is required");
    }

    const job = await getBackupJob(id);
    if (!job) return NextResponse.json({ error: "Backup job not found" }, { status: 404 });
    return NextResponse.json(job, { headers: { "Cache-Control": "no-store" } });
  });
}
