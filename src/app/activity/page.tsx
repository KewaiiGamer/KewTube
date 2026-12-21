import Link from "next/link";

import { ActivityChart } from "@/components/activity-chart";
import { EmptyState } from "@/components/empty-state";
import { NotificationList } from "@/components/notification-list";
import { getActivityLog } from "@/lib/activity";
import { requirePageUser } from "@/lib/page-auth";
import type { ActivityLog, ActivityRange } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Activity log" };

type ActivitySearchParams = Promise<{ range?: string | string[] }>;

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function ActivityPage({ searchParams }: { searchParams: ActivitySearchParams }) {
  await requirePageUser("/activity");
  const query = await searchParams;
  const range: ActivityRange = firstParam(query.range) === "month" ? "month" : "day";
  let log: ActivityLog = { entries: [], metrics: [] };
  let error: string | null = null;
  try {
    log = await getActivityLog(range);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Unable to load activity";
  }

  const entries = log.entries.map((entry) => ({
    id: entry.id,
    type: "sync" as const,
    message: entry.message,
    href: entry.href,
    createdAt: entry.createdAt,
    status: entry.type === "download_failed" ? "failed" as const : undefined,
    channel: entry.channelId ? {
      id: entry.channelId,
      name: entry.channelName || entry.channelId,
      avatarUrl: entry.channelAvatarUrl ?? null,
      href: `/channel/${encodeURIComponent(entry.channelId)}`,
    } : undefined,
    video: entry.videoId ? {
      id: entry.videoId,
      title: entry.videoTitle || entry.videoId,
      thumbnailUrl: entry.videoThumbnailUrl ?? null,
      href: `/watch/${encodeURIComponent(entry.videoId)}`,
    } : undefined,
  }));

  return (
    <div className="page activity-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Project activity</p>
          <h1>Activity log</h1>
          <p>Downloads, errors, likes, comments, and subscriber changes over the selected period.</p>
        </div>
      </div>
      <div className="activity-range" aria-label="Activity period">
        <Link className={`button button--small ${range === "day" ? "button--primary" : "button--secondary"}`} href="/activity?range=day" aria-current={range === "day" ? "page" : undefined}>Day</Link>
        <Link className={`button button--small ${range === "month" ? "button--primary" : "button--secondary"}`} href="/activity?range=month" aria-current={range === "month" ? "page" : undefined}>Month</Link>
      </div>
      {error ? <EmptyState title="Activity unavailable" message={error} /> : (
        <>
          <div className="activity-charts">
            <ActivityChart title="New likes" data={log.metrics} dataKey="likes" />
            <ActivityChart title="New comments" data={log.metrics} dataKey="comments" />
            <ActivityChart title="New subscribers" data={log.metrics} dataKey="subscribers" />
          </div>
          <section aria-labelledby="recent-activity-heading">
            <div className="section-heading"><h2 id="recent-activity-heading">Recent activity</h2></div>
            {entries.length > 0 ? <NotificationList items={entries} /> : <EmptyState title="No activity yet" message="Sync or download content to start the activity log." />}
          </section>
        </>
      )}
    </div>
  );
}
