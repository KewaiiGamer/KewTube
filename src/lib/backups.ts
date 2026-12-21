import "server-only";

import { query, withTransaction, type TransactionQuery } from "./db";
import { deleteMediaObject, downloadVideoMedia, type DownloadVideoMediaOptions } from "./media";
import { recordActivityEvent } from "./activity";
import { recordNotification } from "./notifications";
import { parseYouTubeUrlOrThrow, type YouTubeUrlResult } from "./url";
import {
  chunkArray,
  deduplicateById,
  getChannelUploads,
  getVideoCommentThreads,
  getVideoDetails,
  getVideosDetails,
  resolveChannel,
  type YouTubeClientOptions,
} from "./youtube";
import type {
  BackupIssue,
  BackupJob,
  BackupJobRow,
  BackupJobStatus,
  BackupResult,
  Channel,
  ChannelRow,
  Comment,
  CommentRow,
  DatabaseBigInt,
  MediaStatus,
  SyncStatus,
  Video,
  VideoRow,
  YouTubeChannelResource,
  YouTubeCommentResource,
  YouTubeCommentThreadResource,
  YouTubeVideoResource,
} from "./types";

export interface BackupOptions extends YouTubeClientOptions {
  /** Download media after metadata has been saved. Defaults to false for large
   * channel imports; callers can request it for an individual video. */
  downloadMedia?: boolean;
  mediaOptions?: DownloadVideoMediaOptions;
}

export type BackupInput = string | YouTubeUrlResult;

const CHANNEL_COLUMNS =
  "id, handle, username, custom_name, title, description, avatar_url, banner_url, subscriber_count, video_count, view_count, social_links, sync_status, sync_error, last_synced_at, raw, backed_up_at, created_at, updated_at";
const VIDEO_COLUMNS =
  "id, channel_id, title, description, thumbnail_url, duration_seconds, view_count, like_count, dislike_count, published_at, media_status, media_object_key, media_content_type, media_size_bytes, media_error, media_progress, media_progress_detail, media_updated_at, sync_status, sync_error, last_synced_at, raw, backed_up_at, created_at, updated_at";
const COMMENT_COLUMNS =
  "id, video_id, parent_id, author_name, author_profile_image_url, author_channel_id, text, like_count, reply_count, published_at, raw, backed_up_at, created_at, updated_at, deleted_at";
const BACKUP_JOB_COLUMNS =
  "id, channel_id, video_id, status, error, created_at, updated_at, started_at, finished_at";

type ChannelSource = Partial<
  Pick<YouTubeChannelResource, "handle" | "username" | "customName" | "title">
>;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function nullableNumber(value: DatabaseBigInt | null): number | null {
  if (value === null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function nullableDate(value: Date | string | null): Date | null {
  if (!value) return null;
  return value instanceof Date ? value : new Date(value);
}

function jsonValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export function toChannel(row: ChannelRow): Channel {
  return {
    id: row.id,
    handle: row.handle,
    username: row.username,
    customName: row.custom_name,
    title: row.title,
    description: row.description,
    avatarUrl: row.avatar_url,
    bannerUrl: row.banner_url,
    subscriberCount: nullableNumber(row.subscriber_count),
    videoCount: nullableNumber(row.video_count),
    viewCount: nullableNumber(row.view_count),
    socialLinks: Array.isArray(jsonValue(row.social_links)) ? jsonValue(row.social_links) as Channel["socialLinks"] : [],
    syncStatus: row.sync_status,
    syncError: row.sync_error,
    lastSyncedAt: nullableDate(row.last_synced_at),
    backedUpAt: nullableDate(row.backed_up_at),
    raw: row.raw,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toVideo(row: VideoRow): Video {
  return {
    id: row.id,
    channelId: row.channel_id,
    title: row.title,
    description: row.description,
    thumbnailUrl: row.thumbnail_url,
    durationSeconds: row.duration_seconds,
    viewCount: nullableNumber(row.view_count),
    likeCount: nullableNumber(row.like_count),
    dislikeCount: nullableNumber(row.dislike_count),
    publishedAt: nullableDate(row.published_at),
    mediaStatus: row.media_status,
    mediaObjectKey: row.media_object_key,
    mediaContentType: row.media_content_type,
    mediaSizeBytes: nullableNumber(row.media_size_bytes),
    mediaError: row.media_error,
    mediaProgress: row.media_progress,
    mediaProgressDetail: row.media_progress_detail,
    mediaUpdatedAt: nullableDate(row.media_updated_at),
    syncStatus: row.sync_status,
    syncError: row.sync_error,
    lastSyncedAt: nullableDate(row.last_synced_at),
    backedUpAt: nullableDate(row.backed_up_at),
    raw: row.raw,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toComment(row: CommentRow): Comment {
  return {
    id: row.id,
    videoId: row.video_id,
    parentId: row.parent_id,
    authorName: row.author_name,
    authorProfileImageUrl: row.author_profile_image_url,
    authorChannelId: row.author_channel_id,
    text: row.text,
    likeCount: row.like_count,
    replyCount: row.reply_count,
    publishedAt: nullableDate(row.published_at),
    raw: row.raw,
    backedUpAt: nullableDate(row.backed_up_at),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
  };
}

export function toBackupJob(row: BackupJobRow): BackupJob {
  return {
    id: row.id,
    channelId: row.channel_id,
    videoId: row.video_id,
    status: row.status,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    startedAt: nullableDate(row.started_at),
    finishedAt: nullableDate(row.finished_at),
  };
}

export async function getChannelBackup(channelId: string): Promise<Channel | null> {
  const rows = await query<ChannelRow>(
    `SELECT ${CHANNEL_COLUMNS} FROM channels WHERE id = $1 LIMIT 1`,
    [channelId],
  );
  return rows[0] ? toChannel(rows[0]) : null;
}

export async function getVideoBackup(videoId: string): Promise<Video | null> {
  const rows = await query<VideoRow>(
    `SELECT ${VIDEO_COLUMNS} FROM videos WHERE id = $1 LIMIT 1`,
    [videoId],
  );
  return rows[0] ? toVideo(rows[0]) : null;
}

export async function getCommentBackup(commentId: string): Promise<Comment | null> {
  const rows = await query<CommentRow>(
    `SELECT ${COMMENT_COLUMNS} FROM comments WHERE id = $1 LIMIT 1`,
    [commentId],
  );
  return rows[0] ? toComment(rows[0]) : null;
}

export async function getBackupJob(jobId: number): Promise<BackupJob | null> {
  const rows = await query<BackupJobRow>(
    `SELECT ${BACKUP_JOB_COLUMNS} FROM backup_jobs WHERE id = $1 LIMIT 1`,
    [jobId],
  );
  return rows[0] ? toBackupJob(rows[0]) : null;
}

export async function listBackupJobs(filter: {
  channelId?: string;
  videoId?: string;
  status?: BackupJobStatus;
  limit?: number;
} = {}): Promise<BackupJob[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (filter.channelId) {
    params.push(filter.channelId);
    conditions.push(`channel_id = $${params.length}`);
  }
  if (filter.videoId) {
    params.push(filter.videoId);
    conditions.push(`video_id = $${params.length}`);
  }
  if (filter.status) {
    params.push(filter.status);
    conditions.push(`status = $${params.length}`);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const limit = filter.limit === undefined ? null : Math.min(100, Math.max(1, Math.trunc(filter.limit)));
  if (limit !== null) params.push(limit);
  const limitSql = limit === null ? "" : ` LIMIT $${params.length}`;
  const rows = await query<BackupJobRow>(
    `SELECT ${BACKUP_JOB_COLUMNS} FROM backup_jobs ${where} ORDER BY created_at DESC, id DESC${limitSql}`,
    params,
  );
  return rows.map(toBackupJob);
}

async function upsertChannelPlaceholder(
  tx: TransactionQuery,
  channelId: string,
  status: SyncStatus,
  error: string | null = null,
  source: ChannelSource = {},
): Promise<void> {
  const syncedAt = status === "synced" ? new Date() : null;
  await tx(
    `INSERT INTO channels
       (id, handle, username, custom_name, title, sync_status, sync_error,
        last_synced_at, backed_up_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, NOW())
     ON CONFLICT (id) DO UPDATE SET
       handle = COALESCE(channels.handle, EXCLUDED.handle),
       username = COALESCE(channels.username, EXCLUDED.username),
       custom_name = COALESCE(channels.custom_name, EXCLUDED.custom_name),
       title = CASE WHEN channels.title = '' THEN EXCLUDED.title ELSE channels.title END,
       sync_status = CASE
         WHEN EXCLUDED.sync_status = 'unsynced' AND channels.sync_status <> 'unsynced'
         THEN channels.sync_status
         ELSE EXCLUDED.sync_status
       END,
       sync_error = CASE
         WHEN EXCLUDED.sync_status = 'unsynced' AND channels.sync_status <> 'unsynced'
         THEN channels.sync_error
         ELSE EXCLUDED.sync_error
       END,
       last_synced_at = CASE
         WHEN EXCLUDED.sync_status = 'synced' THEN NOW()
         ELSE channels.last_synced_at
       END,
       backed_up_at = CASE
         WHEN EXCLUDED.sync_status = 'synced' THEN NOW()
         ELSE channels.backed_up_at
       END,
       updated_at = NOW()`,
    [
      channelId,
      source.handle ?? null,
      source.username ?? null,
      source.customName ?? null,
      source.title ?? "",
      status,
      error,
      syncedAt,
    ],
  );
}

async function upsertVideoPlaceholder(
  tx: TransactionQuery,
  videoId: string,
  channelId: string | null,
  status: SyncStatus,
  error: string | null = null,
): Promise<void> {
  if (channelId) await upsertChannelPlaceholder(tx, channelId, "unsynced");
  const syncedAt = status === "synced" ? new Date() : null;
  await tx(
    `INSERT INTO videos
       (id, channel_id, sync_status, sync_error, last_synced_at, backed_up_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $5, NOW())
     ON CONFLICT (id) DO UPDATE SET
       channel_id = COALESCE(videos.channel_id, EXCLUDED.channel_id),
       sync_status = EXCLUDED.sync_status,
       sync_error = EXCLUDED.sync_error,
       last_synced_at = CASE
         WHEN EXCLUDED.sync_status = 'synced' THEN NOW()
         ELSE videos.last_synced_at
       END,
       backed_up_at = CASE
         WHEN EXCLUDED.sync_status = 'synced' THEN NOW()
         ELSE videos.backed_up_at
       END,
       updated_at = NOW()`,
    [videoId, channelId, status, error, syncedAt],
  );
}

async function upsertChannelResource(
  tx: TransactionQuery,
  channel: YouTubeChannelResource,
  status: SyncStatus = "synced",
): Promise<void> {
  const existing = await tx<{ description: string | null; backed_up_at: Date | null; subscriber_count: DatabaseBigInt | null }>(
    "SELECT description, backed_up_at, subscriber_count FROM channels WHERE id = $1 LIMIT 1",
    [channel.id],
  );
  const previous = existing[0];
  const nextDescription = channel.description ?? previous?.description ?? null;
  if (previous?.backed_up_at && previous.description !== nextDescription) {
    await recordNotification(tx, {
      type: "description_changed",
      message: `Description changed for channel ${channel.title || channel.id}`,
      channelId: channel.id,
    });
  }

  await tx(
    `INSERT INTO channels
       (id, handle, username, custom_name, title, description, avatar_url, banner_url,
        subscriber_count, video_count, view_count, social_links, sync_status,
        last_synced_at, raw, backed_up_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb,
             $14, CASE WHEN $14 = 'synced' THEN NOW() ELSE NULL END,
             $13::jsonb, CASE WHEN $14 = 'synced' THEN NOW() ELSE NULL END, NOW())
     ON CONFLICT (id) DO UPDATE SET
       handle = COALESCE(EXCLUDED.handle, channels.handle),
       username = COALESCE(EXCLUDED.username, channels.username),
       custom_name = COALESCE(EXCLUDED.custom_name, channels.custom_name),
       title = CASE WHEN EXCLUDED.title = '' THEN channels.title ELSE EXCLUDED.title END,
       description = COALESCE(EXCLUDED.description, channels.description),
       avatar_url = COALESCE(EXCLUDED.avatar_url, channels.avatar_url),
       banner_url = COALESCE(EXCLUDED.banner_url, channels.banner_url),
       subscriber_count = COALESCE(EXCLUDED.subscriber_count, channels.subscriber_count),
       video_count = COALESCE(EXCLUDED.video_count, channels.video_count),
       view_count = COALESCE(EXCLUDED.view_count, channels.view_count),
       social_links = CASE
         WHEN EXCLUDED.social_links = '[]'::jsonb AND channels.social_links <> '[]'::jsonb
         THEN channels.social_links
         ELSE EXCLUDED.social_links
       END,
       sync_status = CASE
         WHEN $14 = 'unsynced' AND channels.sync_status <> 'unsynced'
         THEN channels.sync_status
         ELSE $14
       END,
       sync_error = CASE
         WHEN $14 = 'unsynced' AND channels.sync_status <> 'unsynced'
         THEN channels.sync_error
         ELSE NULL
       END,
       last_synced_at = CASE WHEN $14 = 'synced' THEN NOW() ELSE channels.last_synced_at END,
       raw = COALESCE(EXCLUDED.raw, channels.raw),
       backed_up_at = CASE WHEN $14 = 'synced' THEN NOW() ELSE channels.backed_up_at END,
       updated_at = NOW()`,
    [
      channel.id,
      channel.handle,
      channel.username,
      channel.customName,
      channel.title,
      channel.description,
      channel.avatarUrl,
      channel.bannerUrl,
      channel.subscriberCount,
      channel.videoCount,
      channel.viewCount,
      JSON.stringify(channel.socialLinks),
      JSON.stringify(channel.raw ?? {}),
      status,
    ],
  );
  const previousSubscribers = Number(previous?.subscriber_count ?? 0);
  const nextSubscribers = channel.subscriberCount ?? previousSubscribers;
  const subscriberDelta = Math.max(0, nextSubscribers - previousSubscribers);
  if (previous?.backed_up_at && previous.subscriber_count !== null && subscriberDelta > 0) {
    await recordActivityEvent(tx, {
      type: "subscriber_changed",
      resourceId: channel.id,
      message: `${subscriberDelta} new subscribers`,
      value: subscriberDelta,
    });
  }
}

async function upsertVideoResource(
  tx: TransactionQuery,
  video: YouTubeVideoResource,
): Promise<boolean> {
  const existing = await tx<{ description: string | null; backed_up_at: Date | null; like_count: DatabaseBigInt | null }>(
    "SELECT description, backed_up_at, like_count FROM videos WHERE id = $1 LIMIT 1",
    [video.id],
  );
  const previous = existing[0];
  const nextDescription = video.description ?? previous?.description ?? null;
  if (video.channelId) await upsertChannelPlaceholder(tx, video.channelId, "unsynced");

  if (previous?.backed_up_at && previous.description !== nextDescription) {
    await recordNotification(tx, {
      type: "description_changed",
      message: `Description changed for video ${video.title || video.id}`,
      videoId: video.id,
      channelId: video.channelId,
    });
  }

  await tx(
    `INSERT INTO videos
       (id, channel_id, title, description, thumbnail_url, duration_seconds,
        view_count, like_count, dislike_count, published_at, sync_status,
        last_synced_at, raw, backed_up_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'synced', NOW(),
             $11::jsonb, NOW(), NOW())
     ON CONFLICT (id) DO UPDATE SET
       channel_id = COALESCE(EXCLUDED.channel_id, videos.channel_id),
       title = CASE WHEN EXCLUDED.title = '' THEN videos.title ELSE EXCLUDED.title END,
       description = COALESCE(EXCLUDED.description, videos.description),
       thumbnail_url = COALESCE(EXCLUDED.thumbnail_url, videos.thumbnail_url),
       duration_seconds = COALESCE(EXCLUDED.duration_seconds, videos.duration_seconds),
       view_count = COALESCE(EXCLUDED.view_count, videos.view_count),
       like_count = COALESCE(EXCLUDED.like_count, videos.like_count),
       dislike_count = COALESCE(EXCLUDED.dislike_count, videos.dislike_count),
       published_at = COALESCE(EXCLUDED.published_at, videos.published_at),
       sync_status = 'synced',
       sync_error = NULL,
       last_synced_at = NOW(),
       raw = COALESCE(EXCLUDED.raw, videos.raw),
       backed_up_at = NOW(),
       updated_at = NOW()`,
    [
      video.id,
      video.channelId,
      video.title,
      video.description,
      video.thumbnailUrl,
      video.durationSeconds,
      video.viewCount,
      video.likeCount,
      video.dislikeCount,
      video.publishedAt,
      JSON.stringify(video.raw ?? {}),
    ],
  );
  const previousLikes = Number(previous?.like_count ?? 0);
  const nextLikes = video.likeCount ?? previousLikes;
  const likeDelta = Math.max(0, nextLikes - previousLikes);
  if (previous?.backed_up_at && previous.like_count !== null && likeDelta > 0) {
    await recordActivityEvent(tx, {
      type: "like_changed",
      resourceId: video.id,
      message: `${likeDelta} new likes on ${video.title || video.id}`,
      value: likeDelta,
    });
  }
  return !previous?.backed_up_at;
}

async function upsertCommentResource(
  tx: TransactionQuery,
  comment: YouTubeCommentResource,
): Promise<boolean> {
  const existing = await tx<{ backed_up_at: Date | null }>(
    "SELECT backed_up_at FROM comments WHERE id = $1 LIMIT 1",
    [comment.id],
  );
  const isNew = !existing[0] || !existing[0].backed_up_at;

  if (comment.parentId && comment.parentId !== comment.id) {
    // comments.parent_id is a self-reference. Create a minimal parent first;
    // the real top-level payload updates it later when it is present.
    await tx(
      `INSERT INTO comments (id, video_id, parent_id, text)
       VALUES ($1, $2, NULL, '')
       ON CONFLICT (id) DO NOTHING`,
      [comment.parentId, comment.videoId],
    );
  }
  await tx(
    `INSERT INTO comments
       (id, video_id, parent_id, author_name, author_profile_image_url,
        author_channel_id, text, like_count, reply_count, published_at, raw, backed_up_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, NOW(), NOW())
     ON CONFLICT (id) DO UPDATE SET
       video_id = EXCLUDED.video_id,
       parent_id = EXCLUDED.parent_id,
       author_name = COALESCE(EXCLUDED.author_name, comments.author_name),
       author_profile_image_url = COALESCE(EXCLUDED.author_profile_image_url, comments.author_profile_image_url),
       author_channel_id = COALESCE(EXCLUDED.author_channel_id, comments.author_channel_id),
       text = CASE WHEN EXCLUDED.text = '' THEN comments.text ELSE EXCLUDED.text END,
       like_count = COALESCE(EXCLUDED.like_count, comments.like_count),
       reply_count = COALESCE(EXCLUDED.reply_count, comments.reply_count),
       published_at = COALESCE(EXCLUDED.published_at, comments.published_at),
       raw = COALESCE(EXCLUDED.raw, comments.raw),
       backed_up_at = NOW(),
       updated_at = NOW(),
       deleted_at = NULL`,
    [
      comment.id,
      comment.videoId,
      comment.parentId,
      comment.authorName,
      comment.authorProfileImageUrl,
      comment.authorChannelId,
      comment.text,
      comment.likeCount,
      comment.replyCount,
      comment.publishedAt,
      JSON.stringify(comment.raw ?? {}),
    ],
  );
  return isNew;
}

async function upsertCommentResources(
  tx: TransactionQuery,
  comments: readonly YouTubeCommentResource[],
): Promise<number> {
  const byId = new Map<string, YouTubeCommentResource>();
  for (const comment of comments) byId.set(comment.id, comment);
  const unique = [...byId.values()];
  const ordered = [
    ...unique.filter((comment) => !comment.parentId),
    ...unique.filter((comment) => comment.parentId),
  ];
  let newComments = 0;
  for (const comment of ordered) {
    if (await upsertCommentResource(tx, comment)) newComments += 1;
  }
  return newComments;
}

/** Public transactional persistence helpers are useful to route/service tests. */
export async function upsertChannelRecord(
  channel: YouTubeChannelResource,
  status: SyncStatus = "synced",
): Promise<void> {
  await withTransaction((tx) => upsertChannelResource(tx, channel, status));
}

export async function upsertVideoRecord(video: YouTubeVideoResource): Promise<boolean> {
  return withTransaction((tx) => upsertVideoResource(tx, video));
}

export async function upsertCommentRecords(
  comments: readonly YouTubeCommentResource[],
): Promise<number> {
  return withTransaction((tx) => upsertCommentResources(tx, comments));
}

export async function markChannelSyncStatus(
  channelId: string,
  status: SyncStatus,
  error: string | null = null,
  source: ChannelSource = {},
): Promise<void> {
  await withTransaction((tx) => upsertChannelPlaceholder(tx, channelId, status, error, source));
}

export async function markVideoSyncStatus(
  videoId: string,
  status: SyncStatus,
  channelId: string | null = null,
  error: string | null = null,
): Promise<void> {
  await withTransaction((tx) => upsertVideoPlaceholder(tx, videoId, channelId, status, error));
}

async function createBackupJob(channelId: string | null, videoId: string | null): Promise<number> {
  const rows = await query<BackupJobRow>(
    `INSERT INTO backup_jobs (channel_id, video_id, status, started_at)
     VALUES ($1, $2, 'running', NOW())
     RETURNING ${BACKUP_JOB_COLUMNS}`,
    [channelId, videoId],
  );
  if (!rows[0]) throw new Error("Unable to create backup job");
  return rows[0].id;
}

async function finishBackupJob(
  jobId: number,
  status: BackupJobStatus,
  error: string | null,
): Promise<void> {
  await query(
    `UPDATE backup_jobs SET status = $2, error = $3, finished_at = NOW(), updated_at = NOW()
     WHERE id = $1`,
    [jobId, status, error],
  );
}

function makeIssue(
  resource: BackupIssue["resource"],
  id: string | undefined,
  error: unknown,
): BackupIssue {
  return { resource, id, message: errorMessage(error) };
}

async function makeBackupResult(
  jobId: number | null,
  status: BackupJobStatus,
  channelId: string | null,
  videoId: string | null,
  errors: BackupIssue[],
): Promise<BackupResult> {
  const [channel, video, videos] = await Promise.all([
    channelId ? getChannelBackup(channelId) : Promise.resolve(null),
    videoId ? getVideoBackup(videoId) : Promise.resolve(null),
    channelId && !videoId
      ? query<VideoRow>(
          `SELECT ${VIDEO_COLUMNS} FROM videos WHERE channel_id = $1
           ORDER BY COALESCE(backed_up_at, created_at) DESC, id ASC`,
          [channelId],
        ).then((rows) => rows.map(toVideo))
      : Promise.resolve([]),
  ]);
  return {
    jobId,
    status,
    channelId,
    videoId,
    channel,
    video,
    videos,
    errors,
    error: errors[0]?.message ?? null,
  };
}

function commentsFromThreads(
  threads: readonly YouTubeCommentThreadResource[],
): YouTubeCommentResource[] {
  return threads.flatMap((thread) => [thread.topLevel, ...thread.replies]);
}

export async function markDeletedComments(
  videoId: string,
  seenCommentIds: Set<string>,
  recordEvents: boolean,
  videoTitle?: string,
): Promise<void> {
  if (seenCommentIds.size === 0) return;
  await withTransaction(async (tx) => {
    const rows = await tx<{ id: string }>(
      `UPDATE comments SET deleted_at = NOW(), updated_at = NOW()
       WHERE video_id = $1 AND deleted_at IS NULL AND id <> ALL($2::text[])
       RETURNING id`,
      [videoId, [...seenCommentIds]],
    );
    if (recordEvents && rows.length > 0) {
      await recordNotification(tx, {
        type: "comment_deleted",
        message: `${rows.length} comments deleted on YouTube for ${videoTitle || videoId}`,
        videoId,
      });
    }
  });
}

async function backupCommentPages(
  videoId: string,
  options: BackupOptions,
  errors: BackupIssue[],
  recordEvents: boolean,
  videoTitle?: string,
): Promise<void> {
  const seenCommentIds = new Set<string>();
  let complete = true;
  let newCommentCount = 0;
  await getVideoCommentThreads(videoId, {
    ...options,
    onPage: async (threads) => {
      for (const thread of threads) {
        if (thread.error) {
          complete = false;
          errors.push(makeIssue("comment", thread.id, thread.error));
        }
      }
      const comments = commentsFromThreads(threads);
      for (const comment of comments) seenCommentIds.add(comment.id);
      if (comments.length > 0) newCommentCount += await upsertCommentRecords(comments);
    },
  });
  if (!complete) return;

  await markDeletedComments(videoId, seenCommentIds, recordEvents, videoTitle);
  if (recordEvents && newCommentCount > 0) {
    await withTransaction(async (tx) => {
      if (recordEvents) {
        await recordNotification(tx, {
          type: "comment_added",
          message: `${newCommentCount} new comments on ${videoTitle || videoId}`,
          videoId,
        });
      }
      await recordActivityEvent(tx, {
        type: "comment_added",
        resourceId: videoId,
        message: `${newCommentCount} new comments on ${videoTitle || videoId}`,
        value: newCommentCount,
      });
    });
  }
}

async function backupVideoById(
  videoId: string,
  options: BackupOptions,
): Promise<BackupResult> {
  const errors: BackupIssue[] = [];
  const previousVideo = await getVideoBackup(videoId);
  const hadPreviousBackup = Boolean(previousVideo?.backedUpAt);
  await markVideoSyncStatus(videoId, "syncing");
  const jobId = await createBackupJob(null, videoId);

  let details: YouTubeVideoResource | null = null;
  try {
    details = await getVideoDetails(videoId, options);
    if (!details) throw new Error(`YouTube video not found: ${videoId}`);
    const isNewVideo = await upsertVideoRecord(details);
    if (isNewVideo) {
      await withTransaction((tx) => recordNotification(tx, {
        type: "video_synced",
        message: `New video synced: ${details!.title || details!.id}`,
        videoId: details!.id,
        channelId: details!.channelId,
      }));
    }
  } catch (error) {
    const message = errorMessage(error);
    errors.push(makeIssue("video", videoId, error));
    await markVideoSyncStatus(videoId, "failed", details?.channelId ?? null, message);
    await finishBackupJob(jobId, "failed", message);
    return makeBackupResult(jobId, "failed", details?.channelId ?? null, videoId, errors);
  }

  if (details.channelId) {
    try {
      // Resolve the canonical channel and retain rich metadata when available.
      // A single-video import must not mark a channel-wide backup as complete.
      const channel = await resolveChannel(
        { kind: "channel", id: details.channelId },
        options,
      );
      await upsertChannelRecord(channel, "unsynced");
    } catch (error) {
      errors.push(makeIssue("channel", details.channelId, error));
    }
  }

  try {
    await backupCommentPages(videoId, options, errors, hadPreviousBackup, details.title);
  } catch (error) {
    errors.push(makeIssue("comment", videoId, error));
  }

  if (options.downloadMedia) {
    try {
      const media = await downloadVideoMedia(videoId, options.mediaOptions);
      if (media.status === "failed" && media.error) {
        errors.push({ resource: "media", id: videoId, message: media.error });
      }
    } catch (error) {
      errors.push(makeIssue("media", videoId, error));
    }
  }

  const status: BackupJobStatus = errors.length > 0 ? "partial" : "completed";
  const message = errors[0]?.message ?? null;
  await finishBackupJob(jobId, status, message);
  return makeBackupResult(jobId, status, details.channelId, videoId, errors);
}

export async function importVideoBackup(
  input: BackupInput,
  options: BackupOptions = {},
): Promise<BackupResult> {
  const parsed = typeof input === "string" ? parseYouTubeUrlOrThrow(input) : input;
  if (parsed.kind !== "video") throw new Error("A YouTube video URL is required");
  return backupVideoById(parsed.id, options);
}

export async function refreshVideoBackup(
  videoId: string,
  options: BackupOptions = {},
): Promise<BackupResult> {
  if (!videoId.trim()) throw new Error("A YouTube video ID is required");
  return backupVideoById(videoId, options);
}

async function backupChannel(
  parsed: Extract<YouTubeUrlResult, { kind: "channel" }>,
  options: BackupOptions,
): Promise<BackupResult> {
  const source: ChannelSource = {
    handle: parsed.handle,
    username: parsed.username,
    customName: parsed.customName,
  };
  let channel: YouTubeChannelResource;
  try {
    channel = await resolveChannel(parsed, options);
  } catch (error) {
    const message = errorMessage(error);
    const jobChannelId = parsed.id.startsWith("UC") ? parsed.id : null;
    if (jobChannelId) await markChannelSyncStatus(jobChannelId, "failed", message, source);
    const jobId = await createBackupJob(jobChannelId, null);
    await finishBackupJob(jobId, "failed", message);
    return makeBackupResult(
      jobId,
      "failed",
      jobChannelId,
      null,
      [makeIssue("channel", parsed.id, error)],
    );
  }

  const channelId = channel.id;
  const channelSource: ChannelSource = {
    handle: source.handle ?? channel.handle ?? null,
    username: source.username ?? channel.username ?? null,
    customName: source.customName ?? channel.customName ?? null,
    title: channel.title,
  };
  await markChannelSyncStatus(channelId, "syncing", null, channelSource);
  const jobId = await createBackupJob(channelId, null);
  const errors: BackupIssue[] = [];

  try {
    // Metadata is saved while the channel remains syncing until every upload
    // and comment page has been processed.
    await upsertChannelRecord(channel, "syncing");
  } catch (error) {
    const message = errorMessage(error);
    await markChannelSyncStatus(channelId, "failed", message, channelSource);
    await finishBackupJob(jobId, "failed", message);
    return makeBackupResult(jobId, "failed", channelId, null, [makeIssue("channel", channelId, error)]);
  }

  const uploads: YouTubeVideoResource[] = [];
  try {
    await getChannelUploads(channelId, {
      ...options,
      channel,
      onPage: (page) => {
        uploads.push(...page);
      },
    });
  } catch (error) {
    // onPage has already handed earlier pages to the backup loop. Keep those
    // successful records and mark the overall import as partial below.
    errors.push(makeIssue("channel", channelId, error));
  }

  const uniqueUploads = deduplicateById(uploads, (video) => video.id);
  const previousBackupIds = new Set<string>();
  if (uniqueUploads.length > 0) {
    const rows = await query<{ id: string }>(
      "SELECT id FROM videos WHERE id = ANY($1::text[]) AND backed_up_at IS NOT NULL",
      [uniqueUploads.map((video) => video.id)],
    );
    for (const row of rows) previousBackupIds.add(row.id);
  }
  let successfulVideos = 0;
  let newVideoCount = 0;
  for (const batch of chunkArray(uniqueUploads, 50)) {
    const ids = batch.map((upload) => upload.id);
    await withTransaction(async (tx) => {
      for (const id of ids) {
        // Placeholders make failed items visible without destroying old rows.
        await upsertVideoPlaceholder(tx, id, channelId, "syncing");
      }
    });

    let details: YouTubeVideoResource[];
    try {
      details = await getVideosDetails(ids, options);
    } catch (error) {
      for (const id of ids) {
        errors.push(makeIssue("video", id, error));
        await markVideoSyncStatus(id, "failed", channelId, errorMessage(error));
      }
      continue;
    }
    const detailsById = new Map(details.map((video) => [video.id, video]));

    for (const upload of batch) {
      const detail = detailsById.get(upload.id);
      if (!detail) {
        const error = new Error(`YouTube video metadata was not returned: ${upload.id}`);
        errors.push(makeIssue("video", upload.id, error));
        await markVideoSyncStatus(upload.id, "failed", channelId, error.message);
        continue;
      }
      const video = detail.channelId
        ? detail
        : { ...detail, channelId, channelTitle: detail.channelTitle ?? channel.title };
      try {
        if (await upsertVideoRecord(video)) newVideoCount += 1;
        successfulVideos += 1;
      } catch (error) {
        errors.push(makeIssue("video", upload.id, error));
        await markVideoSyncStatus(upload.id, "failed", channelId, errorMessage(error));
        continue;
      }

      try {
        await backupCommentPages(
          upload.id,
          options,
          errors,
          previousBackupIds.has(upload.id),
          video.title || upload.title,
        );
      } catch (error) {
        errors.push(makeIssue("comment", upload.id, error));
      }

      if (options.downloadMedia) {
        try {
          const media = await downloadVideoMedia(upload.id, options.mediaOptions);
          if (media.status === "failed" && media.error) {
            errors.push({ resource: "media", id: upload.id, message: media.error });
          }
        } catch (error) {
          errors.push(makeIssue("media", upload.id, error));
        }
      }
    }
  }

  if (newVideoCount > 0) {
    await withTransaction((tx) => recordNotification(tx, {
      type: "video_synced",
      message: `${newVideoCount} new videos synced on channel ${channel.title || channelId}`,
      channelId,
    }));
  }

  const channelFailed = errors.length > 0;
  const channelMessage = errors[0]?.message ?? null;
  await markChannelSyncStatus(
    channelId,
    channelFailed ? "failed" : "synced",
    channelMessage,
    channelSource,
  );
  const jobStatus: BackupJobStatus = channelFailed
    ? successfulVideos > 0
      ? "partial"
      : "failed"
    : "completed";
  await finishBackupJob(jobId, jobStatus, channelMessage);
  return makeBackupResult(jobId, jobStatus, channelId, null, errors);
}

export async function importChannelBackup(
  input: BackupInput,
  options: BackupOptions = {},
): Promise<BackupResult> {
  const parsed = typeof input === "string" ? parseYouTubeUrlOrThrow(input) : input;
  if (parsed.kind !== "channel") throw new Error("A YouTube channel URL is required");
  return backupChannel(parsed, options);
}

/** Channel-wide synchronization always uses the uploads playlist, not search. */
export async function refreshChannelBackup(
  channelId: string,
  options: BackupOptions = {},
): Promise<BackupResult> {
  if (!channelId.trim()) throw new Error("A YouTube channel ID is required");
  return backupChannel({ kind: "channel", id: channelId }, options);
}

export const syncChannelBackup = refreshChannelBackup;
export const synchronizeChannelBackup = refreshChannelBackup;

export async function deleteVideoBackup(videoId: string): Promise<boolean> {
  // Remove the S3 object as well as the database row. A storage outage must not
  // leave a saved backup pointing at an object that can no longer be deleted.
  try {
    await deleteMediaObject(videoId);
  } catch {
    // Metadata deletion still proceeds; the media status remains available for
    // operators to retry or clean up through FilePot.
  }
  const rows = await query<{ id: string }>(
    "DELETE FROM videos WHERE id = $1 RETURNING id",
    [videoId],
  );
  return rows.length > 0;
}

/** Remove all saved records for a channel while retaining the channel row. */
export async function deleteChannelVideosBackup(channelId: string): Promise<number> {
  const rows = await query<{ id: string }>(
    "DELETE FROM videos WHERE channel_id = $1 RETURNING id",
    [channelId],
  );
  return rows.length;
}

// Keep these imports/types visible to consumers that build route-level status
// responses without needing to duplicate the database union definitions.
export type { MediaStatus };
export type { YouTubeVideoResource, YouTubeChannelResource, YouTubeCommentResource };
