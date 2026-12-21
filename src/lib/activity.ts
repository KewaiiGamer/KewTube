import "server-only";

import { query, type TransactionQuery } from "./db";
import type {
  ActivityEventRow,
  ActivityEventType,
  ActivityLog,
  ActivityRange,
} from "./types";

export interface ActivityEventInput {
  type: ActivityEventType;
  resourceId?: string | null;
  message: string;
  value?: number;
}

interface ActivityMetricRow {
  bucket: Date | string;
  likes: string | number | null;
  comments: string | number | null;
  subscribers: string | number | null;
}

export async function recordActivityEvent(
  tx: TransactionQuery,
  input: ActivityEventInput,
): Promise<void> {
  await tx(
    `INSERT INTO activity_events (type, resource_id, message, value)
     VALUES ($1, $2, $3, $4)`,
    [input.type, input.resourceId ?? null, input.message, input.value ?? 1],
  );
}

function activityHref(type: ActivityEventType, resourceId: string | null): string | null {
  if (!resourceId) return null;
  return type === "subscriber_changed"
    ? `/channel/${encodeURIComponent(resourceId)}`
    : `/watch/${encodeURIComponent(resourceId)}`;
}

/** Read recent activity entries and aggregate metric graphs for the selected period. */
export async function getActivityLog(range: ActivityRange): Promise<ActivityLog> {
  const interval = range === "day" ? "24 hours" : "30 days";
  const bucket = range === "day" ? "hour" : "day";
  const [eventRows, metricRows] = await Promise.all([
    query<ActivityEventRow>(
      `SELECT id, type, resource_id, message, value, created_at
       FROM activity_events
       WHERE created_at >= NOW() - INTERVAL '${interval}'
       ORDER BY created_at DESC, id DESC LIMIT 100`,
    ),
    query<ActivityMetricRow>(
      `SELECT DATE_TRUNC('${bucket}', created_at) AS bucket,
         COALESCE(SUM(value) FILTER (WHERE type = 'like_changed'), 0) AS likes,
         COALESCE(SUM(value) FILTER (WHERE type = 'comment_added'), 0) AS comments,
         COALESCE(SUM(value) FILTER (WHERE type = 'subscriber_changed'), 0) AS subscribers
       FROM activity_events
       WHERE created_at >= NOW() - INTERVAL '${interval}'
       GROUP BY bucket ORDER BY bucket`,
    ),
  ]);

  return {
    entries: eventRows.map((row) => ({
      id: `activity-${row.id}`,
      type: row.type,
      message: row.message,
      href: activityHref(row.type, row.resource_id),
      createdAt: new Date(row.created_at).toISOString(),
      value: Number(row.value),
    })),
    metrics: metricRows.map((row) => ({
      label: new Date(row.bucket).toISOString(),
      likes: Number(row.likes ?? 0),
      comments: Number(row.comments ?? 0),
      subscribers: Number(row.subscribers ?? 0),
    })),
  };
}
