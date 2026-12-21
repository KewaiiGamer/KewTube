import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import type { Readable } from "node:stream";

import type { S3Client } from "@aws-sdk/client-s3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/db", () => ({ query: vi.fn(async () => []), withTransaction: vi.fn() }));

import { query } from "../src/lib/db";
import { downloadVideoMedia, mediaDownloadRoot } from "../src/lib/media";
import type { FilePotSettings } from "../src/lib/types";

const settings: FilePotSettings = {
  endpoint: "https://filepot.example",
  bucket: "kewtube",
  region: "us-east-1",
  accessKey: "access",
  secretKey: "secret",
  pathStyle: true,
};

/** A fake S3 client that drains each upload stream like the real client would. */
function fakeS3Client() {
  const keys: string[] = [];
  const client = {
    send: vi.fn(async (command: { input: { Key: string; Body: Readable } }) => {
      keys.push(command.input.Key);
      for await (const chunk of command.input.Body) void chunk;
      return {};
    }),
  };
  return { client: client as unknown as S3Client, keys };
}

const savedDownloadDir = process.env.MEDIA_DOWNLOAD_DIR;
let workspace: string;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(query).mockImplementation(async () => []);
  workspace = await mkdtemp(join(tmpdir(), "kewtube-media-test-"));
});

afterEach(async () => {
  if (savedDownloadDir === undefined) delete process.env.MEDIA_DOWNLOAD_DIR;
  else process.env.MEDIA_DOWNLOAD_DIR = savedDownloadDir;
  await rm(workspace, { recursive: true, force: true });
});

describe("media download directory", () => {
  it("uses MEDIA_DOWNLOAD_DIR, falling back to the OS temporary directory", () => {
    delete process.env.MEDIA_DOWNLOAD_DIR;
    expect(mediaDownloadRoot()).toBe(tmpdir());
    process.env.MEDIA_DOWNLOAD_DIR = "  /data/media  ";
    expect(mediaDownloadRoot()).toBe("/data/media");
  });

  it("downloads into a fresh directory under MEDIA_DOWNLOAD_DIR and removes it afterwards", async () => {
    const root = join(workspace, "media");
    process.env.MEDIA_DOWNLOAD_DIR = root;
    const { client, keys } = fakeS3Client();
    let downloadDirectory = "";

    const result = await downloadVideoMedia("abc123", {
      settings,
      s3Client: client,
      downloader: async (videoId, directory) => {
        downloadDirectory = directory;
        const file = join(directory, `${videoId}.mp4`);
        await writeFile(file, "video bytes");
        return file;
      },
    });

    expect(result).toMatchObject({ status: "ready", objectKey: "videos/abc123/abc123.mp4", sizeBytes: 11 });
    expect(keys).toEqual(["videos/abc123/abc123.mp4"]);
    expect(vi.mocked(query).mock.calls.some(([sql, params]) =>
      sql.includes("INSERT INTO activity_events") && (params as unknown[])[0] === "video_downloaded",
    )).toBe(true);
    expect(dirname(downloadDirectory)).toBe(root);
    expect(basename(downloadDirectory)).toMatch(/^kewtube-media-/);
    expect(existsSync(downloadDirectory)).toBe(false);
  });

  it("records a failed download when MEDIA_DOWNLOAD_DIR cannot be created", async () => {
    const blocker = join(workspace, "not-a-directory");
    await writeFile(blocker, "");
    process.env.MEDIA_DOWNLOAD_DIR = join(blocker, "media");
    const downloader = vi.fn();

    const result = await downloadVideoMedia("abc123", { settings, s3Client: fakeS3Client().client, downloader });

    expect(result.status).toBe("failed");
    expect(result.error).toMatch(/ENOTDIR|EEXIST/);
    expect(downloader).not.toHaveBeenCalled();
    const statuses = vi.mocked(query).mock.calls
      .filter(([sql]) => sql.includes("media_status"))
      .map(([, params]) => (params as unknown[])[1]);
    expect(statuses.at(-1)).toBe("failed");
    expect(vi.mocked(query).mock.calls.some(([sql, params]) =>
      sql.includes("INSERT INTO activity_events") && (params as unknown[])[0] === "download_failed",
    )).toBe(true);
  });

  it("keeps a ready result when the activity insert fails", async () => {
    vi.mocked(query).mockImplementation((sql) => {
      if (sql.includes("INSERT INTO activity_events")) return Promise.reject(new Error("activity unavailable"));
      return Promise.resolve([]);
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await downloadVideoMedia("abc123", {
      settings,
      s3Client: fakeS3Client().client,
      downloader: async (videoId, directory) => {
        const file = join(directory, `${videoId}.mp4`);
        await writeFile(file, "video bytes");
        return file;
      },
    });

    expect(result.status).toBe("ready");
    expect(errorSpy).toHaveBeenCalledWith("Unable to record download activity", expect.any(Error));
  });
});
