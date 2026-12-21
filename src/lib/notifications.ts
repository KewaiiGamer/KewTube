import "server-only";

import { query, type TransactionQuery } from "./db";
import type { NotificationEventType, NotificationItem, NotificationRow } from "./types";

export interface NotificationInput {
  type: NotificationEventType;
  message: string;
  videoId?: string | null;
  channelId?: string | null;
}

/** Record an event in the same transaction as the backup change that caused it. */
export async function recordNotification(
  tx: TransactionQuery,
  input: NotificationInput,
): Promise<void> {
  await tx(
    `INSERT INTO notifications (type, message, video_id, channel_id)
     VALUES ($1, $2, $3, $4)`,
    [input.type, input.message, input.videoId ?? null, input.channelId ?? null],
  );
}

/** Read the persistent event history without exposing database row shapes. */
export async function listNotifications(limit = 50): Promise<NotificationItem[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
  const rows = await query<NotificationRow>(
    `SELECT id, type, message, video_id, channel_id, created_at
     FROM notifications ORDER BY created_at DESC, id DESC LIMIT $1`,
    [safeLimit],
  );
  return rows.map((row) => ({
    id: `event-${row.id}`,
    type: row.type,
    message: row.message,
    href: row.video_id
      ? `/watch/${encodeURIComponent(row.video_id)}`
      : row.channel_id
        ? `/channel/${encodeURIComponent(row.channel_id)}`
        : null,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}
