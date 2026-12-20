"use client";

import { EmptyState } from "@/components/empty-state";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="page">
      <EmptyState
        title="Something went wrong"
        message={error.message || "KewTube could not load this page. Try again or return to your library."}
        action={<button className="button button--primary" type="button" onClick={reset}>Try again</button>}
      />
    </div>
  );
}
