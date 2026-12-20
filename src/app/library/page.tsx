import Link from "next/link";

import { Avatar } from "@/components/avatar";
import { EmptyState } from "@/components/empty-state";
import { formatCount } from "@/components/format";
import { countSavedChannels, listSavedChannels, listSavedVideos } from "@/components/server-content";
import { VideoGrid } from "@/components/video-grid";
import { requirePageUser } from "@/lib/page-auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Library" };

const CHANNEL_PAGE_SIZE = 24;

type LibrarySearchParams = Promise<{ channelPage?: string | string[] }>;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function pageNumber(value: string): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
}

export default async function LibraryPage({ searchParams }: { searchParams: LibrarySearchParams }) {
  await requirePageUser("/library");
  const query = await searchParams;
  const requestedPage = pageNumber(firstParam(query.channelPage));
  let channelError: string | null = null;
  let totalChannels = 0;

  try {
    totalChannels = await countSavedChannels();
  } catch (error) {
    channelError = errorMessage(error);
  }

  const totalPages = Math.max(1, Math.ceil(totalChannels / CHANNEL_PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);
  const [videoResult, channelResult] = await Promise.allSettled([
    listSavedVideos({ limit: 100 }),
    listSavedChannels(CHANNEL_PAGE_SIZE, (currentPage - 1) * CHANNEL_PAGE_SIZE),
  ]);
  const videos = videoResult.status === "fulfilled" ? videoResult.value : [];
  const channels = channelResult.status === "fulfilled" ? channelResult.value : [];
  const videoError = videoResult.status === "rejected" ? errorMessage(videoResult.reason) : null;
  if (channelResult.status === "rejected") channelError = errorMessage(channelResult.reason);

  return (
    <div className="page page--library">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Saved content</p>
          <h1>Library</h1>
          <p>Your durable video and channel backups, all in one place.</p>
        </div>
        <span className="library-count">{videos.length} videos · {totalChannels} channels</span>
      </div>

      {channelError ? <div className="notice notice--warning">{channelError}</div> : null}
      {!channelError && channels.length > 0 ? (
        <section className="library-channels" aria-labelledby="saved-channels-heading">
          <div className="section-heading"><h2 id="saved-channels-heading">Saved channels</h2></div>
          <div className="channel-card-grid">
            {channels.map((channel) => (
              <Link className="channel-card" href={`/channel/${encodeURIComponent(channel.id)}`} key={channel.id}>
                <Avatar src={channel.avatarUrl} name={channel.title} size={56} />
                <span className="channel-card__details">
                  <strong>{channel.title || "Untitled channel"}</strong>
                  <span>{formatCount(channel.subscriberCount)} subscribers</span>
                  <span>{formatCount(channel.downloadedCount)} downloaded</span>
                  <span>{formatCount(channel.savedCount)} saved</span>
                  <span>{formatCount(channel.notSavedCount)} not saved</span>
                </span>
              </Link>
            ))}
          </div>
          {totalPages > 1 ? (
            <nav className="pagination" aria-label="Saved channel pages">
              {currentPage > 1 ? <Link className="button button--secondary button--small" href={`/library?channelPage=${currentPage - 1}`}>Previous</Link> : null}
              <span aria-current="page">Page {currentPage} of {totalPages}</span>
              {currentPage < totalPages ? <Link className="button button--secondary button--small" href={`/library?channelPage=${currentPage + 1}`}>Next</Link> : null}
            </nav>
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby="saved-videos-heading">
        <div className="section-heading">
          <h2 id="saved-videos-heading">Saved videos</h2>
          <Link className="text-link" href="/search">Find more</Link>
        </div>
        {videoError ? (
          <EmptyState title="Videos could not be loaded" message={videoError} />
        ) : (
          <VideoGrid
            videos={videos}
            emptyTitle="No videos in your library"
            emptyMessage="Import a YouTube video or channel to create your first durable backup."
            emptyAction={<Link className="button button--primary" href="/search">Search YouTube</Link>}
          />
        )}
      </section>
    </div>
  );
}
