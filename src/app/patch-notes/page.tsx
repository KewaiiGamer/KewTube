import { EmptyState } from "@/components/empty-state";
import { PatchNoteList } from "@/components/patch-note-list";
import { getPatchNotes } from "@/lib/github";
import { requirePageUser } from "@/lib/page-auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Patch notes" };

export default async function PatchNotesPage() {
  await requirePageUser("/patch-notes");
  let notes: Awaited<ReturnType<typeof getPatchNotes>> = [];
  let error: string | null = null;
  try {
    notes = await getPatchNotes(50);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Unable to load patch notes";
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
    </div>
  );
}
