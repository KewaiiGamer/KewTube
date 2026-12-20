import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/db", () => ({ query: vi.fn() }));

import { query } from "../src/lib/db";
import { countSavedChannels, listSavedChannels } from "../src/components/server-content";

const queryMock = vi.mocked(query);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("saved channel counters", () => {
  it("paginates every saved channel and counts the full result set", async () => {
    queryMock.mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: "57" }]);

    await listSavedChannels(24, 48);
    expect(queryMock.mock.calls[0][1]).toEqual([24, 48]);
    expect(queryMock.mock.calls[0][0]).toContain("LIMIT $1 OFFSET $2");

    expect(await countSavedChannels()).toBe(57);
    expect(queryMock.mock.calls[1][0]).toContain("COUNT(*)");
  });

  it("includes channels with saved videos and maps all counters", async () => {
    queryMock.mockResolvedValue([{
      id: "UC123",
      title: "Example channel",
      social_links: [],
      backed_up_at: null,
      created_at: new Date(),
      updated_at: new Date(),
      downloaded_count: "2",
      saved_count: "3",
      not_saved_count: "4",
    }] as any);

    const channels = await listSavedChannels();
    expect(channels).toHaveLength(1);
    expect(channels[0]).toMatchObject({
      id: "UC123",
      downloadedCount: 2,
      savedCount: 3,
      notSavedCount: 4,
    });
    const [sql] = queryMock.mock.calls[0];
    expect(sql).toContain("saved.backed_up_at IS NOT NULL");
    expect(sql).toContain("v.media_status = 'ready'");
  });
});
