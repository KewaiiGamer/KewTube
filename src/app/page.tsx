import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { listSavedVideos } from "@/components/server-content";
import { VideoGrid } from "@/components/video-grid";
import { requirePageUser } from "@/lib/page-auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Home" };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default async function HomePage() {
  await requirePageUser("/");
  let videos: Awaited<ReturnType<typeof listSavedVideos>> = [];
  let error: string | null = null;
  try {
    videos = await listSavedVideos({ limit: 24 });
  } catch (caught) {
    error = errorMessage(caught);
  }

  return (
    <div className="page page--home">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Your backup library</p>
          <h1>Home</h1>
          <p>Recently saved videos, ready to watch.</p>
        </div>
        <Link className="button button--primary" href="/search">Discover on YouTube</Link>
      </div>
      {error ? (
        <EmptyState
          title="Saved videos are unavailable"
          message={`The backup library could not be loaded. ${error}`}
          action={<Link className="button button--secondary" href="/search">Search YouTube</Link>}
        />
      ) : (
        <VideoGrid
          videos={videos}
          emptyTitle="Your library is ready for its first video"
          emptyMessage="Search YouTube or use Import in the masthead to save a video, channel, comments, and media."
          emptyAction={<Link className="button button--primary" href="/search">Search YouTube</Link>}
        />
      )}
    </div>
  );
}
