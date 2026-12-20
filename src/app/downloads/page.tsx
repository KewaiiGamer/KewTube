import Link from "next/link";

import { DownloadsList } from "@/components/downloads-list";
import { EmptyState } from "@/components/empty-state";
import { listMediaDownloads } from "@/components/server-content";
import { requirePageUser } from "@/lib/page-auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Downloads" };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default async function DownloadsPage() {
  await requirePageUser("/downloads");
  let downloads: Awaited<ReturnType<typeof listMediaDownloads>> = [];
  let error: string | null = null;
  try {
    downloads = await listMediaDownloads(200);
  } catch (caught) {
    error = errorMessage(caught);
  }

  return (
    <div className="page page--downloads">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Media storage</p>
          <h1>Downloads</h1>
          <p>Track local media downloads and their FilePot storage status.</p>
        </div>
        <Link className="button button--secondary" href="/library">Open library</Link>
      </div>
      {error ? <EmptyState title="Downloads could not be loaded" message={error} /> : downloads.length > 0 ? (
        <DownloadsList initialDownloads={downloads} />
      ) : (
        <EmptyState
          title="No downloads yet"
          message="Save a video with media enabled to see its download progress here."
          action={<Link className="button button--primary" href="/search">Find a video</Link>}
        />
      )}
    </div>
  );
}
