import { ChangelogScreenshots } from "@/components/changelog-screenshots";
import { EmptyState } from "@/components/empty-state";
import { NotificationList } from "@/components/notification-list";
import { getNotificationHistory } from "@/lib/notification-history";
import { requirePageUser } from "@/lib/page-auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Changelog" };

export default async function ChangelogPage() {
  await requirePageUser("/changelog");
  const notifications = await getNotificationHistory(100);

  return (
    <div className="page changelog-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Backup history</p>
          <h1>Changelog</h1>
          <p>Sync jobs, new comments, description changes, and newly synced videos.</p>
        </div>
      </div>
      {notifications.length > 0 ? (
        <NotificationList items={notifications} />
      ) : (
        <EmptyState title="No changelog entries" message="Sync a video or channel to start the history." />
      )}
      <ChangelogScreenshots />
    </div>
  );
}
