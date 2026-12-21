import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NotificationList } from "../src/components/notification-list";
import type { NotificationItem } from "../src/lib/types";

const items: NotificationItem[] = [
  {
    id: "1",
    type: "comment_added",
    message: "New comment",
    href: "/watch/video1",
    createdAt: "2026-12-20T10:00:00Z",
    channel: { id: "UC123", name: "Example channel", avatarUrl: null, href: "/channel/UC123" },
    video: { id: "video1", title: "Example video", thumbnailUrl: null, href: "/watch/video1" },
  },
  { id: "2", type: "sync", message: "Sync completed", href: null, createdAt: "2026-12-20T11:00:00Z", status: "completed" },
  { id: "3", type: "video_synced", message: "New video", href: "/watch/video2", createdAt: "2026-12-19T10:00:00Z" },
];

describe("NotificationList date groups", () => {
  it("groups entries by UTC date in newest-first order", () => {
    const html = renderToStaticMarkup(<NotificationList items={items} />);
    expect(html).toContain("December 20, 2026");
    expect(html).toContain("December 19, 2026");
    expect(html.indexOf("December 20, 2026")).toBeLessThan(html.indexOf("December 19, 2026"));
    expect(html).toContain("New comment");
    expect(html).toContain("Sync completed");
    expect(html).toContain("UTC");
    expect(html).toContain("Example channel");
    expect(html).toContain("Example video");
    expect(html).toContain('href="/channel/UC123"');
    expect(html).toContain('href="/watch/video1"');
    expect(html).toContain("<img");
  });
});
