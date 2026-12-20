import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/db", () => ({ query: vi.fn(), withTransaction: vi.fn() }));
vi.mock("@aws-sdk/lib-storage", () => ({ Upload: vi.fn() }));

import { downloadVideoMedia } from "../src/lib/media";
import type { FilePotSettings } from "../src/lib/types";

const settings: FilePotSettings = {
  endpoint: "https://filepot.example",
  bucket: "kewtube",
  region: "us-east-1",
  accessKey: "access",
  secretKey: "secret",
  pathStyle: true,
};

let workspace: string;
const savedDirectory = process.env.MEDIA_DOWNLOAD_DIR;

beforeEach(async () => {
  vi.clearAllMocks();
  workspace = await mkdtemp(join(tmpdir(), "kewtube-multipart-test-"));
  process.env.MEDIA_DOWNLOAD_DIR = workspace;
});

afterEach(async () => {
  if (savedDirectory === undefined) delete process.env.MEDIA_DOWNLOAD_DIR;
  else process.env.MEDIA_DOWNLOAD_DIR = savedDirectory;
  await rm(workspace, { recursive: true, force: true });
});

describe("large media uploads", () => {
  it("uses multipart upload for files above the threshold", async () => {
    const done = vi.fn().mockResolvedValue(undefined);
    vi.mocked(Upload).mockImplementation(function () { return { done }; } as any);
    const file = join(workspace, "large.mp4");
    await writeFile(file, Buffer.alloc(8 * 1024 * 1024 + 1));

    const result = await downloadVideoMedia("large-video", {
      settings,
      s3Client: {} as S3Client,
      downloader: async () => file,
    });

    expect(result.status).toBe("ready");
    expect(Upload).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledOnce();
  });
});
