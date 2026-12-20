import { describe, expect, it } from "vitest";

import { parseYouTubeUrl, parseYouTubeUrlOrThrow } from "../src/lib/url";

describe("parseYouTubeUrl", () => {
  it.each([
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com/watch?v=dQw4w9WgXcQ&t=10s",
    "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
    "www.youtube.com/watch?v=dQw4w9WgXcQ",
  ])("parses watch URLs: %s", (input) => {
    expect(parseYouTubeUrl(input)).toEqual({ kind: "video", id: "dQw4w9WgXcQ" });
  });

  it.each([
    "https://youtu.be/dQw4w9WgXcQ",
    "https://www.youtu.be/dQw4w9WgXcQ?si=abc",
    "https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share",
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
    "https://www.youtube.com/live/dQw4w9WgXcQ?si=abc",
  ])("parses video URLs: %s", (input) => {
    expect(parseYouTubeUrl(input)).toEqual({ kind: "video", id: "dQw4w9WgXcQ" });
  });

  it("parses a channel ID URL and ignores trailing path segments", () => {
    expect(parseYouTubeUrl("https://www.youtube.com/channel/UC123456789/videos")).toEqual({
      kind: "channel",
      id: "UC123456789",
    });
  });

  it("parses a handle URL", () => {
    expect(parseYouTubeUrl("https://www.youtube.com/@KewTube/videos")).toEqual({
      kind: "channel",
      id: "KewTube",
      handle: "KewTube",
    });
  });

  it("parses a legacy username URL", () => {
    expect(parseYouTubeUrl("https://www.youtube.com/user/kewtube")).toEqual({
      kind: "channel",
      id: "kewtube",
      username: "kewtube",
    });
  });

  it("parses a custom channel URL", () => {
    expect(parseYouTubeUrl("https://www.youtube.com/c/KewTube/videos")).toEqual({
      kind: "channel",
      id: "KewTube",
      customName: "KewTube",
    });
  });

  it("provides a useful error when a parsed URL is required", () => {
    expect(() => parseYouTubeUrlOrThrow("https://example.com")).toThrowError(
      /Invalid or unsupported YouTube URL/,
    );
  });

  it.each([
    "",
    "not a url",
    "https://example.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/watch",
    "https://www.youtube.com/watch?v=",
    "https://www.youtube.com/feed/subscriptions",
    "https://www.youtube.com/@",
    "javascript:alert(1)",
  ])("returns null for invalid or unsupported input: %s", (input) => {
    expect(parseYouTubeUrl(input)).toBeNull();
  });
});
