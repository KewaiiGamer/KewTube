"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { MediaStatus } from "@/lib/types";

export function MediaProgressBar({ status, progress, detail, error }: {
  status: MediaStatus | null;
  progress: number | null;
  detail: string | null;
  error: string | null;
}) {
  const percent = status === "ready" ? 100 : progress ?? 0;
  const label = status === "ready"
    ? "Downloaded"
    : status === "failed"
      ? "Download failed"
      : status === "not_configured"
        ? "Waiting for FilePot"
        : status === "downloading"
          ? "Downloading"
          : "Queued";

  return (
    <div className="media-progress" role="status">
      <div className="media-progress__header">
        <span>Local media · {label}</span>
        <span>{status === "not_configured" ? "—" : `${percent}%`}</span>
      </div>
      <div className="media-progress__track" aria-hidden="true">
        <div className="media-progress__fill" style={{ width: `${percent}%` }} />
      </div>
      {error || detail ? <p className="media-progress__detail">{error || detail}</p> : null}
    </div>
  );
}

export function MediaProgress({ videoId, initialStatus, initialProgress, initialDetail, initialError }: {
  videoId: string;
  initialStatus: MediaStatus | null;
  initialProgress: number | null;
  initialDetail: string | null;
  initialError: string | null;
}) {
  const router = useRouter();
  const [state, setState] = useState({
    status: initialStatus,
    progress: initialProgress,
    detail: initialDetail,
    error: initialError,
  });

  useEffect(() => {
    if (state.status === "ready" || state.status === "failed") return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const response = await fetch(`/api/videos/${encodeURIComponent(videoId)}/media`, { cache: "no-store" });
        if (!response.ok || cancelled) return;
        const data = await response.json() as {
          mediaStatus: MediaStatus;
          mediaProgress: number | null;
          mediaProgressDetail: string | null;
          mediaError: string | null;
        };
        if (cancelled) return;
        const previousStatus = state.status;
        setState({
          status: data.mediaStatus,
          progress: data.mediaProgress,
          detail: data.mediaProgressDetail,
          error: data.mediaError,
        });
        if (data.mediaStatus === "ready" && previousStatus !== "ready") router.refresh();
      } catch {
        // Keep the last known progress if a polling request fails.
      }
    };
    const interval = window.setInterval(refresh, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [router, state.status, videoId]);

  return <MediaProgressBar status={state.status} progress={state.progress} detail={state.detail} error={state.error} />;
}
