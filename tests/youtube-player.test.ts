import { afterEach, describe, expect, it, vi } from "vitest";

import { getYouTubeStreamUrl } from "../src/lib/youtube-player";

const savedKey = process.env.YOUTUBE_API_KEY;
afterEach(() => {
  if (savedKey === undefined) delete process.env.YOUTUBE_API_KEY;
  else process.env.YOUTUBE_API_KEY = savedKey;
});

describe("getYouTubeStreamUrl", () => {
  it("uses the OAuth token to resolve an MP4 player URL", async () => {
    process.env.YOUTUBE_API_KEY = "test-key";
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      streamingData: { formats: [{ url: "https://media.example/video.mp4", mimeType: "video/mp4" }] },
    }), { status: 200 }));
    await expect(getYouTubeStreamUrl("video1", "oauth-token", { fetch: fetcher })).resolves.toBe("https://media.example/video.mp4");
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("test-key");
    expect(init.headers).toMatchObject({ Authorization: "Bearer oauth-token" });
    expect(JSON.parse(String(init.body)).videoId).toBe("video1");
  });

  it("returns null when the player does not provide a playable URL", async () => {
    process.env.YOUTUBE_API_KEY = "test-key";
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ playabilityStatus: { status: "ERROR" } }), { status: 200 }));
    await expect(getYouTubeStreamUrl("video1", "oauth-token", { fetch: fetcher })).resolves.toBeNull();
  });
});
