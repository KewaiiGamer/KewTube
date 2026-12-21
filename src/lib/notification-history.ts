import "server-only";

import { listBackupJobs } from "./backups";
import { listNotifications } from "./notifications";
import type { BackupJob, NotificationItem } from "./types";

function syncNotification(job: BackupJob): NotificationItem {
  const target = job.videoId
    ? `video ${job.videoId}`
    : job.channelId
      ? `channel ${job.channelId}`
      : "backup";
  const status = job.status === "completed"
    ? "completed"
    : job.status === "partial"
      ? "completed with issues"
      : job.status === "failed"
        ? "failed"
        : "in progress";
  return {
    id: `job-${job.id}`,
    type: "sync",
    message: `Sync ${status}: ${target}${job.error ? ` — ${job.error}` : ""}`,
    href: job.videoId
      ? `/watch/${encodeURIComponent(job.videoId)}`
      : job.channelId
        ? `/channel/${encodeURIComponent(job.channelId)}`
        : null,
    createdAt: new Date(job.startedAt ?? job.createdAt).toISOString(),
    status: job.status,
  };
}

/** Combine durable backup jobs and event notifications into one history. */
export async function getNotificationHistory(limit = 50): Promise<NotificationItem[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
  const [jobs, events] = await Promise.all([
    listBackupJobs({ limit: safeLimit }),
    listNotifications(safeLimit),
  ]);
  return [...jobs.slice(0, safeLimit).map(syncNotification), ...events]
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .slice(0, safeLimit);
}
