import Link from "next/link";

import { Avatar } from "@/components/avatar";
import { EmptyState } from "@/components/empty-state";
import { formatCount, formatDate, youtubeChannelUrl } from "@/components/format";
import { AlertIcon, ExternalLinkIcon } from "@/components/icons";
import { SyncChannelButton } from "@/components/interactive";
import { listSavedVideos } from "@/components/server-content";
import { VideoGrid } from "@/components/video-grid";
import { savedChannelData, youtubeChannelData, youtubeVideoCard, type ChannelData, type VideoCardData } from "@/components/view-models";
import { getChannelBackup } from "@/lib/backups";
import { requirePageUser } from "@/lib/page-auth";
import type { Channel } from "@/lib/types";
import { getChannelDetails, getChannelUploads } from "@/lib/youtube";
import type { YouTubeChannelResource } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Channel" };

type ChannelParams = Promise<{ id: string }>;
type ChannelSearchParams = Promise<{ tab?: string | string[] }>;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function ChannelPage({ params, searchParams }: {
  params: ChannelParams;
  searchParams: ChannelSearchParams;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const tab = firstParam(query.tab) === "about" ? "about" : "videos";
  await requirePageUser(`/channel/${encodeURIComponent(id)}${tab === "about" ? "?tab=about" : ""}`);
  let savedChannel: Channel | null = null;
  let savedVideos: VideoCardData[] = [];
  let savedError: string | null = null;
  let liveChannel: YouTubeChannelResource | null = null;
  let liveVideos: VideoCardData[] = [];
  let liveError: string | null = null;

  try {
    savedChannel = await getChannelBackup(id);
    if (savedChannel) savedVideos = await listSavedVideos({ channelId: id, limit: 100 });
  } catch (error) {
    savedError = errorMessage(error);
  }

  if (!savedChannel && process.env.YOUTUBE_API_KEY) {
    try {
      liveChannel = await getChannelDetails(id);
      if (liveChannel) {
        const uploads = await getChannelUploads(id, { channel: liveChannel });
        liveVideos = uploads.slice(0, 60).map((video) => youtubeVideoCard(video, liveChannel));
      }
    } catch (error) {
      liveError = errorMessage(error);
    }
  }

  const channel: ChannelData | null = savedChannel
    ? savedChannelData(savedChannel)
    : liveChannel
      ? youtubeChannelData(liveChannel)
      : null;
  const videos = savedChannel ? savedVideos : liveVideos;

  if (!channel) {
    const message = savedError || liveError || "This channel has not been saved and live YouTube metadata is unavailable.";
    return (
      <div className="page">
        <EmptyState
          title="Channel unavailable"
          message={message}
          action={<div className="button-row"><Link className="button button--primary" href="/search">Search YouTube</Link><a className="button button--secondary" href={youtubeChannelUrl(id)} target="_blank" rel="noreferrer">Open on YouTube</a></div>}
        />
      </div>
    );
  }

  const hasUnsyncedVideos = videos.some((video) => video.syncStatus !== null && video.syncStatus !== "synced");
  const needsSync = !channel.isSaved || channel.syncStatus !== "synced" || hasUnsyncedVideos;
  const channelPath = `/channel/${encodeURIComponent(channel.id)}`;
  const returnTo = `${channelPath}?tab=${tab}`;
  const handle = channel.handle ? `@${channel.handle.replace(/^@/, "")}` : channel.id;

  return (
    <div className="channel-page">
      {needsSync ? (
        <div className="notice notice--warning channel-warning" role="status">
          <AlertIcon />
          <div>
            <strong>{channel.isSaved ? "Channel synchronization needed" : "Live channel preview"}</strong>
            <p>{channel.syncError || (channel.isSaved
              ? "Some channel or video metadata is out of date. Sync all to refresh every uploaded video."
              : "Save this channel to keep its metadata, uploaded videos, and comments in your library.")}</p>
          </div>
          <SyncChannelButton channelId={channel.id} returnTo={returnTo} syncStatus={channel.syncStatus} />
        </div>
      ) : null}
      {savedError && savedChannel ? <div className="notice notice--warning">{savedError}</div> : null}
      {liveError && liveChannel ? <div className="notice notice--warning">{liveError}</div> : null}

      <div
        className="channel-banner"
        style={{ backgroundImage: channel.bannerUrl ? `url("${channel.bannerUrl}")` : undefined }}
        aria-hidden="true"
      />
      <header className="channel-header">
        <Avatar src={channel.avatarUrl} name={channel.title} size={112} className="channel-header__avatar" eager />
        <div className="channel-header__info">
          <h1>{channel.title}</h1>
          <p>{handle} · {formatCount(channel.subscriberCount)} subscribers · {formatCount(channel.videoCount)} videos</p>
          <p>{formatCount(channel.viewCount)} views</p>
          {channel.socialLinks.length > 0 ? (
            <div className="channel-links">
              {channel.socialLinks.map((link) => <a key={`${link.label}-${link.url}`} href={link.url} target="_blank" rel="noreferrer">{link.label}<ExternalLinkIcon /></a>)}
            </div>
          ) : null}
        </div>
        <div className="channel-header__actions">
          <a className="button button--primary" href={youtubeChannelUrl(channel.id)} target="_blank" rel="noreferrer">Subscribe on YouTube</a>
          <SyncChannelButton channelId={channel.id} returnTo={returnTo} syncStatus={channel.syncStatus} />
        </div>
      </header>

      <nav className="channel-tabs" aria-label="Channel sections">
        <Link className={tab === "videos" ? "channel-tab channel-tab--active" : "channel-tab"} href={`${channelPath}?tab=videos`} aria-current={tab === "videos" ? "page" : undefined}>Videos</Link>
        <Link className={tab === "about" ? "channel-tab channel-tab--active" : "channel-tab"} href={`${channelPath}?tab=about`} aria-current={tab === "about" ? "page" : undefined}>About</Link>
      </nav>

      {tab === "about" ? (
        <section className="channel-about" aria-labelledby="about-heading">
          <h2 id="about-heading">About</h2>
          <div className="channel-about__stats">
            <span><strong>{formatCount(channel.subscriberCount)}</strong> subscribers</span>
            <span><strong>{formatCount(channel.videoCount)}</strong> videos</span>
            <span><strong>{formatCount(channel.viewCount)}</strong> views</span>
          </div>
          <p className="channel-about__description">{channel.description || "No channel description is available."}</p>
          <dl className="channel-about__details">
            <div><dt>Channel ID</dt><dd>{channel.id}</dd></div>
            <div><dt>Backup status</dt><dd>{channel.isSaved ? "Saved" : "Live preview · not saved"}</dd></div>
            <div><dt>Sync status</dt><dd>{channel.syncStatus}</dd></div>
            {channel.lastSyncedAt ? <div><dt>Last synced</dt><dd>{formatDate(channel.lastSyncedAt)}</dd></div> : null}
          </dl>
          {channel.socialLinks.length > 0 ? (
            <div className="channel-about__links"><h3>Links</h3>{channel.socialLinks.map((link) => <a key={`${link.label}-${link.url}`} href={link.url} target="_blank" rel="noreferrer">{link.label}<ExternalLinkIcon /></a>)}</div>
          ) : null}
        </section>
      ) : (
        <section className="channel-videos" aria-labelledby="channel-videos-heading">
          <div className="section-heading"><h2 id="channel-videos-heading">Videos</h2><span>{videos.length} {channel.isSaved ? "saved" : "live"}</span></div>
          <VideoGrid
            videos={videos}
            emptyTitle={channel.isSaved ? "No saved uploads" : "No uploads available"}
            emptyMessage={channel.isSaved ? "Sync all to back up this channel's uploaded videos." : "YouTube did not return uploads for this channel."}
            emptyAction={<SyncChannelButton channelId={channel.id} returnTo={returnTo} syncStatus={channel.syncStatus} />}
            showMediaStatus
            showSyncAction
          />
        </section>
      )}
    </div>
  );
}
