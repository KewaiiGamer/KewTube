import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { VideoPlayer } from "../src/components/video-player";

const props = {
  videoId: "video1",
  title: "Example video",
  thumbnailUrl: null,
  mediaError: null,
};

describe("VideoPlayer media selection", () => {
  it("uses the local player for ready media", () => {
    const html = renderToStaticMarkup(<VideoPlayer {...props} mediaStatus="ready" />);
    expect(html).toContain("<video");
    expect(html).not.toContain("<iframe");
  });

  it("uses the YouTube embed when local media is unavailable", () => {
    const html = renderToStaticMarkup(<VideoPlayer {...props} mediaStatus="failed" />);
    expect(html).toContain("<iframe");
    expect(html).toContain("Local media is unavailable. Playing the YouTube embed instead.");
  });
});
