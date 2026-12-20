"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { MediaDownloadItem } from "./view-models";
import { formatDate } from "./format";
import { MediaProgressBar } from "./media-progress";

function canRetry(status: MediaDownloadItem["mediaStatus"]): boolean {
  return status === "failed" || status === "not_configured" || status === "pending";
}

export function DownloadsList({ initialDownloads }: { initialDownloads: MediaDownloadItem[] }) {
  const [downloads, setDownloads] = useState(initialDownloads);
  const [retrying, setRetrying] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const refreshDownloads = useCallback(async () => {
    try {
      const response = await fetch("/api/downloads", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json() as { downloads: MediaDownloadItem[] };
      setDownloads(data.downloads);
    } catch {
      // Keep the current list when a polling or refresh request fails.
    }
  }, []);

  useEffect(() => {
    const interval = window.setInterval(refreshDownloads, 3000);
    return () => window.clearInterval(interval);
  }, [refreshDownloads]);

  async function retryDownload(item: MediaDownloadItem): Promise<void> {
    setRetrying((current) => new Set(current).add(item.id));
    setNotice(null);
    try {
      const response = await fetch(`/api/videos/${encodeURIComponent(item.id)}/media`, { method: "POST" });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to retry download");
      await refreshDownloads();
      setNotice({ kind: "success", text: `Retry finished for ${item.title}.` });
    } catch (error) {
      await refreshDownloads();
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Unable to retry download",
      });
    } finally {
      setRetrying((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
    }
  }

  return (
    <div className="download-list">
      {notice ? (
        <p
          role="status"
          className={notice.kind === "error" ? "download-list__notice download-list__notice--error" : "download-list__notice"}
        >
          {notice.text}
        </p>
      ) : null}
      {downloads.map((item) => (
        <article className="download-item" key={item.id}>
          <Link className="download-item__thumbnail" href={`/watch/${encodeURIComponent(item.id)}`}>
            {item.thumbnailUrl ? <img src={item.thumbnailUrl} alt="" /> : <span>No thumbnail</span>}
          </Link>
          <div className="download-item__body">
            <Link href={`/watch/${encodeURIComponent(item.id)}`}><h2>{item.title}</h2></Link>
            <MediaProgressBar status={item.mediaStatus} progress={item.mediaProgress} detail={item.mediaProgressDetail} error={item.mediaError} />
            <p className="download-item__meta">Last update: {formatDate(item.mediaUpdatedAt) || "Not available"}</p>
            {canRetry(item.mediaStatus) ? (
              <div className="download-item__actions">
                <button
                  type="button"
                  className="button button--secondary button--small"
                  disabled={retrying.has(item.id)}
                  aria-label={`Retry download for ${item.title}`}
                  onClick={() => retryDownload(item)}
                >
                  {retrying.has(item.id) ? "Retrying…" : "Retry download"}
                </button>
              </div>
            ) : null}
          </div>
        </article>
      ))}
    </div>
  );
}
