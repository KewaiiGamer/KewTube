import Link from "next/link";

import { Avatar } from "@/components/avatar";
import { SaveButton } from "@/components/interactive";
import { EmptyState } from "@/components/empty-state";
import { formatCount, formatDate, formatDuration, youtubeChannelUrl, youtubeWatchUrl } from "@/components/format";
import { ExternalLinkIcon } from "@/components/icons";
import { requirePageUser } from "@/lib/page-auth";
import { searchYouTube } from "@/lib/youtube";
import type { YouTubeChannelResource, YouTubeSearchResult, YouTubeVideoResource } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Search" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function searchHref(query: string, type: string, pageToken?: string): string {
  const params = new URLSearchParams({ q: query });
  if (type !== "all") params.set("type", type);
  if (pageToken) params.set("pageToken", pageToken);
  return `/search?${params.toString()}`;
}

function VideoSearchResult({ video, returnTo }: { video: YouTubeVideoResource; returnTo: string }) {
  const thumbnail = video.thumbnailUrl || `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/hqdefault.jpg`;
  const duration = formatDuration(video.durationSeconds);
  const date = formatDate(video.publishedAt);
  const channelHref = video.channelId ? `/channel/${encodeURIComponent(video.channelId)}` : null;
  return (
    <article className="search-result">
      <Link className="search-result__thumbnail" href={`/watch/${encodeURIComponent(video.id)}`} aria-label={video.title}>
        <img src={thumbnail} alt="" />
        {duration ? <span className="duration-badge">{duration}</span> : null}
      </Link>
      <div className="search-result__content">
        <h2><Link href={`/watch/${encodeURIComponent(video.id)}`}>{video.title || "Untitled video"}</Link></h2>
        <p className="search-result__meta">{formatCount(video.viewCount)} views{date ? ` • ${date}` : ""}</p>
        {channelHref ? (
          <Link className="search-result__channel" href={channelHref}>
            <Avatar src={null} name={video.channelTitle} size={24} />
            {video.channelTitle || "Unknown channel"}
          </Link>
        ) : (
          <span className="search-result__channel">
            <Avatar src={null} name={video.channelTitle} size={24} />
            {video.channelTitle || "Unknown channel"}
          </span>
        )}
        {video.description ? <p className="search-result__description">{video.description}</p> : null}
        <div className="search-result__actions">
          <SaveButton videoId={video.id} returnTo={returnTo} />
          <a className="text-link" href={youtubeWatchUrl(video.id)} target="_blank" rel="noreferrer">Open on YouTube <ExternalLinkIcon /></a>
        </div>
      </div>
    </article>
  );
}

function ChannelSearchResult({ channel }: { channel: YouTubeChannelResource }) {
  return (
    <article className="search-result search-result--channel">
      <Link href={`/channel/${encodeURIComponent(channel.id)}`} aria-label={channel.title}>
        <Avatar src={channel.avatarUrl} name={channel.title} size={80} eager />
      </Link>
      <div className="search-result__content">
        <h2><Link href={`/channel/${encodeURIComponent(channel.id)}`}>{channel.title || "Untitled channel"}</Link></h2>
        <p className="search-result__meta">{formatCount(channel.subscriberCount)} subscribers · {formatCount(channel.videoCount)} videos</p>
        {channel.description ? <p className="search-result__description">{channel.description}</p> : null}
        <div className="search-result__actions">
          <Link className="button button--secondary button--small" href={`/channel/${encodeURIComponent(channel.id)}`}>View channel</Link>
          <a className="text-link" href={youtubeChannelUrl(channel.id)} target="_blank" rel="noreferrer">Open on YouTube <ExternalLinkIcon /></a>
        </div>
      </div>
    </article>
  );
}

export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const query = firstParam(params.q).trim();
  const requestedType = firstParam(params.type);
  const type = requestedType === "video" || requestedType === "channel" ? requestedType : "all";
  const pageToken = firstParam(params.pageToken) || undefined;
  const currentHref = searchHref(query, type, pageToken);
  await requirePageUser(query ? currentHref : "/search");

  if (!query) {
    return (
      <div className="page page--search">
        <EmptyState
          title="Search YouTube"
          message="Use the search field above to discover live videos and channels. Results stay separate from your saved library until you save them."
          action={<Link className="button button--primary" href="/">Back to saved videos</Link>}
        />
      </div>
    );
  }

  let result: YouTubeSearchResult | null = null;
  let error: string | null = null;
  try {
    result = await searchYouTube(query, {
      type: type === "all" ? undefined : type,
      maxResults: 20,
      pageToken,
    });
  } catch (caught) {
    error = errorMessage(caught);
  }

  return (
    <div className="page page--search">
      <div className="page-heading page-heading--compact">
        <div>
          <p className="eyebrow">Live YouTube discovery</p>
          <h1>Search results</h1>
          <p>Results for “{query}”</p>
        </div>
      </div>
      <div className="chip-row" aria-label="Filter search results">
        {(["all", "video", "channel"] as const).map((value) => (
          <Link key={value} className={`chip${type === value ? " chip--active" : ""}`} href={searchHref(query, value)}>
            {value === "all" ? "All" : value === "video" ? "Videos" : "Channels"}
          </Link>
        ))}
      </div>

      {error ? (
        <EmptyState
          title="YouTube search unavailable"
          message={error}
          action={<Link className="button button--secondary" href={currentHref}>Try again</Link>}
        />
      ) : !result || result.items.length === 0 ? (
        <EmptyState
          title="No results found"
          message="Try a different search term or clear the result type filter."
          action={<Link className="button button--secondary" href={searchHref(query, "all")}>Search all results</Link>}
        />
      ) : (
        <div className="search-results">
          {result.items.map((item) => item.kind === "video"
            ? <VideoSearchResult key={item.id} video={item} returnTo={currentHref} />
            : <ChannelSearchResult key={item.id} channel={item} />)}
        </div>
      )}

      {result?.nextPageToken ? (
        <div className="pagination">
          <Link className="button button--secondary" href={searchHref(query, type, result.nextPageToken)}>Next page</Link>
        </div>
      ) : null}
    </div>
  );
}
