export type UserRole = "admin" | "member";
export type OAuthProvider = "google" | "discord" | "github";
export type MediaStatus = "pending" | "downloading" | "ready" | "failed" | "not_configured";
export type SyncStatus = "unsynced" | "syncing" | "synced" | "failed";
export type BackupJobStatus = "pending" | "running" | "completed" | "failed" | "partial";

/** pg returns BIGINT values as strings; API-facing types use numbers. */
export type DatabaseBigInt = string | number;

export interface User {
  id: number;
  /** Nullable for OAuth-only accounts whose provider did not supply an email. */
  email: string | null;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserRecord extends User {
  passwordHash: string | null;
}

export interface UserRow {
  id: number;
  email: string | null;
  password_hash: string | null;
  role: UserRole;
  created_at: Date;
  updated_at: Date;
}

export interface UserIdentity {
  id: number;
  userId: number;
  provider: OAuthProvider;
  providerSubject: string;
  profile: unknown;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserIdentityRow {
  id: number;
  user_id: number;
  provider: OAuthProvider;
  provider_subject: string;
  profile: unknown;
  created_at: Date;
  updated_at: Date;
}

export interface OAuthProfile {
  provider: OAuthProvider;
  subject: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  avatarUrl: string | null;
  /** Original provider payload retained for account linking and debugging. */
  raw: Record<string, unknown>;
}

export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface OAuthSettingsInput {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
}

export interface OAuthSettingsStatus {
  configured: boolean;
  clientId: string;
  /** The explicit redirect URI, or "" when it follows APP_URL. */
  redirectUri: string;
  /** The callback URL derived from APP_URL, used when redirectUri is empty. */
  defaultRedirectUri: string;
  hasClientSecret: boolean;
}

export interface Session {
  token: string;
  userId: number;
  expiresAt: Date;
  createdAt: Date;
}

export interface SessionRow {
  token: string;
  user_id: number;
  expires_at: Date;
  created_at: Date;
}

export interface ApiKey {
  id: number;
  userId: number;
  name: string;
  keyPrefix: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export interface CreatedApiKey extends ApiKey {
  /** The raw token is returned only when the key is created. */
  token: string;
}

export interface ApiKeyRow {
  id: number;
  user_id: number;
  name: string;
  key_prefix: string;
  token_hash: string;
  created_at: Date;
  last_used_at: Date | null;
  revoked_at: Date | null;
}

export interface SocialLink {
  label: string;
  url: string;
}

export interface Channel {
  id: string;
  handle: string | null;
  username: string | null;
  customName: string | null;
  title: string;
  description: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  subscriberCount: number | null;
  videoCount: number | null;
  viewCount: number | null;
  socialLinks: SocialLink[];
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: Date | null;
  backedUpAt: Date | null;
  raw: unknown;
  createdAt: Date;
  updatedAt: Date;
}

export interface SavedChannel extends Channel {
  downloadedCount: number;
  savedCount: number;
  notSavedCount: number;
}

export interface SavedChannelRow extends ChannelRow {
  downloaded_count: DatabaseBigInt;
  saved_count: DatabaseBigInt;
  not_saved_count: DatabaseBigInt;
}

export interface ChannelRow {
  id: string;
  handle: string | null;
  username: string | null;
  custom_name: string | null;
  title: string;
  description: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  subscriber_count: DatabaseBigInt | null;
  video_count: DatabaseBigInt | null;
  view_count: DatabaseBigInt | null;
  social_links: SocialLink[];
  sync_status: SyncStatus;
  sync_error: string | null;
  last_synced_at: Date | null;
  raw: unknown;
  backed_up_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface Video {
  id: string;
  channelId: string | null;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  viewCount: number | null;
  likeCount: number | null;
  dislikeCount: number | null;
  publishedAt: Date | null;
  mediaStatus: MediaStatus;
  mediaObjectKey: string | null;
  mediaContentType: string | null;
  mediaSizeBytes: number | null;
  mediaError: string | null;
  mediaProgress: number | null;
  mediaProgressDetail: string | null;
  mediaUpdatedAt: Date | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: Date | null;
  raw: unknown;
  backedUpAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface VideoRow {
  id: string;
  channel_id: string | null;
  title: string;
  description: string | null;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  view_count: DatabaseBigInt | null;
  like_count: DatabaseBigInt | null;
  dislike_count: DatabaseBigInt | null;
  published_at: Date | null;
  media_status: MediaStatus;
  media_object_key: string | null;
  media_content_type: string | null;
  media_size_bytes: DatabaseBigInt | null;
  media_error: string | null;
  media_progress: number | null;
  media_progress_detail: string | null;
  media_updated_at: Date | null;
  sync_status: SyncStatus;
  sync_error: string | null;
  last_synced_at: Date | null;
  raw: unknown;
  backed_up_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface Comment {
  id: string;
  videoId: string;
  parentId: string | null;
  authorName: string | null;
  authorProfileImageUrl: string | null;
  authorChannelId: string | null;
  text: string;
  likeCount: number | null;
  replyCount: number | null;
  publishedAt: Date | null;
  raw: unknown;
  backedUpAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
}

export interface CommentRow {
  id: string;
  video_id: string;
  parent_id: string | null;
  author_name: string | null;
  author_profile_image_url: string | null;
  author_channel_id: string | null;
  text: string;
  like_count: number | null;
  reply_count: number | null;
  published_at: Date | null;
  raw: unknown;
  backed_up_at: Date | null;
  created_at: Date;
  updated_at: Date;
  deleted_at?: Date | null;
}

export type NotificationEventType = "comment_added" | "comment_deleted" | "description_changed" | "video_synced";

export interface NotificationRow {
  id: number;
  type: NotificationEventType;
  message: string;
  video_id: string | null;
  channel_id: string | null;
  created_at: Date;
}

export interface NotificationItem {
  id: string;
  type: NotificationEventType | "sync";
  message: string;
  href: string | null;
  createdAt: string;
  status?: BackupJobStatus;
  channel?: {
    id: string;
    name: string;
    avatarUrl: string | null;
    href?: string;
  };
  video?: {
    id: string;
    title: string;
    thumbnailUrl: string | null;
    href?: string;
  };
}

export type ActivityEventType = "video_downloaded" | "download_failed" | "like_changed" | "comment_added" | "subscriber_changed";

export interface ActivityEventRow {
  id: number;
  type: ActivityEventType;
  resource_id: string | null;
  message: string;
  value: number;
  created_at: Date;
  channel_id?: string | null;
  channel_name?: string | null;
  channel_avatar_url?: string | null;
  video_id?: string | null;
  video_title?: string | null;
  video_thumbnail_url?: string | null;
}

export interface ActivityLogEntry {
  id: string;
  type: ActivityEventType;
  message: string;
  href: string | null;
  createdAt: string;
  value: number;
  channelId?: string | null;
  channelName?: string | null;
  channelAvatarUrl?: string | null;
  videoId?: string | null;
  videoTitle?: string | null;
  videoThumbnailUrl?: string | null;
}

export type ActivityRange = "day" | "month";

export interface ActivityMetricPoint {
  label: string;
  likes: number;
  comments: number;
  subscribers: number;
}

export interface ActivityLog {
  entries: ActivityLogEntry[];
  metrics: ActivityMetricPoint[];
}

export interface PatchNote {
  id: string;
  type: "feature" | "fix" | "other";
  title: string;
  url: string;
  createdAt: string;
  body?: string;
  screenshot?: "api-keys" | "downloads" | "notifications";
}

export interface BackupJob {
  id: number;
  channelId: string | null;
  videoId: string | null;
  status: BackupJobStatus;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}

export interface BackupJobRow {
  id: number;
  channel_id: string | null;
  video_id: string | null;
  status: BackupJobStatus;
  error: string | null;
  created_at: Date;
  updated_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
}

export interface AppSettings {
  key: string;
  value: unknown;
  createdAt: Date;
  updatedAt: Date;
}

export interface AppSettingsRow {
  key: string;
  value: unknown;
  created_at: Date;
  updated_at: Date;
}

/** Normalized YouTube API resources. Dates remain strings until persisted. */
export interface YouTubeVideoResource {
  kind: "video";
  id: string;
  channelId: string | null;
  channelTitle: string | null;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  viewCount: number | null;
  likeCount: number | null;
  /** YouTube no longer exposes dislikes through Data API v3, but older/raw
   * payloads can still provide one. */
  dislikeCount: number | null;
  publishedAt: string | null;
  raw: unknown;
}

export interface YouTubeChannelResource {
  kind: "channel";
  id: string;
  handle: string | null;
  username: string | null;
  customName: string | null;
  title: string;
  description: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  subscriberCount: number | null;
  videoCount: number | null;
  viewCount: number | null;
  socialLinks: SocialLink[];
  uploadsPlaylistId: string | null;
  raw: unknown;
}

export interface YouTubeCommentResource {
  kind: "comment";
  id: string;
  videoId: string;
  parentId: string | null;
  authorName: string | null;
  authorProfileImageUrl: string | null;
  authorChannelId: string | null;
  text: string;
  likeCount: number | null;
  replyCount: number | null;
  publishedAt: string | null;
  raw: unknown;
}

export interface YouTubeCommentThreadResource {
  id: string;
  videoId: string;
  topLevel: YouTubeCommentResource;
  replies: YouTubeCommentResource[];
  totalReplyCount: number;
  /** Set when complete replies could not be fetched; embedded replies remain. */
  error?: string;
  raw: unknown;
}

export type YouTubeSearchItem = YouTubeVideoResource | YouTubeChannelResource;

export interface YouTubeSearchResult {
  items: YouTubeSearchItem[];
  /** Alias useful to API routes and callers that prefer results terminology. */
  results: YouTubeSearchItem[];
  nextPageToken: string | null;
}

export interface BackupIssue {
  resource: "channel" | "video" | "comment" | "media";
  id?: string;
  message: string;
}

export interface BackupResult {
  jobId: number | null;
  status: BackupJobStatus;
  channelId: string | null;
  videoId: string | null;
  channel: Channel | null;
  video: Video | null;
  videos: Video[];
  errors: BackupIssue[];
  error: string | null;
}

export interface FilePotSettings {
  endpoint: string;
  bucket: string;
  region: string;
  accessKey: string;
  secretKey: string;
  pathStyle: boolean;
}

export interface FilePotSettingsInput {
  endpoint?: string;
  bucket?: string;
  region?: string;
  accessKey?: string;
  secretKey?: string;
  pathStyle?: boolean;
}

export interface FilePotSettingsStatus {
  configured: boolean;
  endpoint: string;
  bucket: string;
  region: string;
  accessKey: string;
  hasSecretKey: boolean;
  pathStyle: boolean;
}

export interface MediaDownloadResult {
  videoId: string;
  status: MediaStatus;
  objectKey: string | null;
  contentType: string | null;
  sizeBytes: number | null;
  error: string | null;
  progress?: number | null;
  progressDetail?: string | null;
}
