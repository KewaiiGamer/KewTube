"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { MediaDownloadItem } from "./view-models";
import { formatDate } from "./format";
import { MediaProgressBar } from "./media-progress";

export function DownloadsList({ initialDownloads }: { initialDownloads: MediaDownloadItem[] }) {
  const [downloads, setDownloads] = useState(initialDownloads);

  useEffect(() => {
    const interval = window.setInterval(async () => {
      try {
        const response = await fetch("/api/downloads", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json() as { downloads: MediaDownloadItem[] };
        setDownloads(data.downloads);
      } catch {
        // Keep the current list when a polling request fails.
      }
    }, 3000);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <div className="download-list">
      {downloads.map((item) => (
        <article className="download-item" key={item.id}>
          <Link className="download-item__thumbnail" href={`/watch/${encodeURIComponent(item.id)}`}>
            {item.thumbnailUrl ? <img src={item.thumbnailUrl} alt="" /> : <span>No thumbnail</span>}
          </Link>
          <div className="download-item__body">
            <Link href={`/watch/${encodeURIComponent(item.id)}`}><h2>{item.title}</h2></Link>
            <MediaProgressBar status={item.mediaStatus} progress={item.mediaProgress} detail={item.mediaProgressDetail} error={item.mediaError} />
            <p className="download-item__meta">Last update: {formatDate(item.mediaUpdatedAt) || "Not available"}</p>
          </div>
        </article>
      ))}
    </div>
  );
}
