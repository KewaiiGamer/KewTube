import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { VideoCard } from "../src/components/video-card";
import type { VideoCardData } from "../src/components/view-models";

function video(commentCount: number | null): VideoCardData {
  return {
    id: "video1",
    channelId: null,
    title: "Example video",
    thumbnailUrl: null,
    durationSeconds: null,
    viewCount: null,
    publishedAt: null,
    channelTitle: "Example channel",
    channelAvatarUrl: null,
    syncStatus: null,
    commentCount,
    latestCommentAt: null,
  };
}

describe("VideoCard comment notification", () => {
  it("shows new-comment counts on saved video cards", () => {
    const html = renderToStaticMarkup(<VideoCard video={video(2)} />);
    expect(html).toContain("2 new comments");
  });

  it("shows media status only when requested", () => {
    const withMedia = {
      ...video(0),
      mediaStatus: "downloading" as const,
      mediaProgress: 45,
      mediaProgressDetail: "45%",
      mediaError: null,
    };
    const visible = renderToStaticMarkup(<VideoCard video={withMedia} showMediaStatus />);
    expect(visible).toContain("Downloading");

    const hidden = renderToStaticMarkup(<VideoCard video={withMedia} />);
    expect(hidden).not.toContain("Downloading");
  });

  it("offers request syncing when enabled", () => {
    const html = renderToStaticMarkup(<VideoCard video={video(0)} showSyncAction />);
    expect(html).toContain("Request syncing");
  });

  it("uses singular text and hides the notification without comments", () => {
    const singular = renderToStaticMarkup(<VideoCard video={video(1)} />);
    expect(singular).toContain("1 new comment");

    const empty = renderToStaticMarkup(<VideoCard video={video(null)} />);
    expect(empty).not.toContain("new comment");
  });
});
