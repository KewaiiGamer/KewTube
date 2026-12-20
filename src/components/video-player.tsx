"use client";

import { useEffect, useState } from "react";

import type { MediaStatus } from "@/lib/types";
import { AlertIcon, ExternalLinkIcon } from "./icons";

export function VideoPlayer({ videoId, mediaStatus, mediaError, title, thumbnailUrl }: {
  videoId: string;
  mediaStatus: MediaStatus | null;
  mediaError: string | null;
  title: string;
  thumbnailUrl: string | null;
}) {
  const [fallback, setFallback] = useState(mediaStatus !== "ready");

  useEffect(() => {
    setFallback(mediaStatus !== "ready");
  }, [mediaStatus, videoId]);

  const local = mediaStatus === "ready" && !fallback;
  const youtubeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const statusMessage = mediaStatus === "not_configured"
    ? "Local media is not configured. Playing the YouTube embed instead."
    : mediaStatus === "pending" || mediaStatus === "downloading"
      ? "Local media is still processing. Playing the YouTube embed instead."
      : mediaError || "Local media is unavailable. Playing the YouTube embed instead.";

  return (
    <div className="video-player">
      <div className="video-player__frame">
        {local ? (
          <video
            key={videoId}
            src={`/api/media/${encodeURIComponent(videoId)}`}
            poster={thumbnailUrl ?? undefined}
            controls
            playsInline
            preload="metadata"
            onError={() => setFallback(true)}
          >
            Your browser does not support local video playback.
          </video>
        ) : (
          <iframe
            src={`https://www.youtube.com/embed/${encodeURIComponent(videoId)}`}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        )}
      </div>
      {!local ? (
        <div className="player-fallback-note" role="status">
          <AlertIcon />
          <span>{statusMessage}</span>
          <a href={youtubeUrl} target="_blank" rel="noreferrer">Watch on YouTube <ExternalLinkIcon /></a>
        </div>
      ) : null}
    </div>
  );
}
