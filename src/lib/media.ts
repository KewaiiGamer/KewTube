import "server-only";

import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { promisify } from "node:util";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  type GetObjectCommandOutput,
} from "@aws-sdk/client-s3";

import { query } from "./db";
import { getFilePotSettings, isFilePotConfigured } from "./settings";
import type { FilePotSettings, MediaDownloadResult, MediaStatus } from "./types";

const execFileAsync = promisify(execFile);

export interface DownloadVideoMediaOptions {
  settings?: FilePotSettings;
  s3Client?: S3Client;
  downloadDirectory?: string;
  ytDlpPath?: string;
  /** Inject a downloader in tests without changing the production yt-dlp path. */
  downloader?: (videoId: string, directory: string) => Promise<string>;
}

export interface FilePotConnectionResult {
  configured: boolean;
  ok: boolean;
  error: string | null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createFilePotS3Client(settings: FilePotSettings): S3Client {
  return new S3Client({
    endpoint: settings.endpoint || undefined,
    region: settings.region || "us-east-1",
    forcePathStyle: settings.pathStyle,
    credentials:
      settings.accessKey && settings.secretKey
        ? { accessKeyId: settings.accessKey, secretAccessKey: settings.secretKey }
        : undefined,
  });
}

async function recordMediaStatus(
  videoId: string,
  status: MediaStatus,
  error: string | null = null,
): Promise<void> {
  await query(
    `INSERT INTO videos (id, media_status, media_error, media_updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (id) DO UPDATE SET
       media_status = EXCLUDED.media_status,
       media_error = EXCLUDED.media_error,
       media_updated_at = NOW()`,
    [videoId, status, error],
  );
}

async function recordReadyMedia(
  videoId: string,
  objectKey: string,
  contentType: string,
  sizeBytes: number,
): Promise<void> {
  await query(
    `UPDATE videos SET
       media_status = 'ready',
       media_object_key = $2,
       media_content_type = $3,
       media_size_bytes = $4,
       media_error = NULL,
       media_updated_at = NOW()
     WHERE id = $1`,
    [videoId, objectKey, contentType, sizeBytes],
  );
}

function contentTypeForFile(filePath: string): string {
  switch (extname(filePath).toLowerCase()) {
    case ".mp4":
      return "video/mp4";
    case ".webm":
      return "video/webm";
    case ".mkv":
      return "video/x-matroska";
    case ".mov":
      return "video/quicktime";
    case ".m4v":
      return "video/mp4";
    default:
      return "application/octet-stream";
  }
}

async function findDownloadedFile(directory: string): Promise<string | null> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: { path: string; size: number }[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if ([".part", ".ytdl", ".tmp"].includes(extname(entry.name))) continue;
    const path = join(directory, entry.name);
    const information = await stat(path);
    if (information.size > 0) files.push({ path, size: information.size });
  }
  files.sort((left, right) => right.size - left.size);
  return files[0]?.path ?? null;
}

async function runYtDlp(
  videoId: string,
  directory: string,
  ytDlpPath: string,
): Promise<string> {
  const outputTemplate = join(directory, `${videoId}.%(ext)s`);
  await execFileAsync(
    ytDlpPath,
    [
      "--no-playlist",
      "--no-progress",
      "--no-part",
      "--merge-output-format",
      "mp4",
      "--output",
      outputTemplate,
      `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
    ],
    { maxBuffer: 4 * 1024 * 1024 },
  );
  const file = await findDownloadedFile(directory);
  if (!file) throw new Error("yt-dlp completed without producing a media file");
  return file;
}

/**
 * Download one video with yt-dlp and put the resulting bytes in FilePot S3.
 * Media errors are recorded on the video and returned to the caller; metadata
 * and comments from an earlier backup are never removed by a media failure.
 */
export async function downloadVideoMedia(
  videoId: string,
  options: DownloadVideoMediaOptions = {},
): Promise<MediaDownloadResult> {
  if (!videoId.trim()) throw new Error("A YouTube video ID is required");
  await recordMediaStatus(videoId, "pending");
  const settings = options.settings ?? (await getFilePotSettings());
  if (!isFilePotConfigured(settings)) {
    await recordMediaStatus(videoId, "not_configured");
    return {
      videoId,
      status: "not_configured",
      objectKey: null,
      contentType: null,
      sizeBytes: null,
      error: null,
    };
  }

  await recordMediaStatus(videoId, "downloading");
  const directory = options.downloadDirectory
    ? options.downloadDirectory
    : await mkdtemp(join(tmpdir(), "kewtube-media-"));
  const temporaryDirectory = options.downloadDirectory ? null : directory;
  if (options.downloadDirectory) await mkdir(directory, { recursive: true });
  let objectKey: string | null = null;
  try {
    const filePath = options.downloader
      ? await options.downloader(videoId, directory)
      : await runYtDlp(videoId, directory, options.ytDlpPath ?? "yt-dlp");
    const information = await stat(filePath);
    const contentType = contentTypeForFile(filePath);
    objectKey = `videos/${videoId}/${basename(filePath)}`;
    const client = options.s3Client ?? createFilePotS3Client(settings);
    await client.send(
      new PutObjectCommand({
        Bucket: settings.bucket,
        Key: objectKey,
        // Stream large videos instead of buffering the entire file in memory.
        Body: createReadStream(filePath),
        ContentType: contentType,
        ContentLength: information.size,
      }),
    );
    await recordReadyMedia(videoId, objectKey, contentType, information.size);
    return {
      videoId,
      status: "ready",
      objectKey,
      contentType,
      sizeBytes: information.size,
      error: null,
    };
  } catch (error) {
    const message = errorMessage(error);
    await recordMediaStatus(videoId, "failed", message);
    return {
      videoId,
      status: "failed",
      objectKey,
      contentType: null,
      sizeBytes: null,
      error: message,
    };
  } finally {
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Fetch the stored object, forwarding an optional HTTP Range header to S3. */
export async function getMediaObject(
  videoId: string,
  range?: string | null,
): Promise<GetObjectCommandOutput | null> {
  const settings = await getFilePotSettings();
  if (!isFilePotConfigured(settings)) return null;
  const rows = await query<{ media_object_key: string | null; media_status: MediaStatus }>(
    "SELECT media_object_key, media_status FROM videos WHERE id = $1 LIMIT 1",
    [videoId],
  );
  const row = rows[0];
  if (!row || row.media_status !== "ready" || !row.media_object_key) return null;
  const normalizedRange = range?.trim();
  return createFilePotS3Client(settings).send(
    new GetObjectCommand({
      Bucket: settings.bucket,
      Key: row.media_object_key,
      Range: normalizedRange || undefined,
    }),
  );
}

/** Delete the stored object when its video backup is removed. */
export async function deleteMediaObject(videoId: string): Promise<void> {
  const settings = await getFilePotSettings();
  if (!isFilePotConfigured(settings)) return;
  const rows = await query<{ media_object_key: string | null }>(
    "SELECT media_object_key FROM videos WHERE id = $1 LIMIT 1",
    [videoId],
  );
  const objectKey = rows[0]?.media_object_key;
  if (!objectKey) return;
  await createFilePotS3Client(settings).send(
    new DeleteObjectCommand({ Bucket: settings.bucket, Key: objectKey }),
  );
  await query(
    `UPDATE videos SET media_status = 'not_configured', media_object_key = NULL,
       media_content_type = NULL, media_size_bytes = NULL, media_error = NULL,
       media_updated_at = NOW() WHERE id = $1`,
    [videoId],
  );
}

/** Test FilePot without changing any saved media or metadata. */
export async function testFilePotConnection(
  settingsOverride?: FilePotSettings,
): Promise<FilePotConnectionResult> {
  const settings = settingsOverride ?? (await getFilePotSettings());
  if (!isFilePotConfigured(settings)) {
    return { configured: false, ok: false, error: "FilePot S3 is not configured" };
  }
  try {
    await createFilePotS3Client(settings).send(
      new HeadBucketCommand({ Bucket: settings.bucket }),
    );
    return { configured: true, ok: true, error: null };
  } catch (error) {
    return { configured: true, ok: false, error: errorMessage(error) };
  }
}
