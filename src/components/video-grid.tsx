import type { ReactNode } from "react";

import { EmptyState } from "./empty-state";
import { VideoCard } from "./video-card";
import type { VideoCardData } from "./view-models";

export function VideoGrid({ videos, emptyTitle, emptyMessage, emptyAction, showMediaStatus = false, showSyncAction = false }: {
  videos: VideoCardData[];
  emptyTitle?: string;
  emptyMessage?: string;
  emptyAction?: ReactNode;
  showMediaStatus?: boolean;
  showSyncAction?: boolean;
}) {
  if (videos.length === 0) {
    return (
      <EmptyState
        title={emptyTitle ?? "No saved videos yet"}
        message={emptyMessage ?? "Search YouTube or import a URL to start your backup library."}
        action={emptyAction}
      />
    );
  }
  return (
    <div className="video-grid">
      {videos.map((video, index) => <VideoCard key={video.id} video={video} priority={index < 4} showMediaStatus={showMediaStatus} showSyncAction={showSyncAction} />)}
    </div>
  );
}
