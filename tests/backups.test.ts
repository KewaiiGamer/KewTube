import { describe, expect, it, vi } from "vitest";

import {
  collectPaginatedPages,
  deduplicateById,
  chunkArray,
  getChannelListFilter,
  getChannelUploads,
  getVideoCommentThreads,
  normalizeChannelResource,
  normalizeCommentThread,
  normalizeVideoResource,
  parseISO8601Duration,
  resolveChannel,
  searchYouTube,
} from "../src/lib/youtube";
import type { YouTubeChannelResource } from "../src/lib/types";

describe("YouTube pagination and synchronization helpers", () => {
  it("follows every nextPageToken and preserves page order", async () => {
    const fetchPage = vi.fn(async (pageToken: string | undefined) => {
      if (!pageToken) return { items: [1, 2], nextPageToken: "two" };
      if (pageToken === "two") return { items: [3], nextPageToken: null };
      throw new Error("unexpected token");
    });

    await expect(collectPaginatedPages(fetchPage)).resolves.toEqual([1, 2, 3]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage.mock.calls[1]?.[0]).toBe("two");
  });

  it("rejects a repeated continuation token instead of looping forever", async () => {
    await expect(
      collectPaginatedPages(async () => ({ items: [], nextPageToken: "same" })),
    ).rejects.toThrow(/repeated nextPageToken/);
  });

  it("deduplicates IDs without changing first-seen order and chunks API batches", () => {
    expect(
      deduplicateById([{ id: "a", value: 1 }, { id: "b" }, { id: "a", value: 2 }], (item) => item.id),
    ).toEqual([{ id: "a", value: 1 }, { id: "b" }]);
    expect(chunkArray([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("maps channel URL forms to Data API filters", () => {
    expect(getChannelListFilter({ kind: "channel", id: "UC123" })).toEqual({
      param: "id",
      value: "UC123",
    });
    expect(getChannelListFilter({ kind: "channel", id: "name", handle: "name" })).toEqual({
      param: "forHandle",
      value: "@name",
    });
    expect(getChannelListFilter({ kind: "channel", id: "legacy", username: "legacy" })).toEqual({
      param: "forUsername",
      value: "legacy",
    });
  });
});

describe("YouTube resource normalization", () => {
  it("hydrates durations, counts, and raw dislikes when supplied", () => {
    const video = normalizeVideoResource({
      id: "video1",
      snippet: {
        channelId: "UC123",
        title: "A video",
        publishedAt: "2026-01-01T00:00:00Z",
      },
      contentDetails: { duration: "PT1H2M3.5S" },
      statistics: { viewCount: "42", likeCount: "7", dislikeCount: "2" },
    });
    expect(video).toMatchObject({
      id: "video1",
      channelId: "UC123",
      title: "A video",
      durationSeconds: 3723.5,
      viewCount: 42,
      likeCount: 7,
      dislikeCount: 2,
    });
    expect(parseISO8601Duration("P1DT2H")).toBe(93600);
  });

  it("retains rich channel metadata and social links", () => {
    const channel = normalizeChannelResource({
      id: "UC123",
      snippet: {
        title: "Channel",
        description: "Description",
        customUrl: "@channel",
        thumbnails: { high: { url: "https://img.example/avatar.jpg" } },
      },
      statistics: { subscriberCount: "10", hiddenSubscriberCount: false, videoCount: "2" },
      contentDetails: { relatedPlaylists: { uploads: "UU123" } },
      brandingSettings: {
        channel: {
          associatedWebsiteUrl: "https://example.com",
          socialLinks: [{ title: "Mastodon", url: "https://social.example/@channel" }],
        },
        image: { bannerExternalUrl: "https://img.example/banner.jpg" },
      },
    });
    expect(channel).toMatchObject({
      id: "UC123",
      handle: "channel",
      title: "Channel",
      description: "Description",
      subscriberCount: 10,
      videoCount: 2,
      uploadsPlaylistId: "UU123",
      bannerUrl: "https://img.example/banner.jpg",
    });
    expect(channel?.socialLinks).toEqual(
      expect.arrayContaining([
        { label: "Mastodon", url: "https://social.example/@channel" },
        { label: "Website", url: "https://example.com" },
      ]),
    );
  });

  it("assigns reply parent IDs and retains the thread reply count", () => {
    const thread = normalizeCommentThread({
      id: "thread1",
      snippet: {
        videoId: "video1",
        totalReplyCount: 2,
        topLevelComment: {
          id: "comment1",
          snippet: { textOriginal: "Top level", authorDisplayName: "Author" },
        },
        replies: {
          comments: [{ id: "reply1", snippet: { textOriginal: "Reply" } }],
        },
      },
    });
    expect(thread?.topLevel).toMatchObject({ id: "comment1", replyCount: 2 });
    expect(thread?.replies[0]).toMatchObject({ id: "reply1", parentId: "comment1" });
  });
});

describe("YouTube service pagination and resolution", () => {
  it("emits earlier upload pages when a later page fails", async () => {
    const emitted: string[][] = [];
    const fetchMock = vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
      if (url.searchParams.get("pageToken") === "next") {
        return new Response(JSON.stringify({ error: { message: "quota exceeded" } }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          items: [{
            id: "playlist-entry",
            snippet: { resourceId: { videoId: "video1" }, title: "Upload" },
            contentDetails: { videoId: "video1" },
          }],
          nextPageToken: "next",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    const channel = { uploadsPlaylistId: "UU123" } as YouTubeChannelResource;

    await expect(
      getChannelUploads("UC123", {
        apiKey: "test-key",
        fetch: fetchMock as typeof fetch,
        channel,
        onPage: (page) => {
          emitted.push(page.map((video) => video.id));
        },
      }),
    ).rejects.toThrow(/quota exceeded/);
    expect(emitted).toEqual([["video1"]]);
  });

  it("fetches complete replies beyond the embedded preview", async () => {
    const fetchMock = vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
      const body = url.pathname.endsWith("/commentThreads")
        ? {
            items: [{
              id: "thread1",
              snippet: {
                videoId: "video1",
                totalReplyCount: 2,
                topLevelComment: { id: "comment1", snippet: { textOriginal: "Top" } },
                replies: { comments: [{ id: "reply1", snippet: { textOriginal: "Preview" } }] },
              },
            }],
          }
        : {
            items: [
              { id: "reply1", snippet: { textOriginal: "Full reply" } },
              { id: "reply2", snippet: { textOriginal: "Second reply" } },
            ],
          };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const threads = await getVideoCommentThreads("video1", {
      apiKey: "test-key",
      fetch: fetchMock as typeof fetch,
    });
    expect(threads[0]?.replies.map((reply) => reply.id)).toEqual(["reply1", "reply2"]);
    expect(threads[0]?.replies[0]?.text).toBe("Full reply");
  });

  it("keeps API-derived handles when resolving a channel by ID", async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({
        items: [{ id: "UC123", snippet: { title: "Channel", customUrl: "@channel" } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ));
    const channel = await resolveChannel(
      { kind: "channel", id: "UC123" },
      { apiKey: "test-key", fetch: fetchMock as typeof fetch },
    );
    expect(channel.handle).toBe("channel");
  });
});

describe("searchYouTube hydration", () => {
  it("replaces search IDs with full video details", async () => {
    const fetchMock = vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
      if (url.pathname.endsWith("/search")) {
        return new Response(
          JSON.stringify({
            items: [{ id: { videoId: "video1" }, snippet: { title: "Search title" } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.pathname.endsWith("/videos")) {
        return new Response(
          JSON.stringify({
            items: [{
              id: "video1",
              snippet: { title: "Full title", channelId: "UC123" },
              statistics: { viewCount: "100", likeCount: "9" },
              contentDetails: { duration: "PT10S" },
            }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await searchYouTube("query", {
      apiKey: "test-key",
      fetch: fetchMock as typeof fetch,
    });
    expect(result.items[0]).toMatchObject({
      kind: "video",
      id: "video1",
      title: "Full title",
      likeCount: 9,
      durationSeconds: 10,
    });
    expect(result.results).toEqual(result.items);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
