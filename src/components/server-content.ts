import "server-only";

import { query } from "@/lib/db";
import { toChannel, toComment, toVideo } from "@/lib/backups";
import type { Comment, CommentRow, SavedChannel, SavedChannelRow, VideoRow } from "@/lib/types";
import { mediaDownloadData, savedCommentData, savedVideoCard, type CommentData, type MediaDownloadItem, type VideoCardData } from "./view-models";

export interface SavedVideoQuery {
  channelId?: string;
  excludeId?: string;
  limit?: number;
}

/** Saved-only feed with channel display data joined from the backup tables. */
export async function listSavedVideos({
  channelId,
  excludeId,
  limit = 24,
}: SavedVideoQuery = {}): Promise<VideoCardData[]> {
  const conditions = ["v.backed_up_at IS NOT NULL"];
  const params: unknown[] = [];
  if (channelId) {
    params.push(channelId);
    conditions.push(`v.channel_id = $${params.length}`);
  }
  if (excludeId) {
    params.push(excludeId);
    conditions.push(`v.id <> $${params.length}`);
  }
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
  params.push(safeLimit);
  const rows = await query<VideoRow & {
    channel_title: string | null;
    channel_avatar_url: string | null;
    comment_count: string | number | null;
    latest_comment_at: Date | string | null;
  }>(
    `SELECT v.*, c.title AS channel_title, c.avatar_url AS channel_avatar_url,
       comment_stats.comment_count, comment_stats.latest_comment_at
     FROM videos v
     LEFT JOIN channels c ON c.id = v.channel_id
     LEFT JOIN (
       SELECT video_id, COUNT(*) AS comment_count,
         MAX(COALESCE(published_at, created_at)) AS latest_comment_at
       FROM comments GROUP BY video_id
     ) comment_stats ON comment_stats.video_id = v.id
     WHERE ${conditions.join(" AND ")}
     ORDER BY COALESCE(v.backed_up_at, v.created_at) DESC, v.id ASC
     LIMIT $${params.length}`,
    params,
  );
  return rows.map((row) => ({
    ...savedVideoCard(toVideo(row), row.channel_title, row.channel_avatar_url),
    commentCount: Number(row.comment_count ?? 0),
    latestCommentAt: row.latest_comment_at ?? null,
    mediaStatus: row.media_status,
    mediaProgress: row.media_progress,
    mediaProgressDetail: row.media_progress_detail,
    mediaError: row.media_error,
  }));
}

const SAVED_CHANNEL_WHERE = `c.backed_up_at IS NOT NULL
  OR EXISTS (
    SELECT 1 FROM videos saved
    WHERE saved.channel_id = c.id AND saved.backed_up_at IS NOT NULL
  )`;

export async function listSavedChannels(limit = 24, offset = 0): Promise<SavedChannel[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
  const safeOffset = Math.max(0, Math.trunc(offset));
  const rows = await query<SavedChannelRow>(
    `SELECT c.*,
       COUNT(v.id) FILTER (WHERE v.media_status = 'ready') AS downloaded_count,
       COUNT(v.id) FILTER (WHERE v.backed_up_at IS NOT NULL) AS saved_count,
       GREATEST(
         COALESCE(c.video_count, COUNT(v.id)) - COUNT(v.id) FILTER (WHERE v.backed_up_at IS NOT NULL),
         0
       ) AS not_saved_count
     FROM channels c
     LEFT JOIN videos v ON v.channel_id = c.id
     WHERE ${SAVED_CHANNEL_WHERE}
     GROUP BY c.id
     ORDER BY COALESCE(c.backed_up_at, c.created_at) DESC, c.id ASC
     LIMIT $1 OFFSET $2`,
    [safeLimit, safeOffset],
  );
  return rows.map((row) => ({
    ...toChannel(row),
    downloadedCount: Number(row.downloaded_count ?? 0),
    savedCount: Number(row.saved_count ?? 0),
    notSavedCount: Number(row.not_saved_count ?? 0),
  }));
}

export async function countSavedChannels(): Promise<number> {
  const rows = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM channels c WHERE ${SAVED_CHANNEL_WHERE}`,
  );
  return Number(rows[0]?.count ?? 0);
}

export async function listMediaDownloads(limit = 100): Promise<MediaDownloadItem[]> {
  const safeLimit = Math.min(200, Math.max(1, Math.trunc(limit)));
  const rows = await query<VideoRow>(
    `SELECT * FROM videos
     ORDER BY COALESCE(media_updated_at, created_at) DESC, id ASC
     LIMIT $1`,
    [safeLimit],
  );
  return rows.map((row) => mediaDownloadData(toVideo(row)));
}

export async function listSavedComments(videoId: string): Promise<CommentData[]> {
  const rows = await query<CommentRow>(
    `SELECT * FROM comments
     WHERE video_id = $1
     ORDER BY COALESCE(published_at, created_at) ASC, id ASC`,
    [videoId],
  );
  return rows.map((row) => savedCommentData(toComment(row)));
}
