import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { NotificationList } from "@/components/notification-list";
import { PatchNoteList } from "@/components/patch-note-list";
import { getNotificationHistory } from "@/lib/notification-history";
import { getPatchNotes } from "@/lib/github";
import { requirePageUser } from "@/lib/page-auth";
import type { NotificationItem } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Patch notes" };

export default async function PatchNotesPage() {
  await requirePageUser("/patch-notes");
  let notes: Awaited<ReturnType<typeof getPatchNotes>> = [];
  let olderNotes: NotificationItem[] = [];
  let error: string | null = null;
  let olderError: string | null = null;
  try {
    notes = await getPatchNotes(50);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Unable to load patch notes";
  }
  try {
    olderNotes = await getNotificationHistory(100);
  } catch (caught) {
    olderError = caught instanceof Error ? caught.message : "Unable to load older changelog";
  }

  return (
    <div className="page patch-notes-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Project history</p>
          <h1>Patch notes</h1>
          <p>New features and fixes from the KewTube project on GitHub, grouped by date.</p>
        </div>
      </div>
      {error ? <EmptyState title="Patch notes unavailable" message={error} /> : notes.length > 0 ? (
        <PatchNoteList items={notes} />
      ) : (
        <EmptyState title="No patch notes" message="No project updates are available on GitHub." />
      )}
      <section className="older-changelog" aria-labelledby="older-changelog-heading">
        <div className="section-heading">
          <h2 id="older-changelog-heading">Older changelog</h2>
          <Link className="text-link" href="/changelog">View full history</Link>
        </div>
        {olderError ? <EmptyState title="Older changelog unavailable" message={olderError} /> : olderNotes.length > 0 ? (
          <NotificationList items={olderNotes} />
        ) : (
          <EmptyState title="No older changelog entries" message="Sync a video or channel to start the history." />
        )}
      </section>
    </div>
  );
}
