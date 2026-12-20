import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("../src/lib/backups", () => ({ importVideoBackup: vi.fn(), importChannelBackup: vi.fn() }));

import { requireUser } from "../src/lib/auth";
import { importVideoBackup } from "../src/lib/backups";
import { POST } from "../src/app/api/import/route";

const requireUserMock = vi.mocked(requireUser);
const importVideoBackupMock = vi.mocked(importVideoBackup);

beforeEach(() => {
  vi.clearAllMocks();
  requireUserMock.mockResolvedValue({ id: 1, email: "member@example.com", role: "member" } as any);
});

function request(url: string): Request {
  return new Request("http://localhost/api/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
}

describe("import API route", () => {
  it("imports a video URL and returns its watch destination", async () => {
    importVideoBackupMock.mockResolvedValue({ status: "completed", videoId: "abc123", error: null } as any);
    const response = await POST(request("https://youtu.be/abc123"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ destination: "/watch/abc123" });
  });

  it("rejects an invalid URL", async () => {
    const response = await POST(request("not-a-youtube-url"));
    expect(response.status).toBe(400);
    expect(importVideoBackupMock).not.toHaveBeenCalled();
  });
});
