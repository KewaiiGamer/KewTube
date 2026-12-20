import "server-only";

import { query } from "@/lib/db";
import { toChannel, toComment, toVideo } from "@/lib/backups";
import type { Channel, ChannelRow, Comment, CommentRow, VideoRow } from "@/lib/types";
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
  const rows = await query<VideoRow & { channel_title: string | null; channel_avatar_url: string | null }>(
    `SELECT v.*, c.title AS channel_title, c.avatar_url AS channel_avatar_url
     FROM videos v
     LEFT JOIN channels c ON c.id = v.channel_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY COALESCE(v.backed_up_at, v.created_at) DESC, v.id ASC
     LIMIT $${params.length}`,
    params,
  );
  return rows.map((row) => savedVideoCard(toVideo(row), row.channel_title, row.channel_avatar_url));
}

export async function listSavedChannels(limit = 24): Promise<Channel[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
  const rows = await query<ChannelRow>(
    `SELECT * FROM channels
     WHERE backed_up_at IS NOT NULL
     ORDER BY COALESCE(backed_up_at, created_at) DESC, id ASC
     LIMIT $1`,
    [safeLimit],
  );
  return rows.map(toChannel);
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
