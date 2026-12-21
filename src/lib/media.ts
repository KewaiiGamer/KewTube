import "server-only";

import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";

import { Upload } from "@aws-sdk/lib-storage";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  type GetObjectCommandOutput,
} from "@aws-sdk/client-s3";

import { getCurrentUser } from "./auth";
import { recordActivityEvent } from "./activity";
import { query } from "./db";
import { getOAuthAccessToken } from "./oauth-tokens";
import { getFilePotSettings, isFilePotConfigured } from "./settings";
import type { FilePotSettings, MediaDownloadResult, MediaStatus } from "./types";
import { describeS3Error } from "./s3-errors";
import { parseYtDlpProgress } from "./yt-dlp-progress";
import { getYouTubeStreamUrl } from "./youtube-player";

export interface DownloadVideoMediaOptions {
  settings?: FilePotSettings;
  s3Client?: S3Client;
  /** Use this directory as is (created if missing, kept afterwards). */
  downloadDirectory?: string;
  ytDlpPath?: string;
  /** Optional Netscape cookies file used when YouTube requires a bot check. */
  cookiesFile?: string;
  /** Google OAuth access token used for cookie-free player URL resolution. */
  accessToken?: string;
  /** Inject a downloader in tests without changing the production yt-dlp path. */
  downloader?: (videoId: string, directory: string) => Promise<string>;
}

export interface FilePotConnectionResult {
  configured: boolean;
  ok: boolean;
  error: string | null;
}

const MULTIPART_THRESHOLD = 8 * 1024 * 1024;
const MULTIPART_PART_SIZE = 8 * 1024 * 1024;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Parent of the per-download working directories: MEDIA_DOWNLOAD_DIR when set
 * (Docker uses /data/media on the app_data volume), otherwise the OS temporary
 * directory. Each download gets its own kewtube-media-* directory inside it.
 */
export function mediaDownloadRoot(): string {
  return process.env.MEDIA_DOWNLOAD_DIR?.trim() || tmpdir();
}

async function createDownloadDirectory(
  options: DownloadVideoMediaOptions,
): Promise<{ directory: string; temporary: boolean }> {
  if (options.downloadDirectory) {
    await mkdir(options.downloadDirectory, { recursive: true });
    return { directory: options.downloadDirectory, temporary: false };
  }
  const root = mediaDownloadRoot();
  await mkdir(root, { recursive: true });
  return { directory: await mkdtemp(join(root, "kewtube-media-")), temporary: true };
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
    `INSERT INTO videos (id, media_status, media_error, media_progress, media_progress_detail, media_updated_at)
     VALUES ($1, $2, $3,
       CASE WHEN $2 IN ('pending', 'downloading') THEN 0 WHEN $2 = 'not_configured' THEN NULL ELSE NULL END,
       CASE WHEN $2 = 'pending' THEN 'Waiting to download' WHEN $2 = 'downloading' THEN 'Starting download' WHEN $2 = 'failed' THEN $3 ELSE NULL END,
       NOW())
     ON CONFLICT (id) DO UPDATE SET
       media_status = EXCLUDED.media_status,
       media_error = EXCLUDED.media_error,
       media_progress = CASE
         WHEN $2 IN ('pending', 'downloading') THEN 0
         WHEN $2 = 'not_configured' THEN NULL
         ELSE videos.media_progress
       END,
       media_progress_detail = CASE
         WHEN $2 = 'pending' THEN 'Waiting to download'
         WHEN $2 = 'downloading' THEN 'Starting download'
         WHEN $2 = 'not_configured' THEN NULL
         WHEN $2 = 'failed' THEN $3
         ELSE videos.media_progress_detail
       END,
       media_updated_at = NOW()`,
    [videoId, status, error],
  );
}

async function recordMediaProgress(
  videoId: string,
  progress: number,
  detail: string,
): Promise<void> {
  await query(
    `UPDATE videos SET media_progress = $2, media_progress_detail = $3, media_updated_at = NOW()
     WHERE id = $1`,
    [videoId, Math.max(0, Math.min(100, Math.round(progress))), detail],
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
       media_progress = 100,
       media_progress_detail = 'Downloaded',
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
  onProgress?: (percent: number, detail: string) => void | Promise<void>,
  cookiesFile?: string,
  sourceUrl?: string,
): Promise<string> {
  const outputTemplate = join(directory, `${videoId}.%(ext)s`);
  const child = spawn(ytDlpPath, [
    "--no-playlist",
    "--newline",
    "--no-part",
    "--js-runtimes",
    "node",
    "--remote-components",
    "ejs:github",
    "--retries",
    "3",
    "--fragment-retries",
    "3",
    "--merge-output-format",
    "mp4",
    "--output",
    outputTemplate,
    ...(cookiesFile ? ["--cookies", cookiesFile] : []),
    sourceUrl ?? `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
  ], { stdio: ["ignore", "pipe", "pipe"] });

  let output = "";
  let pending = "";
  let progressQueue = Promise.resolve();
  const consume = (chunk: Buffer) => {
    const text = chunk.toString();
    output = (output + text).slice(-4 * 1024 * 1024);
    pending += text;
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? "";
    for (const line of lines) {
      const progress = parseYtDlpProgress(line);
      if (!progress || !onProgress) continue;
      progressQueue = progressQueue.then(() => onProgress(progress.percent, progress.detail)).catch(() => undefined);
    }
  };
  child.stdout.on("data", consume);
  child.stderr.on("data", consume);

  const exitCode = await new Promise<number>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
  await progressQueue;
  if (exitCode !== 0) {
    const detail = output.trim().split(/\r?\n/).slice(-3).join(" ");
    throw new Error(`yt-dlp exited with code ${exitCode}${detail ? `: ${detail}` : ""}`);
  }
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
  let temporaryDirectory: string | null = null;
  let objectKey: string | null = null;
  const cookiesFile = options.cookiesFile ?? process.env.YOUTUBE_COOKIES_FILE?.trim();
  let accessToken = options.accessToken ?? null;
  if (!accessToken && !options.downloader) {
    try {
      const user = await getCurrentUser();
      if (user) accessToken = await getOAuthAccessToken(user.id, "google");
    } catch {
      accessToken = null;
    }
  }
  try {
    if (cookiesFile && !existsSync(/* turbopackIgnore: true */ cookiesFile)) {
      throw new Error(`YOUTUBE_COOKIES_FILE does not exist: ${cookiesFile}`);
    }
    // Inside the try, so an unusable MEDIA_DOWNLOAD_DIR is recorded as a failed
    // download instead of leaving the video stuck in "downloading".
    const { directory, temporary } = await createDownloadDirectory(options);
    if (temporary) temporaryDirectory = directory;
    let sourceUrl: string | null = null;
    if (accessToken) {
      try {
        sourceUrl = await getYouTubeStreamUrl(videoId, accessToken);
      } catch {
        sourceUrl = null;
      }
    }
    const filePath = options.downloader
      ? await options.downloader(videoId, directory)
      : await runYtDlp(videoId, directory, options.ytDlpPath ?? "yt-dlp", async (percent, detail) => {
          await recordMediaProgress(videoId, percent, detail);
        }, cookiesFile, sourceUrl ?? undefined);
    const information = await stat(filePath);
    const contentType = contentTypeForFile(filePath);
    objectKey = `videos/${videoId}/${basename(filePath)}`;
    const client = options.s3Client ?? createFilePotS3Client(settings);
    if (information.size > MULTIPART_THRESHOLD) {
      const upload = new Upload({
        client,
        params: {
          Bucket: settings.bucket,
          Key: objectKey,
          Body: createReadStream(filePath),
          ContentType: contentType,
          ContentLength: information.size,
        },
        partSize: MULTIPART_PART_SIZE,
        queueSize: 2,
        leavePartsOnError: false,
      });
      await upload.done();
    } else {
      await client.send(
        new PutObjectCommand({
          Bucket: settings.bucket,
          Key: objectKey,
          Body: createReadStream(filePath),
          ContentType: contentType,
          ContentLength: information.size,
        }),
      );
    }
    await recordReadyMedia(videoId, objectKey, contentType, information.size);
    try {
      const titleRows = await query<{ title: string }>(
        "SELECT title FROM videos WHERE id = $1 LIMIT 1",
        [videoId],
      );
      await recordActivityEvent(query, {
        type: "video_downloaded",
        resourceId: videoId,
        message: `Downloaded ${titleRows[0]?.title || videoId}`,
      });
    } catch (activityError) {
      console.error("Unable to record download activity", activityError);
    }
    return {
      videoId,
      status: "ready",
      objectKey,
      contentType,
      sizeBytes: information.size,
      error: null,
    };
  } catch (error) {
    const message = await describeS3Error(error);
    await recordMediaStatus(videoId, "failed", message);
    try {
      await recordActivityEvent(query, {
        type: "download_failed",
        resourceId: videoId,
        message,
      });
    } catch (activityError) {
      console.error("Unable to record download failure activity", activityError);
    }
    return {
      videoId,
      status: "failed",
      objectKey,
      contentType: null,
      sizeBytes: null,
      error: message,
    };
  } finally {
    // Best-effort cleanup: a leftover directory must not turn a finished download into a failure.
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
    return { configured: true, ok: false, error: await describeS3Error(error) };
  }
}
