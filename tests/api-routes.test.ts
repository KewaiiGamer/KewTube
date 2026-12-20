import { Readable } from "node:stream";

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("../src/lib/backups", () => ({
  importVideoBackup: vi.fn(),
  importChannelBackup: vi.fn(),
  refreshChannelBackup: vi.fn(),
  getVideoBackup: vi.fn(),
  getChannelBackup: vi.fn(),
  deleteVideoBackup: vi.fn(),
  refreshVideoBackup: vi.fn(),
}));
vi.mock("../src/lib/youtube", () => ({ searchYouTube: vi.fn() }));
vi.mock("../src/lib/media", () => ({ getMediaObject: vi.fn(), downloadVideoMedia: vi.fn() }));

import { requireUser } from "../src/lib/auth";
import {
  deleteVideoBackup,
  getVideoBackup,
  getChannelBackup,
  importChannelBackup,
  importVideoBackup,
  refreshChannelBackup,
  refreshVideoBackup,
} from "../src/lib/backups";
import { downloadVideoMedia, getMediaObject } from "../src/lib/media";
import { searchYouTube } from "../src/lib/youtube";
import { POST as importChannel } from "../src/app/api/channels/route";
import { GET as health } from "../src/app/api/health/route";
import { GET as getMedia } from "../src/app/api/media/[id]/route";
import { POST as retryMedia } from "../src/app/api/videos/[id]/media/route";
import { GET as search } from "../src/app/api/search/route";
import { POST as importVideo } from "../src/app/api/videos/route";
import {
  DELETE as deleteVideo,
  GET as getVideo,
  POST as refreshVideo,
} from "../src/app/api/videos/[id]/route";

const requireUserMock = vi.mocked(requireUser);
const importVideoBackupMock = vi.mocked(importVideoBackup);
const importChannelBackupMock = vi.mocked(importChannelBackup);
const refreshChannelBackupMock = vi.mocked(refreshChannelBackup);
const getVideoBackupMock = vi.mocked(getVideoBackup);
const getChannelBackupMock = vi.mocked(getChannelBackup);
const deleteVideoBackupMock = vi.mocked(deleteVideoBackup);
const refreshVideoBackupMock = vi.mocked(refreshVideoBackup);
const searchYouTubeMock = vi.mocked(searchYouTube);
const getMediaObjectMock = vi.mocked(getMediaObject);
const downloadVideoMediaMock = vi.mocked(downloadVideoMedia);

const member = {
  id: 1,
  email: "member@example.com",
  role: "member" as const,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function postJson(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function context(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.resetAllMocks();
  requireUserMock.mockResolvedValue(member);
  getChannelBackupMock.mockResolvedValue(null);
});

describe("application API routes", () => {
  it("maps AuthError statuses and returns backup job results", async () => {
    requireUserMock.mockRejectedValueOnce(
      Object.assign(new Error("Authentication required"), {
        name: "AuthError",
        status: 401,
      }),
    );
    const unauthorized = await importVideo(postJson("http://localhost/api/videos", {
      url: "https://youtu.be/video1",
    }));
    expect(unauthorized.status).toBe(401);
    expect(await unauthorized.json()).toEqual({ error: "Authentication required" });

    importVideoBackupMock.mockResolvedValue({ jobId: 12, status: "completed" } as any);
    const response = await importVideo(postJson("http://localhost/api/videos", {
      url: "https://youtu.be/video1",
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ jobId: 12, status: "completed" });
    expect(importVideoBackupMock).toHaveBeenCalledWith("https://youtu.be/video1", {
      downloadMedia: true,
    });
  });

  it("validates video URLs before starting a backup", async () => {
    const response = await importVideo(postJson("http://localhost/api/videos", {
      url: "https://example.com/video1",
    }));
    expect(response.status).toBe(400);
    expect(importVideoBackupMock).not.toHaveBeenCalled();
  });

  it("imports channel URLs and synchronizes canonical channel IDs", async () => {
    importChannelBackupMock.mockResolvedValue({ jobId: 4, status: "completed" } as any);
    const imported = await importChannel(postJson("http://localhost/api/channels", {
      url: "https://www.youtube.com/@kewtube",
    }));
    expect(imported.status).toBe(200);
    expect(importChannelBackupMock).toHaveBeenCalledWith(
      "https://www.youtube.com/@kewtube",
      { downloadMedia: false },
    );

    refreshChannelBackupMock.mockResolvedValue({ jobId: 5, status: "partial" } as any);
    const synced = await importChannel(postJson("http://localhost/api/channels", {
      channelId: "UC123",
    }));
    expect(synced.status).toBe(200);
    expect(await synced.json()).toMatchObject({ jobId: 5, status: "partial" });
    expect(refreshChannelBackupMock).toHaveBeenCalledWith("UC123", {
      downloadMedia: false,
    });

    getChannelBackupMock.mockResolvedValue({ syncStatus: "syncing" } as any);
    const duplicate = await importChannel(postJson("http://localhost/api/channels", {
      channelId: "UC123",
    }));
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ error: "Channel sync is already in progress" });
  });

  it("gets, deletes, and refreshes a saved video", async () => {
    getVideoBackupMock.mockResolvedValue({ id: "video1", title: "Saved" } as any);
    const fetched = await getVideo(new Request("http://localhost/api/videos/video1"), context("video1"));
    expect(fetched.status).toBe(200);
    expect(await fetched.json()).toMatchObject({ id: "video1", title: "Saved" });

    deleteVideoBackupMock.mockResolvedValue(true);
    const deleted = await deleteVideo(new Request("http://localhost/api/videos/video1", {
      method: "DELETE",
    }), context("video1"));
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ success: true });

    refreshVideoBackupMock.mockResolvedValue({ jobId: 8, status: "completed" } as any);
    const refreshed = await refreshVideo(new Request("http://localhost/api/videos/video1", {
      method: "POST",
    }), context("video1"));
    expect(refreshed.status).toBe(200);
    expect(refreshVideoBackupMock).toHaveBeenCalledWith("video1", {
      downloadMedia: true,
    });
  });

  it("returns 404 for missing video records", async () => {
    getVideoBackupMock.mockResolvedValue(null);
    const response = await getVideo(new Request("http://localhost/api/videos/missing"), context("missing"));
    expect(response.status).toBe(404);
  });

  it("passes validated search parameters to YouTube", async () => {
    searchYouTubeMock.mockResolvedValue({ items: [], results: [], nextPageToken: null });
    const response = await search(new Request(
      "http://localhost/api/search?q=kewtube&type=video&maxResults=5",
    ));
    expect(response.status).toBe(200);
    expect(searchYouTubeMock).toHaveBeenCalledWith("kewtube", {
      type: "video",
      pageToken: undefined,
      maxResults: 5,
    });

    const invalid = await search(new Request("http://localhost/api/search?q=kewtube&type=playlist"));
    expect(invalid.status).toBe(400);
  });

  it("streams FilePot media with forwarded Range metadata", async () => {
    getMediaObjectMock.mockResolvedValue({
      Body: Readable.from([Buffer.from("hello")]),
      ContentType: "video/mp4",
      ContentLength: 5,
      ContentRange: "bytes 0-4/5",
      AcceptRanges: "bytes",
    } as any);
    const response = await getMedia(new Request("http://localhost/api/media/video1", {
      headers: { Range: "bytes=0-4" },
    }), context("video1"));
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes 0-4/5");
    expect(response.headers.get("Content-Type")).toBe("video/mp4");
    expect(await response.text()).toBe("hello");
    expect(getMediaObjectMock).toHaveBeenCalledWith("video1", "bytes=0-4");
  });

  it("retries a media download without refreshing the backup", async () => {
    getVideoBackupMock.mockResolvedValue({ id: "video1" } as any);
    downloadVideoMediaMock.mockResolvedValue({
      videoId: "video1",
      status: "downloading",
      objectKey: null,
      contentType: null,
      sizeBytes: null,
      error: null,
    } as any);
    const response = await retryMedia(new Request("http://localhost/api/videos/video1/media", {
      method: "POST",
    }), context("video1"));

    expect(response.status).toBe(200);
    expect(downloadVideoMediaMock).toHaveBeenCalledWith("video1");
    expect(refreshVideoBackupMock).not.toHaveBeenCalled();
  });

  it("returns 404 when media is not ready and exposes public health", async () => {
    getMediaObjectMock.mockResolvedValue(null);
    const missing = await getMedia(new Request("http://localhost/api/media/video1"), context("video1"));
    expect(missing.status).toBe(404);

    const healthy = await health();
    expect(healthy.status).toBe(200);
    expect(await healthy.json()).toEqual({ status: "ok" });
  });
});
