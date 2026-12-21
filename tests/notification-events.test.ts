import { beforeEach, describe, expect, it, vi } from "vitest";

const { transactionMock } = vi.hoisted(() => ({ transactionMock: vi.fn() }));

vi.mock("../src/lib/db", () => ({
  query: vi.fn(),
  withTransaction: transactionMock,
}));

import { query } from "../src/lib/db";
import {
  listBackupJobs,
  markDeletedComments,
  upsertCommentRecords,
  upsertVideoRecord,
} from "../src/lib/backups";

const tx = vi.fn();
const queryMock = vi.mocked(query);

beforeEach(() => {
  vi.resetAllMocks();
  transactionMock.mockImplementation(async (callback) => callback(tx));
});

function comment(overrides: Record<string, unknown> = {}) {
  return {
    id: "comment1",
    videoId: "video1",
    parentId: null,
    authorName: "Example user",
    text: "Comment",
    ...overrides,
  } as any;
}

describe("backup notification events", () => {
  it("creates the channel placeholder before recording a description event", async () => {
    tx.mockImplementation((sql: string) => {
      if (sql.includes("SELECT description, backed_up_at FROM videos")) {
        return Promise.resolve([{ description: "Old", backed_up_at: new Date() }]);
      }
      return Promise.resolve([]);
    });

    await upsertVideoRecord({
      id: "video1",
      channelId: "UC123",
      title: "Example",
      description: "New",
    } as any);

    const statements = tx.mock.calls.map((call) => call[0] as string);
    const channelIndex = statements.findIndex((sql) => sql.includes("INSERT INTO channels"));
    const notificationIndex = statements.findIndex((sql) => sql.includes("INSERT INTO notifications"));
    const videoIndex = statements.findIndex((sql) => sql.includes("INSERT INTO videos"));
    expect(channelIndex).toBeGreaterThanOrEqual(0);
    expect(notificationIndex).toBeGreaterThan(channelIndex);
    expect(videoIndex).toBeGreaterThan(notificationIndex);
  });

  it("counts new comments without writing one notification per comment", async () => {
    tx.mockResolvedValue([]);
    const count = await upsertCommentRecords([comment(), comment({ id: "comment2" })]);

    expect(count).toBe(2);
    const statements = tx.mock.calls.map((call) => call[0] as string);
    expect(statements.some((sql) => sql.includes("INSERT INTO notifications"))).toBe(false);
  });

  it("limits backup job queries", async () => {
    queryMock.mockResolvedValue([]);
    await listBackupJobs({ limit: 2 });

    expect(queryMock.mock.calls[0][0]).toContain("LIMIT $1");
    expect(queryMock.mock.calls[0][1]).toEqual([2]);
  });

  it("does not mark everything deleted when YouTube returns no threads", async () => {
    await markDeletedComments("video1", new Set(), true, "Example");
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("writes one deletion summary and clears a reappearing comment", async () => {
    tx.mockResolvedValueOnce([{ id: "comment1" }, { id: "comment2" }]);
    await markDeletedComments("video1", new Set(["comment3"]), true, "Example");

    const notification = tx.mock.calls.find((call) => (call[0] as string).includes("INSERT INTO notifications"));
    expect(notification?.[1]).toEqual([
      "comment_deleted",
      "2 comments deleted on YouTube for Example",
      "video1",
      null,
    ]);

    tx.mockResolvedValueOnce([{ backed_up_at: new Date() }]);
    await upsertCommentRecords([comment()]);
    const statements = tx.mock.calls.map((call) => call[0] as string);
    expect(statements.some((sql) => sql.includes("deleted_at = NULL"))).toBe(true);
  });
});
