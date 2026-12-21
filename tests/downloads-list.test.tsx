import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DownloadsList } from "../src/components/downloads-list";
import type { MediaDownloadItem } from "../src/components/view-models";
import type { MediaStatus } from "../src/lib/types";

function download(status: MediaStatus): MediaDownloadItem {
  return {
    id: "video1",
    title: "Example video",
    thumbnailUrl: null,
    mediaStatus: status,
    mediaProgress: null,
    mediaProgressDetail: null,
    mediaError: status === "failed" ? "Download failed" : null,
    mediaUpdatedAt: null,
  };
}

describe("DownloadsList retry action", () => {
  it("offers retry for failed downloads and hides it for ready media", () => {
    const failed = renderToStaticMarkup(<DownloadsList initialDownloads={[download("failed")]} />);
    expect(failed).toContain("Retry download");

    const ready = renderToStaticMarkup(<DownloadsList initialDownloads={[download("ready")]} />);
    expect(ready).not.toContain("Retry download");
  });

  it("offers retry all only when retryable downloads exist", () => {
    const failed = renderToStaticMarkup(<DownloadsList initialDownloads={[download("failed")]} />);
    expect(failed).toContain("Retry all (1)");

    const ready = renderToStaticMarkup(<DownloadsList initialDownloads={[download("ready")]} />);
    expect(ready).not.toContain("Retry all (1)");
  });

  it("offers retry for unconfigured and queued downloads", () => {
    for (const status of ["not_configured", "pending"] as const) {
      const html = renderToStaticMarkup(<DownloadsList initialDownloads={[download(status)]} />);
      expect(html).toContain("Retry download");
    }
  });
});
