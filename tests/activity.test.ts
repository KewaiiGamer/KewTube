import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/db", () => ({ query: vi.fn() }));

import { query } from "../src/lib/db";
import { getActivityLog, recordActivityEvent } from "../src/lib/activity";

const queryMock = vi.mocked(query);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("activity log", () => {
  it("records activity events with values and resource IDs", async () => {
    const tx = vi.fn();
    await recordActivityEvent(tx as any, {
      type: "like_changed",
      resourceId: "video1",
      message: "2 new likes",
      value: 2,
    });

    expect(tx).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO activity_events"), [
      "like_changed",
      "video1",
      "2 new likes",
      2,
    ]);
  });

  it("aggregates daily metrics and maps activity links", async () => {
    queryMock
      .mockResolvedValueOnce([{
        id: 1,
        type: "video_downloaded",
        resource_id: "video1",
        message: "Downloaded video1",
        value: 1,
        created_at: new Date("2026-12-20T10:00:00Z"),
      }])
      .mockResolvedValueOnce([{
        bucket: new Date("2026-12-20T10:00:00Z"),
        likes: "2",
        comments: "3",
        subscribers: "4",
      }]);

    const log = await getActivityLog("day");
    expect(log.entries[0]).toMatchObject({ href: "/watch/video1", value: 1 });
    expect(log.metrics[0]).toMatchObject({ likes: 2, comments: 3, subscribers: 4 });
    expect(queryMock.mock.calls[0][0]).toContain("24 hours");
    expect(queryMock.mock.calls[1][0]).toContain("DATE_TRUNC('hour'");
  });

  it("uses daily buckets for the month range", async () => {
    queryMock.mockResolvedValue([]);
    await getActivityLog("month");

    expect(queryMock.mock.calls[0][0]).toContain("30 days");
    expect(queryMock.mock.calls[1][0]).toContain("DATE_TRUNC('day'");
  });
});
