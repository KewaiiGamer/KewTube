import Link from "next/link";

import { EmptyState } from "@/components/empty-state";

export default function NotFound() {
  return (
    <div className="page">
      <EmptyState
        title="Page not found"
        message="The page you requested does not exist. Return home to browse your saved backups."
        action={<Link className="button button--primary" href="/">Back home</Link>}
      />
    </div>
  );
}
