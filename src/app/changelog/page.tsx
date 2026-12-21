import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { NotificationList } from "@/components/notification-list";
import { getNotificationHistory } from "@/lib/notification-history";
import { requirePageUser } from "@/lib/page-auth";
import type { NotificationItem } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Backup history" };

export default async function ChangelogPage() {
  await requirePageUser("/changelog");
  let notifications: NotificationItem[] = [];
  let error: string | null = null;
  try {
    notifications = await getNotificationHistory(100);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Unable to load backup history";
  }

  return (
    <div className="page changelog-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Backup history</p>
          <h1>Backup history</h1>
          <p>Sync jobs, new comments, description changes, and newly synced videos.</p>
        </div>
        <Link className="button button--secondary button--small" href="/patch-notes">View GitHub patch notes</Link>
      </div>
      {error ? <EmptyState title="Backup history unavailable" message={error} /> : notifications.length > 0 ? (
        <NotificationList items={notifications} />
      ) : (
        <EmptyState title="No changelog entries" message="Sync a video or channel to start the history." />
      )}
    </div>
  );
}
