import type {
  Channel,
  Comment,
  MediaStatus,
  SocialLink,
  SyncStatus,
  Video,
  YouTubeChannelResource,
  YouTubeCommentResource,
  YouTubeVideoResource,
} from "@/lib/types";

export interface VideoCardData {
  id: string;
  channelId: string | null;
  title: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  viewCount: number | null;
  publishedAt: Date | string | null;
  channelTitle: string;
  channelAvatarUrl: string | null;
  syncStatus: SyncStatus | null;
  commentCount?: number | null;
  latestCommentAt?: Date | string | null;
  mediaStatus?: MediaStatus | null;
  mediaProgress?: number | null;
  mediaProgressDetail?: string | null;
  mediaError?: string | null;
}

export interface WatchVideoData extends VideoCardData {
  description: string | null;
  likeCount: number | null;
  dislikeCount: number | null;
  mediaStatus: MediaStatus | null;
  mediaError: string | null;
  mediaProgress: number | null;
  mediaProgressDetail: string | null;
  isSaved: boolean;
}

export interface ChannelData {
  id: string;
  title: string;
  handle: string | null;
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
  isSaved: boolean;
}

export interface CommentData {
  id: string;
  parentId: string | null;
  authorName: string | null;
  authorProfileImageUrl: string | null;
  authorChannelId: string | null;
  text: string;
  likeCount: number | null;
  replyCount: number | null;
  publishedAt: Date | string | null;
  deletedAt?: Date | string | null;
}

export function savedVideoCard(
  video: Video,
  channelTitle: string | null,
  channelAvatarUrl: string | null,
): VideoCardData {
  return {
    id: video.id,
    channelId: video.channelId,
    title: video.title || "Untitled video",
    thumbnailUrl: video.thumbnailUrl,
    durationSeconds: video.durationSeconds,
    viewCount: video.viewCount,
    publishedAt: video.publishedAt,
    channelTitle: channelTitle || "Unknown channel",
    channelAvatarUrl,
    syncStatus: video.syncStatus,
    mediaStatus: video.mediaStatus,
    mediaProgress: video.mediaProgress,
    mediaProgressDetail: video.mediaProgressDetail,
    mediaError: video.mediaError,
  };
}

export function youtubeVideoCard(
  video: YouTubeVideoResource,
  channel?: YouTubeChannelResource | null,
): VideoCardData {
  return {
    id: video.id,
    channelId: video.channelId,
    title: video.title || "Untitled video",
    thumbnailUrl: video.thumbnailUrl,
    durationSeconds: video.durationSeconds,
    viewCount: video.viewCount,
    publishedAt: video.publishedAt,
    channelTitle: video.channelTitle || channel?.title || "Unknown channel",
    channelAvatarUrl: channel?.avatarUrl ?? null,
    syncStatus: null,
  };
}

export function savedWatchVideo(video: Video, channel: Channel | null): WatchVideoData {
  return {
    ...savedVideoCard(video, channel?.title ?? null, channel?.avatarUrl ?? null),
    description: video.description,
    likeCount: video.likeCount,
    dislikeCount: video.dislikeCount,
    mediaStatus: video.mediaStatus,
    mediaError: video.mediaError,
    mediaProgress: video.mediaProgress,
    mediaProgressDetail: video.mediaProgressDetail,
    isSaved: true,
  };
}

export function youtubeWatchVideo(
  video: YouTubeVideoResource,
  channel: YouTubeChannelResource | null,
): WatchVideoData {
  return {
    ...youtubeVideoCard(video, channel),
    description: video.description,
    likeCount: video.likeCount,
    dislikeCount: video.dislikeCount,
    mediaStatus: null,
    mediaError: null,
    mediaProgress: null,
    mediaProgressDetail: null,
    isSaved: false,
  };
}

export function savedChannelData(channel: Channel): ChannelData {
  return {
    id: channel.id,
    title: channel.title || "Untitled channel",
    handle: channel.handle,
    description: channel.description,
    avatarUrl: channel.avatarUrl,
    bannerUrl: channel.bannerUrl,
    subscriberCount: channel.subscriberCount,
    videoCount: channel.videoCount,
    viewCount: channel.viewCount,
    socialLinks: channel.socialLinks,
    syncStatus: channel.syncStatus,
    syncError: channel.syncError,
    lastSyncedAt: channel.lastSyncedAt,
    isSaved: true,
  };
}

export function youtubeChannelData(channel: YouTubeChannelResource): ChannelData {
  return {
    id: channel.id,
    title: channel.title || "Untitled channel",
    handle: channel.handle,
    description: channel.description,
    avatarUrl: channel.avatarUrl,
    bannerUrl: channel.bannerUrl,
    subscriberCount: channel.subscriberCount,
    videoCount: channel.videoCount,
    viewCount: channel.viewCount,
    socialLinks: channel.socialLinks,
    syncStatus: "unsynced",
    syncError: null,
    lastSyncedAt: null,
    isSaved: false,
  };
}

export interface MediaDownloadItem {
  id: string;
  title: string;
  thumbnailUrl: string | null;
  mediaStatus: MediaStatus;
  mediaProgress: number | null;
  mediaProgressDetail: string | null;
  mediaError: string | null;
  mediaUpdatedAt: Date | string | null;
}

export function mediaDownloadData(video: Video): MediaDownloadItem {
  return {
    id: video.id,
    title: video.title || "Untitled video",
    thumbnailUrl: video.thumbnailUrl,
    mediaStatus: video.mediaStatus,
    mediaProgress: video.mediaProgress,
    mediaProgressDetail: video.mediaProgressDetail,
    mediaError: video.mediaError,
    mediaUpdatedAt: video.mediaUpdatedAt,
  };
}

export function savedCommentData(comment: Comment): CommentData {
  return {
    id: comment.id,
    parentId: comment.parentId,
    authorName: comment.authorName,
    authorProfileImageUrl: comment.authorProfileImageUrl,
    authorChannelId: comment.authorChannelId,
    text: comment.text,
    likeCount: comment.likeCount,
    replyCount: comment.replyCount,
    publishedAt: comment.publishedAt,
    deletedAt: comment.deletedAt ?? null,
  };
}

export function youtubeCommentData(comment: YouTubeCommentResource): CommentData {
  return {
    id: comment.id,
    parentId: comment.parentId,
    authorName: comment.authorName,
    authorProfileImageUrl: comment.authorProfileImageUrl,
    authorChannelId: comment.authorChannelId,
    text: comment.text,
    likeCount: comment.likeCount,
    replyCount: comment.replyCount,
    publishedAt: comment.publishedAt,
  };
}
