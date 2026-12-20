import { NextResponse } from "next/server";

import { withMemberAccess } from "../../../lib/api";
import { getNotificationHistory } from "../../../lib/notification-history";

export async function GET(): Promise<Response> {
  return withMemberAccess(async () => {
    const notifications = await getNotificationHistory(50);
    return NextResponse.json({ notifications }, { headers: { "Cache-Control": "no-store" } });
  });
}
