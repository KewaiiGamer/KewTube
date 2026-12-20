import Link from "next/link";
import { after } from "next/server";

import { Avatar } from "@/components/avatar";
import { Comments } from "@/components/comments";
import { EmptyState } from "@/components/empty-state";
import { MediaProgress } from "@/components/media-progress";
import { formatCount, formatDate, youtubeWatchUrl } from "@/components/format";
import { AlertIcon, CheckIcon, ExternalLinkIcon, ThumbDownIcon, ThumbUpIcon } from "@/components/icons";
import { SaveButton, ShareButton } from "@/components/interactive";
import { listSavedComments, listSavedVideos } from "@/components/server-content";
import { VideoCard } from "@/components/video-card";
import { VideoPlayer } from "@/components/video-player";
import {
  savedWatchVideo,
  youtubeCommentData,
  youtubeWatchVideo,
  type CommentData,
  type VideoCardData,
} from "@/components/view-models";
import { getChannelBackup, getVideoBackup } from "@/lib/backups";
import { downloadVideoMedia } from "@/lib/media";
import { requirePageUser } from "@/lib/page-auth";
import { getFilePotSettings, isFilePotConfigured } from "@/lib/settings";
import type { Channel, Video, YouTubeChannelResource, YouTubeVideoResource } from "@/lib/types";
import { getChannelDetails, getVideoCommentThreads, getVideoDetails } from "@/lib/youtube";

export const dynamic = "force-dynamic";
export const metadata = { title: "Watch" };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePageUser(`/watch/${encodeURIComponent(id)}`);
  let savedVideo: Video | null = null;
  let savedChannel: Channel | null = null;
  let savedComments: CommentData[] = [];
  let recommendations: VideoCardData[] = [];
  let savedError: string | null = null;
  let commentsError: string | null = null;
  let recommendationsError: string | null = null;

  try {
    savedVideo = await getVideoBackup(id);
  } catch (error) {
    savedError = errorMessage(error);
  }

  if (savedVideo?.mediaStatus === "not_configured") {
    try {
      const settings = await getFilePotSettings();
      if (isFilePotConfigured(settings)) {
        after(async () => {
          try {
            await downloadVideoMedia(savedVideo.id, { settings });
          } catch (error) {
            console.error(`Unable to retry media download for ${savedVideo.id}`, error);
          }
        });
      }
    } catch (error) {
      console.error(`Unable to read FilePot settings for ${savedVideo.id}`, error);
    }
  }

  if (savedVideo) {
    if (savedVideo.channelId) {
      try {
        savedChannel = await getChannelBackup(savedVideo.channelId);
      } catch {
        // The watch page can still render with the video's saved metadata.
      }
    }
    try {
      savedComments = await listSavedComments(id);
    } catch (error) {
      commentsError = errorMessage(error);
    }
    try {
      recommendations = await listSavedVideos({ excludeId: id, limit: 12 });
    } catch (error) {
      recommendationsError = errorMessage(error);
    }
  }

  let liveVideo: YouTubeVideoResource | null = null;
  let liveChannel: YouTubeChannelResource | null = null;
  let liveComments: CommentData[] = [];
  let liveError: string | null = null;

  if (!savedVideo && process.env.YOUTUBE_API_KEY) {
    try {
      liveVideo = await getVideoDetails(id);
      if (liveVideo) {
        if (liveVideo.channelId) {
          try {
            liveChannel = await getChannelDetails(liveVideo.channelId);
          } catch {
            // Video details remain useful when channel hydration is unavailable.
          }
        }
        try {
          const threads = await getVideoCommentThreads(id);
          const byId = new Map<string, CommentData>();
          for (const thread of threads) {
            byId.set(thread.topLevel.id, youtubeCommentData(thread.topLevel));
            for (const reply of thread.replies) byId.set(reply.id, youtubeCommentData(reply));
          }
          liveComments = [...byId.values()];
          const threadErrors = threads.map((thread) => thread.error).filter((message): message is string => Boolean(message));
          if (threadErrors.length > 0) commentsError = threadErrors.join("; ");
        } catch (error) {
          commentsError = errorMessage(error);
        }
      }
    } catch (error) {
      liveError = errorMessage(error);
    }
  }

  if (!savedVideo && !liveVideo) {
    const message = liveError || savedError || "This video is not saved and live YouTube metadata could not be found.";
    return (
      <div className="page">
        <EmptyState
          title="Video unavailable"
          message={message}
          action={<div className="button-row"><Link className="button button--primary" href="/search">Search YouTube</Link><a className="button button--secondary" href={youtubeWatchUrl(id)} target="_blank" rel="noreferrer">Open on YouTube</a></div>}
        />
      </div>
    );
  }

  const video = savedVideo ? savedWatchVideo(savedVideo, savedChannel) : youtubeWatchVideo(liveVideo!, liveChannel);
  const isLive = !savedVideo;
  const date = formatDate(video.publishedAt);
  const channelHref = video.channelId ? `/channel/${encodeURIComponent(video.channelId)}` : null;

  return (
    <div className="watch-page">
      <div className="watch-layout">
        <div className="watch-primary">
          <VideoPlayer
            videoId={video.id}
            mediaStatus={video.mediaStatus}
            mediaError={video.mediaError}
            title={video.title}
            thumbnailUrl={video.thumbnailUrl}
          />
          {video.isSaved ? <MediaProgress
            videoId={video.id}
            initialStatus={video.mediaStatus}
            initialProgress={video.mediaProgress}
            initialDetail={video.mediaProgressDetail}
            initialError={video.mediaError}
          /> : null}
          <h1 className="watch-title">{video.title}</h1>
          <div className="watch-byline">
            <div className="watch-channel">
              {channelHref ? <Link href={channelHref} aria-label={video.channelTitle}><Avatar src={video.channelAvatarUrl} name={video.channelTitle} size={40} /></Link> : <Avatar src={video.channelAvatarUrl} name={video.channelTitle} size={40} />}
              <div>
                {channelHref ? <Link className="watch-channel__name" href={channelHref}>{video.channelTitle}</Link> : <strong className="watch-channel__name">{video.channelTitle}</strong>}
                <span>{isLive ? "Live YouTube channel" : "Saved channel"}</span>
              </div>
            </div>
            <div className="watch-actions">
              <div className="reaction-group">
                <a className="button button--secondary button--small" href={youtubeWatchUrl(video.id)} target="_blank" rel="noreferrer" aria-label="Like on YouTube"><ThumbUpIcon /><span>{formatCount(video.likeCount)}</span></a>
                <a className="button button--secondary button--small" href={youtubeWatchUrl(video.id)} target="_blank" rel="noreferrer" aria-label="Dislike on YouTube"><ThumbDownIcon /><span>{formatCount(video.dislikeCount)}</span></a>
              </div>
              <ShareButton />
              {video.isSaved ? <span className="saved-badge"><CheckIcon />Saved</span> : <SaveButton videoId={video.id} returnTo={`/watch/${encodeURIComponent(video.id)}`} />}
              <a className="text-link watch-open-link" href={youtubeWatchUrl(video.id)} target="_blank" rel="noreferrer">YouTube <ExternalLinkIcon /></a>
            </div>
          </div>
          <div className="watch-description">
            <p className="watch-description__meta">{formatCount(video.viewCount)} views{date ? ` • ${date}` : ""} · {isLive ? "Live metadata" : "Saved backup"}</p>
            <p>{video.description || "No description provided for this video."}</p>
          </div>
          {video.syncStatus && video.syncStatus !== "synced" ? (
            <div className="notice notice--warning"><AlertIcon /><span>This video has not finished synchronizing. Its saved metadata may be incomplete.</span></div>
          ) : null}
          <Comments comments={isLive ? liveComments : savedComments} isLive={isLive} error={commentsError} />
        </div>

        <aside className="watch-recommendations" aria-labelledby="recommendations-heading">
          <div className="section-heading"><h2 id="recommendations-heading">Up next</h2><span>Saved</span></div>
          {recommendationsError ? (
            <EmptyState compact title="Recommendations unavailable" message={recommendationsError} />
          ) : recommendations.length > 0 ? (
            <div className="recommendation-list">
              {recommendations.map((recommendation) => <VideoCard key={recommendation.id} video={recommendation} compact />)}
            </div>
          ) : (
            <EmptyState
              compact
              title="No saved recommendations"
              message="Save more videos to build a personalized watch queue."
              action={<Link className="text-link" href="/library">Open library</Link>}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
