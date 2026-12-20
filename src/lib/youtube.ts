import "server-only";

import { parseYouTubeUrlOrThrow, type YouTubeUrlResult } from "./url";
import type {
  SocialLink,
  YouTubeChannelResource,
  YouTubeCommentResource,
  YouTubeCommentThreadResource,
  YouTubeSearchItem,
  YouTubeSearchResult,
  YouTubeVideoResource,
} from "./types";

export const YOUTUBE_API_BASE_URL = "https://youtube.googleapis.com/youtube/v3";
export const YOUTUBE_WEB_BASE_URL = "https://www.youtube.com";

export type YouTubeSearchType = "video" | "channel";
export type ChannelUrl = Extract<YouTubeUrlResult, { kind: "channel" }>;

export interface YouTubeClientOptions {
  /** Primarily useful for tests and for callers with a rotated key. */
  apiKey?: string;
  /** Optional owner OAuth token; enables owner-only fields such as dislikes. */
  accessToken?: string;
  fetch?: typeof fetch;
  baseUrl?: string;
}

export interface SearchYouTubeOptions extends YouTubeClientOptions {
  type?: YouTubeSearchType;
  maxResults?: number;
  pageToken?: string;
}

export interface YouTubePage<T> {
  items?: T[];
  nextPageToken?: string | null;
}

export class YouTubeApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "YouTubeApiError";
  }
}

type ApiRecord = Record<string, unknown>;

function asRecord(value: unknown): ApiRecord {
  return typeof value === "object" && value !== null ? (value as ApiRecord) : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function numberValue(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function booleanValue(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Follow nextPageToken until an API page has no continuation. Repeated tokens
 * and an unreasonable page count are treated as API errors instead of causing
 * an infinite loop or silently returning a partial channel backup.
 */
export async function collectPaginatedPages<T>(
  fetchPage: (pageToken: string | undefined) => Promise<YouTubePage<T>>,
  options: {
    maxPages?: number;
    onPage?: (items: T[]) => void | Promise<void>;
  } = {},
): Promise<T[]> {
  const maxPages = options.maxPages ?? 1000;
  const items: T[] = [];
  const seenTokens = new Set<string>();
  let pageToken: string | undefined;
  let pages = 0;

  do {
    if (pages >= maxPages) throw new Error(`YouTube pagination exceeded ${maxPages} pages`);
    const page = await fetchPage(pageToken);
    pages += 1;
    const pageItems = page.items ?? [];
    items.push(...pageItems);
    await options.onPage?.(pageItems);
    const next = stringValue(page.nextPageToken);
    if (!next) break;
    if (seenTokens.has(next) || next === pageToken) {
      throw new Error("YouTube API returned a repeated nextPageToken");
    }
    seenTokens.add(next);
    pageToken = next;
  } while (pageToken);

  return items;
}

/** Alias with a name that reads naturally at call sites. */
export const fetchAllYouTubePages = collectPaginatedPages;

/** Deduplicate while retaining the first occurrence and its original order. */
export function deduplicateById<T>(
  items: readonly T[],
  getId: (item: T) => string | null | undefined,
): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const id = getId(item);
    if (!id) {
      result.push(item);
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(item);
  }
  return result;
}

export function chunkArray<T>(items: readonly T[], size: number): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new Error("Chunk size must be a positive integer");
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

/** Map the URL parser's channel forms to channels.list query parameters. */
export function getChannelListFilter(
  parsed: ChannelUrl,
): { param: "id" | "forHandle" | "forUsername"; value: string } {
  if (parsed.handle) return { param: "forHandle", value: `@${parsed.handle.replace(/^@/, "")}` };
  if (parsed.username) return { param: "forUsername", value: parsed.username };
  if (parsed.customName) {
    // Custom /c/ names are resolved from the public page first. This filter is
    // a compatibility fallback for older channels that expose a username.
    return { param: "forUsername", value: parsed.customName };
  }
  return { param: "id", value: parsed.id };
}

export function buildChannelListParams(parsed: ChannelUrl): URLSearchParams {
  const filter = getChannelListFilter(parsed);
  const params = new URLSearchParams({ part: "snippet,statistics,contentDetails,brandingSettings" });
  params.set(filter.param, filter.value);
  return params;
}

function thumbnailUrl(snippet: ApiRecord): string | null {
  const thumbnails = asRecord(snippet.thumbnails);
  for (const name of ["maxres", "high", "medium", "default"]) {
    const url = stringValue(asRecord(thumbnails[name]).url);
    if (url) return url;
  }
  return null;
}

/** Parse the ISO-8601 durations returned by YouTube (for example PT4M13S). */
export function parseISO8601Duration(value: unknown): number | null {
  const duration = stringValue(value);
  if (!duration) return null;
  const match = duration.match(
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/,
  );
  if (!match) return null;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);
  return days * 86400 + hours * 3600 + minutes * 60 + seconds;
}

function validHttpUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

function socialLink(label: string, url: string | null): SocialLink | null {
  const validUrl = validHttpUrl(url);
  return validUrl ? { label: label.trim() || "Link", url: validUrl } : null;
}

/** Extract the social links exposed by channel branding/API payloads. */
export function extractSocialLinks(raw: unknown): SocialLink[] {
  const root = asRecord(raw);
  const snippet = asRecord(root.snippet);
  const branding = asRecord(root.brandingSettings);
  const channelBranding = asRecord(branding.channel);
  const candidates: SocialLink[] = [];
  const containers = [channelBranding, branding, snippet, root];

  for (const container of containers) {
    for (const key of ["socialLinks", "social_links", "links"]) {
      for (const entry of asArray(container[key])) {
        if (typeof entry === "string") {
          const link = socialLink("Link", entry);
          if (link) candidates.push(link);
          continue;
        }
        const record = asRecord(entry);
        const url = stringValue(record.url) || stringValue(record.href) || stringValue(record.link);
        const label =
          stringValue(record.title) ||
          stringValue(record.label) ||
          stringValue(record.name) ||
          stringValue(record.text) ||
          "Link";
        const link = socialLink(label, url);
        if (link) candidates.push(link);
      }
    }
  }

  const website = socialLink(
    "Website",
    stringValue(channelBranding.associatedWebsiteUrl) || stringValue(branding.associatedWebsiteUrl),
  );
  if (website) candidates.push(website);

  const seen = new Set<string>();
  return candidates.filter((link) => {
    const key = `${link.label.toLowerCase()}|${link.url}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function normalizeVideoResource(rawValue: unknown): YouTubeVideoResource | null {
  const raw = asRecord(rawValue);
  const idRecord = asRecord(raw.id);
  const id = stringValue(raw.id) || stringValue(idRecord.videoId);
  if (!id) return null;
  const snippet = asRecord(raw.snippet);
  const statistics = asRecord(raw.statistics);
  const contentDetails = asRecord(raw.contentDetails);
  const publishedAt = stringValue(snippet.publishedAt);

  return {
    kind: "video",
    id,
    channelId: stringValue(snippet.channelId),
    channelTitle: stringValue(snippet.channelTitle),
    title: stringValue(snippet.title) ?? "",
    description: stringValue(snippet.description),
    thumbnailUrl: thumbnailUrl(snippet),
    durationSeconds: parseISO8601Duration(contentDetails.duration),
    viewCount: numberValue(statistics.viewCount),
    likeCount: numberValue(statistics.likeCount),
    // YouTube hides public dislike counts. Owner OAuth responses may include
    // statistics.dislikeCount; otherwise null explicitly represents hidden data.
    dislikeCount:
      numberValue(statistics.dislikeCount) ??
      numberValue(statistics.dislike_count) ??
      numberValue(raw.dislikeCount),
    publishedAt,
    raw: rawValue,
  };
}

export function normalizeChannelResource(
  rawValue: unknown,
  source: Partial<Pick<YouTubeChannelResource, "handle" | "username" | "customName">> = {},
): YouTubeChannelResource | null {
  const raw = asRecord(rawValue);
  const idRecord = asRecord(raw.id);
  const id = stringValue(raw.id) || stringValue(idRecord.channelId);
  if (!id) return null;
  const snippet = asRecord(raw.snippet);
  const statistics = asRecord(raw.statistics);
  const contentDetails = asRecord(raw.contentDetails);
  const branding = asRecord(raw.brandingSettings);
  const image = asRecord(branding.image);
  const customUrl = stringValue(snippet.customUrl);
  const subscriberCount = booleanValue(statistics.hiddenSubscriberCount) === true
    ? null
    : numberValue(statistics.subscriberCount);
  const bannerUrl =
    validHttpUrl(stringValue(image.bannerExternalUrl)) ||
    validHttpUrl(stringValue(image.bannerMobileMediumUrl)) ||
    validHttpUrl(stringValue(image.bannerTabletMediumUrl)) ||
    validHttpUrl(stringValue(image.bannerTabletLowUrl)) ||
    validHttpUrl(stringValue(image.bannerMobileLowUrl));

  return {
    kind: "channel",
    id,
    handle: source.handle ?? (customUrl?.startsWith("@") ? customUrl.slice(1) : null),
    username: source.username ?? null,
    customName: source.customName ?? null,
    title: stringValue(snippet.title) ?? "",
    description:
      stringValue(snippet.description) ||
      stringValue(asRecord(branding.channel).description) ||
      null,
    avatarUrl: thumbnailUrl(snippet),
    bannerUrl,
    subscriberCount,
    videoCount: numberValue(statistics.videoCount),
    viewCount: numberValue(statistics.viewCount),
    socialLinks: extractSocialLinks(rawValue),
    uploadsPlaylistId: stringValue(asRecord(contentDetails.relatedPlaylists).uploads),
    raw: rawValue,
  };
}

export function normalizeCommentResource(
  rawValue: unknown,
  videoId: string,
  parentId: string | null = null,
): YouTubeCommentResource | null {
  const raw = asRecord(rawValue);
  const id = stringValue(raw.id);
  if (!id) return null;
  const snippet = asRecord(raw.snippet);
  const authorChannel = asRecord(snippet.authorChannelId);
  return {
    kind: "comment",
    id,
    videoId: stringValue(snippet.videoId) ?? videoId,
    parentId,
    authorName: stringValue(snippet.authorDisplayName),
    authorProfileImageUrl: stringValue(snippet.authorProfileImageUrl),
    authorChannelId: stringValue(authorChannel.value) ?? stringValue(authorChannel.id),
    text: stringValue(snippet.textOriginal) ?? stringValue(snippet.textDisplay) ?? "",
    likeCount: numberValue(snippet.likeCount),
    replyCount: null,
    publishedAt: stringValue(snippet.publishedAt),
    raw: rawValue,
  };
}

export function normalizeCommentThread(
  rawValue: unknown,
  fallbackVideoId?: string,
): YouTubeCommentThreadResource | null {
  const raw = asRecord(rawValue);
  const snippet = asRecord(raw.snippet);
  const topLevelRaw = asRecord(snippet.topLevelComment);
  const videoId = stringValue(snippet.videoId) ?? fallbackVideoId;
  if (!videoId) return null;
  const topLevel = normalizeCommentResource(topLevelRaw, videoId, null);
  if (!topLevel) return null;
  const repliesRaw = asRecord(snippet.replies);
  const replies = deduplicateById(
    asArray(repliesRaw.comments)
      .map((reply) => normalizeCommentResource(reply, videoId, topLevel.id))
      .filter((reply): reply is YouTubeCommentResource => reply !== null),
    (reply) => reply.id,
  );
  const totalReplyCount =
    numberValue(snippet.totalReplyCount) ??
    numberValue(asRecord(raw.snippet).totalReplyCount) ??
    replies.length;
  return {
    id: topLevel.id,
    videoId,
    topLevel: { ...topLevel, replyCount: totalReplyCount },
    replies,
    totalReplyCount,
    raw: rawValue,
  };
}

async function readResponseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function apiErrorFromPayload(payload: unknown, status: number, fallback: string): YouTubeApiError {
  const error = asRecord(asRecord(payload).error);
  const message = stringValue(error.message) ?? fallback;
  const code = stringValue(error.code) ?? (typeof error.status === "string" ? error.status : undefined);
  return new YouTubeApiError(message, status, code, payload);
}

/** Make one server-side YouTube Data API v3 request. */
export async function youtubeApiRequest<T = unknown>(
  path: string,
  params: Record<string, string | number | undefined> = {},
  options: YouTubeClientOptions = {},
): Promise<T> {
  const apiKey = options.apiKey?.trim() || process.env.YOUTUBE_API_KEY?.trim();
  const accessToken = options.accessToken?.trim() || process.env.YOUTUBE_OAUTH_ACCESS_TOKEN?.trim();
  if (!apiKey && !accessToken) {
    throw new YouTubeApiError(
      "YOUTUBE_API_KEY or YOUTUBE_OAUTH_ACCESS_TOKEN is required for YouTube Data API requests",
      undefined,
      "MISSING_API_KEY",
    );
  }
  const fetcher = options.fetch ?? globalThis.fetch;
  if (!fetcher) throw new YouTubeApiError("Fetch is not available for YouTube API requests");
  const baseUrl = (options.baseUrl ?? YOUTUBE_API_BASE_URL).replace(/\/$/, "");
  const url = new URL(`${baseUrl}/${path.replace(/^\//, "")}`);
  if (apiKey) url.searchParams.set("key", apiKey);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }

  let response: Response;
  try {
    response = await fetcher(url, {
      headers: {
        Accept: "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      cache: "no-store",
    });
  } catch (error) {
    throw new YouTubeApiError(`YouTube API request failed: ${errorMessage(error)}`, undefined, undefined, error);
  }
  const payload = await readResponseJson(response);
  if (!response.ok) {
    throw apiErrorFromPayload(
      payload,
      response.status,
      `YouTube API request failed (${response.status})`,
    );
  }
  if (asRecord(payload).error) {
    throw apiErrorFromPayload(payload, response.status, "YouTube API returned an error");
  }
  return payload as T;
}

async function getChannelDetailsBatch(
  channelIds: readonly string[],
  options: YouTubeClientOptions,
): Promise<YouTubeChannelResource[]> {
  const resources: YouTubeChannelResource[] = [];
  for (const ids of chunkArray(channelIds, 50)) {
    const payload = await youtubeApiRequest<{ items?: unknown[] }>("channels", {
      part: "snippet,statistics,contentDetails,brandingSettings",
      id: ids.join(","),
      maxResults: 50,
    }, options);
    for (const item of payload.items ?? []) {
      const resource = normalizeChannelResource(item);
      if (resource) resources.push(resource);
    }
  }
  return resources;
}

async function fetchVideoDetailsBatch(
  videoIds: readonly string[],
  options: YouTubeClientOptions,
): Promise<YouTubeVideoResource[]> {
  const resources: YouTubeVideoResource[] = [];
  for (const ids of chunkArray(videoIds, 50)) {
    const payload = await youtubeApiRequest<{ items?: unknown[] }>("videos", {
      part: "snippet,contentDetails,statistics,liveStreamingDetails",
      id: ids.join(","),
      maxResults: 50,
    }, options);
    for (const item of payload.items ?? []) {
      const resource = normalizeVideoResource(item);
      if (resource) resources.push(resource);
    }
  }
  return resources;
}

export async function getChannelDetails(
  channelId: string,
  options: YouTubeClientOptions = {},
): Promise<YouTubeChannelResource | null> {
  const channels = await getChannelDetailsBatch([channelId], options);
  return channels.find((channel) => channel.id === channelId) ?? channels[0] ?? null;
}

export const getChannelMetadata = getChannelDetails;

export async function getChannelsDetails(
  channelIds: readonly string[],
  options: YouTubeClientOptions = {},
): Promise<YouTubeChannelResource[]> {
  return getChannelDetailsBatch(deduplicateById(channelIds, (id) => id), options);
}

export async function getVideoDetails(
  videoId: string,
  options: YouTubeClientOptions = {},
): Promise<YouTubeVideoResource | null> {
  const videos = await fetchVideoDetailsBatch([videoId], options);
  return videos.find((video) => video.id === videoId) ?? videos[0] ?? null;
}

export async function getVideosDetails(
  videoIds: readonly string[],
  options: YouTubeClientOptions = {},
): Promise<YouTubeVideoResource[]> {
  return fetchVideoDetailsBatch(deduplicateById(videoIds, (id) => id), options);
}

export const getVideoDetailsBatch = getVideosDetails;

async function resolveCustomChannelName(
  customName: string,
  options: YouTubeClientOptions,
): Promise<YouTubeChannelResource> {
  const fetcher = options.fetch ?? globalThis.fetch;
  if (!fetcher) throw new YouTubeApiError("Fetch is not available for custom channel resolution");
  const pageUrl = new URL(`/c/${encodeURIComponent(customName)}`, YOUTUBE_WEB_BASE_URL);
  let response: Response;
  try {
    response = await fetcher(pageUrl, {
      headers: { Accept: "text/html", "User-Agent": "KewTube/1.0" },
      cache: "no-store",
    });
  } catch (error) {
    throw new YouTubeApiError(`Custom channel resolution failed: ${errorMessage(error)}`, undefined, undefined, error);
  }
  if (!response.ok) {
    throw new YouTubeApiError(`Custom channel resolution failed (${response.status})`, response.status);
  }
  const html = await response.text();
  const patterns = [
    /\"externalId\"\s*:\s*\"(UC[A-Za-z0-9_-]+)\"/,
    /\"channelId\"\s*:\s*\"(UC[A-Za-z0-9_-]+)\"/,
    /youtube\.com\/(?:channel\/)?(UC[A-Za-z0-9_-]+)/,
    /channel%2F(UC[A-Za-z0-9_-]+)/i,
  ];
  let channelId: string | null = null;
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      channelId = match[1];
      break;
    }
  }
  if (!channelId) {
    throw new YouTubeApiError(`Unable to resolve custom YouTube channel: ${customName}`, 404);
  }
  const channel = await getChannelDetails(channelId, options);
  if (!channel) throw new YouTubeApiError(`YouTube channel not found: ${customName}`, 404);
  return channel;
}

function socialLinksFromChannelHtml(html: string): SocialLink[] {
  const links: SocialLink[] = [];
  const seen = new Set<string>();
  const patterns = [/href="([^"]+)"/g, /"url"\s*:\s*"(https?:\\?\/[^"]+)"/g];
  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      const candidate = match[1]?.replace(/&amp;/g, "&").replace(/\\\//g, "/");
      if (!candidate) continue;
      try {
        const url = new URL(candidate, YOUTUBE_WEB_BASE_URL);
        if (!["http:", "https:"].includes(url.protocol)) continue;
        if (["www.youtube.com", "youtube.com", "youtu.be"].includes(url.hostname)) continue;
        const key = url.toString();
        if (seen.has(key)) continue;
        seen.add(key);
        links.push({ label: url.hostname.replace(/^www\./, ""), url: key });
      } catch {
        // Ignore malformed or relative non-link attributes in the page payload.
      }
    }
  }
  return links;
}

async function enrichChannelSocialLinks(
  channel: YouTubeChannelResource,
  options: YouTubeClientOptions,
): Promise<YouTubeChannelResource> {
  if (channel.socialLinks.length > 0) return channel;
  const fetcher = options.fetch ?? globalThis.fetch;
  if (!fetcher) return channel;
  try {
    const response = await fetcher(`https://www.youtube.com/channel/${encodeURIComponent(channel.id)}/about`, {
      headers: { Accept: "text/html", "User-Agent": "KewTube/1.0" },
      cache: "no-store",
    });
    if (!response.ok) return channel;
    const links = socialLinksFromChannelHtml(await response.text());
    return links.length > 0 ? { ...channel, socialLinks: links } : channel;
  } catch {
    // The API metadata remains a valid backup when the public page is unavailable.
    return channel;
  }
}

/** Resolve IDs, handles, legacy usernames, and custom /c/ URLs to a channel. */
export async function resolveChannel(
  input: ChannelUrl | string,
  options: YouTubeClientOptions = {},
): Promise<YouTubeChannelResource> {
  const parsed = typeof input === "string" ? parseYouTubeUrlOrThrow(input) : input;
  if (parsed.kind !== "channel") throw new Error("A YouTube channel URL is required");
  const source = {
    handle: parsed.handle ?? null,
    username: parsed.username ?? null,
    customName: parsed.customName ?? null,
  };

  if (parsed.customName) {
    try {
      const channel = await resolveCustomChannelName(parsed.customName, options);
      return enrichChannelSocialLinks({
        ...channel,
        handle: source.handle ?? channel.handle,
        username: source.username ?? channel.username,
        customName: parsed.customName,
      }, options);
    } catch (customError) {
      // Older custom names can still be resolved through the API username
      // filter. If that fails, retain the more useful original error.
      if (!process.env.YOUTUBE_API_KEY && !options.apiKey) throw customError;
      try {
        const filter = getChannelListFilter(parsed);
        const payload = await youtubeApiRequest<{ items?: unknown[] }>("channels", {
          part: "snippet,statistics,contentDetails,brandingSettings",
          [filter.param]: filter.value,
          maxResults: 1,
        }, options);
        const channel = normalizeChannelResource(payload.items?.[0], source);
        if (!channel) throw new YouTubeApiError(`YouTube channel not found: ${parsed.customName}`, 404);
        return enrichChannelSocialLinks({
          ...channel,
          handle: source.handle ?? channel.handle,
          username: source.username ?? channel.username,
          customName: parsed.customName,
        }, options);
      } catch {
        throw customError;
      }
    }
  }

  const filter = getChannelListFilter(parsed);
  const payload = await youtubeApiRequest<{ items?: unknown[] }>("channels", {
    part: "snippet,statistics,contentDetails,brandingSettings",
    [filter.param]: filter.value,
    maxResults: 1,
  }, options);
  const channel = normalizeChannelResource(payload.items?.[0], source);
  if (!channel) throw new YouTubeApiError(`YouTube channel not found: ${parsed.id}`, 404);
  return enrichChannelSocialLinks({
    ...channel,
    handle: source.handle ?? channel.handle,
    username: source.username ?? channel.username,
    customName: source.customName ?? channel.customName,
  }, options);
}

export interface ChannelUploadsOptions extends YouTubeClientOptions {
  channel?: YouTubeChannelResource;
  /** Called as each playlist page arrives, allowing backup callers to commit
   * earlier pages before a later page fails. */
  onPage?: (uploads: YouTubeVideoResource[]) => void | Promise<void>;
}

function normalizeUploadItems(
  items: readonly unknown[],
  channelId: string,
): YouTubeVideoResource[] {
  return items
    .map((item) => {
      const raw = asRecord(item);
      const snippet = asRecord(raw.snippet);
      const contentDetails = asRecord(raw.contentDetails);
      const resourceId = asRecord(snippet.resourceId);
      const videoId = stringValue(contentDetails.videoId) || stringValue(resourceId.videoId);
      if (!videoId) return null;
      return normalizeVideoResource({
        ...raw,
        id: videoId,
        snippet: { ...snippet, channelId: snippet.channelId ?? channelId },
      });
    })
    .filter((video): video is YouTubeVideoResource => video !== null);
}

export async function getChannelUploads(
  channelId: string,
  options: ChannelUploadsOptions = {},
): Promise<YouTubeVideoResource[]> {
  const channel = options.channel ?? (await getChannelDetails(channelId, options));
  const playlistId = channel?.uploadsPlaylistId;
  if (!playlistId) throw new YouTubeApiError(`No uploads playlist is available for channel ${channelId}`, 404);

  const items = await collectPaginatedPages(async (pageToken) => {
    const payload = await youtubeApiRequest<{ items?: unknown[]; nextPageToken?: string | null }>(
      "playlistItems",
      {
        part: "snippet,contentDetails",
        playlistId,
        maxResults: 50,
        pageToken,
      },
      options,
    );
    const pageItems = payload.items ?? [];
    await options.onPage?.(normalizeUploadItems(pageItems, channelId));
    return { items: pageItems, nextPageToken: payload.nextPageToken };
  });

  return deduplicateById(normalizeUploadItems(items, channelId), (video) => video.id);
}

export const listChannelUploads = getChannelUploads;

async function getCompleteReplies(
  thread: YouTubeCommentThreadResource,
  options: YouTubeClientOptions,
): Promise<YouTubeCommentResource[]> {
  const replies = await collectPaginatedPages(async (pageToken) => {
    const payload = await youtubeApiRequest<{ items?: unknown[]; nextPageToken?: string | null }>(
      "comments",
      {
        part: "snippet",
        parentId: thread.id,
        maxResults: 100,
        pageToken,
      },
      options,
    );
    return { items: payload.items ?? [], nextPageToken: payload.nextPageToken };
  });
  return replies
    .map((reply) => normalizeCommentResource(reply, thread.videoId, thread.id))
    .filter((reply): reply is YouTubeCommentResource => reply !== null);
}

export interface CommentThreadsOptions extends YouTubeClientOptions {
  /** Persist each successful page before a later page can fail. */
  onPage?: (threads: YouTubeCommentThreadResource[]) => void | Promise<void>;
}

/** Fetch all comment threads and fill in replies beyond the embedded preview. */
export async function getVideoCommentThreads(
  videoId: string,
  options: CommentThreadsOptions = {},
): Promise<YouTubeCommentThreadResource[]> {
  const threads: YouTubeCommentThreadResource[] = [];

  const processPage = async (rawThreads: readonly unknown[]) => {
    const pageThreads: YouTubeCommentThreadResource[] = [];
    for (const rawThread of rawThreads) {
      const thread = normalizeCommentThread(rawThread, videoId);
      if (!thread) continue;
      const embeddedCount = thread.replies.length;
      if (thread.totalReplyCount > embeddedCount) {
        try {
          const completeReplies = await getCompleteReplies(thread, options);
          thread.replies = deduplicateById(
            [...completeReplies, ...thread.replies],
            (reply) => reply.id,
          );
        } catch (error) {
          // Keep the top-level comment and any embedded replies when a reply
          // request fails; the backup layer can record this as a partial import.
          thread.error = errorMessage(error);
        }
      }
      pageThreads.push(thread);
    }
    return pageThreads;
  };

  await collectPaginatedPages(
    async (pageToken) => {
      const payload = await youtubeApiRequest<{
        items?: unknown[];
        nextPageToken?: string | null;
      }>("commentThreads", {
        part: "snippet,replies",
        videoId,
        order: "relevance",
        maxResults: 100,
        pageToken,
      }, options);
      return { items: payload.items ?? [], nextPageToken: payload.nextPageToken };
    },
    {
      onPage: async (rawThreads) => {
        const pageThreads = await processPage(rawThreads);
        threads.push(...pageThreads);
        await options.onPage?.(pageThreads);
      },
    },
  );
  return threads;
}

export async function getVideoComments(
  videoId: string,
  options: YouTubeClientOptions = {},
): Promise<YouTubeCommentResource[]> {
  const threads = await getVideoCommentThreads(videoId, options);
  const comments = threads.flatMap((thread) => [thread.topLevel, ...thread.replies]);
  // Complete replies are placed before their embedded previews so the fuller
  // payload wins when both contain the same comment ID.
  const byId = new Map<string, YouTubeCommentResource>();
  for (const comment of comments) byId.set(comment.id, comment);
  return [...byId.values()];
}

function mergeVideoResources(
  fallback: YouTubeVideoResource,
  detail: YouTubeVideoResource,
): YouTubeVideoResource {
  return {
    ...fallback,
    ...detail,
    channelId: detail.channelId ?? fallback.channelId,
    channelTitle: detail.channelTitle ?? fallback.channelTitle,
    title: detail.title || fallback.title,
    description: detail.description ?? fallback.description,
    thumbnailUrl: detail.thumbnailUrl ?? fallback.thumbnailUrl,
    durationSeconds: detail.durationSeconds ?? fallback.durationSeconds,
    viewCount: detail.viewCount ?? fallback.viewCount,
    likeCount: detail.likeCount ?? fallback.likeCount,
    dislikeCount: detail.dislikeCount ?? fallback.dislikeCount,
    publishedAt: detail.publishedAt ?? fallback.publishedAt,
    raw: detail.raw ?? fallback.raw,
  };
}

function mergeChannelResources(
  fallback: YouTubeChannelResource,
  detail: YouTubeChannelResource,
): YouTubeChannelResource {
  return {
    ...fallback,
    ...detail,
    handle: detail.handle ?? fallback.handle,
    username: detail.username ?? fallback.username,
    customName: detail.customName ?? fallback.customName,
    title: detail.title || fallback.title,
    description: detail.description ?? fallback.description,
    avatarUrl: detail.avatarUrl ?? fallback.avatarUrl,
    bannerUrl: detail.bannerUrl ?? fallback.bannerUrl,
    subscriberCount: detail.subscriberCount ?? fallback.subscriberCount,
    videoCount: detail.videoCount ?? fallback.videoCount,
    viewCount: detail.viewCount ?? fallback.viewCount,
    socialLinks: detail.socialLinks.length > 0 ? detail.socialLinks : fallback.socialLinks,
    uploadsPlaylistId: detail.uploadsPlaylistId ?? fallback.uploadsPlaylistId,
    raw: detail.raw ?? fallback.raw,
  };
}

async function hydrateSearchItems(
  rawItems: readonly unknown[],
  options: YouTubeClientOptions,
): Promise<YouTubeSearchItem[]> {
  const fallbacks: YouTubeSearchItem[] = [];
  for (const raw of rawItems) {
    const record = asRecord(raw);
    const id = asRecord(record.id);
    if (stringValue(id.videoId)) {
      const video = normalizeVideoResource(raw);
      if (video) fallbacks.push(video);
    } else if (stringValue(id.channelId)) {
      const channel = normalizeChannelResource(raw);
      if (channel) fallbacks.push(channel);
    }
  }

  const videoIds = fallbacks
    .filter((item): item is YouTubeVideoResource => item.kind === "video")
    .map((item) => item.id);
  const channelIds = fallbacks
    .filter((item): item is YouTubeChannelResource => item.kind === "channel")
    .map((item) => item.id);
  const videoDetails = new Map<string, YouTubeVideoResource>();
  const channelDetails = new Map<string, YouTubeChannelResource>();

  if (videoIds.length > 0) {
    try {
      for (const video of await getVideosDetails(videoIds, options)) videoDetails.set(video.id, video);
    } catch {
      // Search snippets are still useful when hydration quota is exhausted.
    }
  }
  if (channelIds.length > 0) {
    try {
      for (const channel of await getChannelsDetails(channelIds, options)) {
        channelDetails.set(channel.id, channel);
      }
    } catch {
      // Keep the search result rather than dropping it on a hydration error.
    }
  }

  return fallbacks.map((item) => {
    if (item.kind === "video") {
      const detail = videoDetails.get(item.id);
      return detail ? mergeVideoResources(item, detail) : item;
    }
    const detail = channelDetails.get(item.id);
    return detail ? mergeChannelResources(item, detail) : item;
  });
}

/** Search YouTube and hydrate search IDs with full video/channel resources. */
export async function searchYouTube(
  query: string,
  options: SearchYouTubeOptions | YouTubeSearchType = {},
): Promise<YouTubeSearchResult> {
  const normalizedOptions: SearchYouTubeOptions =
    typeof options === "string" ? { type: options } : options;
  const searchQuery = query.trim();
  if (!searchQuery) throw new Error("A YouTube search query is required");
  const requestedMaxResults = Number(normalizedOptions.maxResults ?? 10);
  const maxResults = Number.isFinite(requestedMaxResults)
    ? Math.min(50, Math.max(1, Math.trunc(requestedMaxResults)))
    : 10;
  const payload = await youtubeApiRequest<{
    items?: unknown[];
    nextPageToken?: string | null;
  }>("search", {
    part: "snippet",
    q: searchQuery,
    type: normalizedOptions.type,
    maxResults,
    pageToken: normalizedOptions.pageToken,
  }, normalizedOptions);
  const items = await hydrateSearchItems(payload.items ?? [], normalizedOptions);
  return {
    items,
    results: items,
    nextPageToken: stringValue(payload.nextPageToken),
  };
}
