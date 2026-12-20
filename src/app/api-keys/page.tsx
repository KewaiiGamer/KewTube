import { redirect } from "next/navigation";

import { ApiKeyManager, type ApiKeyListItem } from "@/components/api-key-manager";
import { listApiKeys } from "@/lib/api-keys";
import { AuthError, requireSessionUser } from "@/lib/auth";
import type { User } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ApiKeysPage() {
  let user: User;
  try {
    user = await requireSessionUser();
  } catch (error) {
    if (error instanceof AuthError && error.status === 401) {
      redirect("/login?next=%2Fapi-keys");
    }
    throw error;
  }

  const keys = await listApiKeys(user.id);
  const initialKeys: ApiKeyListItem[] = keys.map((key) => ({
    id: key.id,
    name: key.name,
    keyPrefix: key.keyPrefix,
    createdAt: new Date(key.createdAt).toISOString(),
    lastUsedAt: key.lastUsedAt ? new Date(key.lastUsedAt).toISOString() : null,
  }));

  return (
    <main className="page api-keys-page">
      <div className="page-heading page-heading--compact">
        <div>
          <p className="eyebrow">Developer access</p>
          <h1>API keys</h1>
          <p>Use a key to sync backups, download media, and retrieve progress or errors from your own application.</p>
        </div>
      </div>
      <ApiKeyManager initialKeys={initialKeys} />
    </main>
  );
}
