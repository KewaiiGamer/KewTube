import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("../src/lib/backups", () => ({ listBackupJobs: vi.fn() }));
vi.mock("../src/lib/notifications", () => ({ listNotifications: vi.fn() }));

import { requireUser } from "../src/lib/auth";
import { listBackupJobs } from "../src/lib/backups";
import { listNotifications } from "../src/lib/notifications";
import { GET as getNotifications } from "../src/app/api/notifications/route";

const requireUserMock = vi.mocked(requireUser);
const listBackupJobsMock = vi.mocked(listBackupJobs);
const listNotificationsMock = vi.mocked(listNotifications);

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

describe("notification history route", () => {
  it("combines sync jobs and event notifications newest first", async () => {
    listBackupJobsMock.mockResolvedValue([{
      id: 7,
      videoId: "video1",
      channelId: null,
      status: "completed",
      error: null,
      createdAt: new Date("2026-12-20T12:00:00Z"),
      startedAt: null,
    }] as any);
    listNotificationsMock.mockResolvedValue([{
      id: "event-1",
      type: "comment_added",
      message: "New comment",
      href: "/watch/video1",
      createdAt: "2026-12-19T12:00:00.000Z",
    }] as any);

    const response = await getNotifications();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.notifications[0]).toMatchObject({ id: "job-7", type: "sync", status: "completed" });
    expect(body.notifications[1]).toMatchObject({ id: "event-1", type: "comment_added" });
  });

  it("returns 401 without authentication", async () => {
    requireUserMock.mockRejectedValueOnce(Object.assign(new Error("Authentication required"), {
      name: "AuthError",
      status: 401,
    }));
    const response = await getNotifications();
    expect(response.status).toBe(401);
  });
});
