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
  const config = range === "day"
    ? { interval: "24 hours", bucket: "hour", step: "1 hour" }
    : { interval: "30 days", bucket: "day", step: "1 day" };
  const [eventRows, metricRows] = await Promise.all([
    query<ActivityEventRow>(
      `SELECT a.id, a.type, a.resource_id, a.message, a.value, a.created_at,
         v.id AS video_id, v.title AS video_title, v.thumbnail_url AS video_thumbnail_url,
         c.id AS channel_id, c.title AS channel_name, c.avatar_url AS channel_avatar_url
       FROM activity_events a
       LEFT JOIN videos v ON v.id = a.resource_id
       LEFT JOIN channels c ON c.id = COALESCE(v.channel_id, a.resource_id)
       WHERE a.created_at >= NOW() - $1::interval
       ORDER BY a.created_at DESC, a.id DESC LIMIT 100`,
    [config.interval],
    ),
    query<ActivityMetricRow>(
      `WITH buckets AS (
         SELECT generate_series(
           DATE_TRUNC($2, NOW() - $1::interval),
           DATE_TRUNC($2, NOW()) - $3::interval,
           $3::interval
         ) AS bucket
       )
       SELECT b.bucket,
         COALESCE(SUM(a.value) FILTER (WHERE a.type = 'like_changed'), 0) AS likes,
         COALESCE(SUM(a.value) FILTER (WHERE a.type = 'comment_added'), 0) AS comments,
         COALESCE(SUM(a.value) FILTER (WHERE a.type = 'subscriber_changed'), 0) AS subscribers
       FROM buckets b
       LEFT JOIN activity_events a
         ON DATE_TRUNC($2, a.created_at) = b.bucket
        AND a.created_at >= NOW() - $1::interval
       GROUP BY b.bucket ORDER BY b.bucket`,
      [config.interval, config.bucket, config.step],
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
      channelId: row.channel_id ?? null,
      channelName: row.channel_name ?? null,
      channelAvatarUrl: row.channel_avatar_url ?? null,
      videoId: row.video_id ?? null,
      videoTitle: row.video_title ?? null,
      videoThumbnailUrl: row.video_thumbnail_url ?? null,
    })),
    metrics: metricRows.map((row) => ({
      label: new Date(row.bucket).toISOString(),
      likes: Number(row.likes ?? 0),
      comments: Number(row.comments ?? 0),
      subscribers: Number(row.subscribers ?? 0),
    })),
  };
}
