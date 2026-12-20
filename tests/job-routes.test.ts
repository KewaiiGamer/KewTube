import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("../src/lib/backups", () => ({ getBackupJob: vi.fn() }));

import { requireUser } from "../src/lib/auth";
import { getBackupJob } from "../src/lib/backups";
import { GET as getJob } from "../src/app/api/jobs/[id]/route";

const requireUserMock = vi.mocked(requireUser);
const getBackupJobMock = vi.mocked(getBackupJob);

beforeEach(() => {
  vi.resetAllMocks();
  requireUserMock.mockResolvedValue({
    id: 1,
    email: "member@example.com",
    role: "member",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
});

function context(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

describe("backup job routes", () => {
  it("returns job status and errors", async () => {
    getBackupJobMock.mockResolvedValue({
      id: 12,
      status: "partial",
      error: "Comment page failed",
    } as any);
    const response = await getJob(new Request("http://localhost/api/jobs/12"), context("12"));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ id: 12, status: "partial", error: "Comment page failed" });
    expect(getBackupJobMock).toHaveBeenCalledWith(12);
  });

  it("returns 401 without authentication", async () => {
    requireUserMock.mockRejectedValueOnce(Object.assign(new Error("Authentication required"), {
      name: "AuthError",
      status: 401,
    }));
    const response = await getJob(new Request("http://localhost/api/jobs/12"), context("12"));

    expect(response.status).toBe(401);
    expect(getBackupJobMock).not.toHaveBeenCalled();
  });

  it("returns 404 for a missing job and 400 for an invalid id", async () => {
    getBackupJobMock.mockResolvedValue(null);
    const missing = await getJob(new Request("http://localhost/api/jobs/99"), context("99"));
    expect(missing.status).toBe(404);

    const invalid = await getJob(new Request("http://localhost/api/jobs/nope"), context("nope"));
    expect(invalid.status).toBe(400);
    expect(getBackupJobMock).toHaveBeenCalledTimes(1);
  });
});
