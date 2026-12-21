import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/db", () => ({ query: vi.fn() }));

import { query } from "../src/lib/db";
import { listNotifications, recordNotification } from "../src/lib/notifications";

const queryMock = vi.mocked(query);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("notification persistence", () => {
  it("records an event with its resource IDs", async () => {
    const tx = vi.fn();
    await recordNotification(tx as any, {
      type: "comment_added",
      message: "New comment",
      videoId: "video1",
    });

    expect(tx).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO notifications"), [
      "comment_added",
      "New comment",
      "video1",
      null,
    ]);
  });

  it("maps stored events to notification links", async () => {
    queryMock.mockResolvedValue([{
      id: 1,
      type: "comment_added",
      message: "New comment",
      video_id: "video1",
      channel_id: null,
      created_at: new Date("2026-12-20T10:00:00Z"),
    }] as any);

    const items = await listNotifications();
    expect(items[0]).toMatchObject({
      id: "event-1",
      type: "comment_added",
      href: "/watch/video1",
      createdAt: "2026-12-20T10:00:00.000Z",
    });
  });
});
