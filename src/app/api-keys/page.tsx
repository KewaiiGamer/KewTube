import { ApiKeyManager, type ApiKeyListItem } from "@/components/api-key-manager";
import { listApiKeys } from "@/lib/api-keys";
import { requirePageUser } from "@/lib/page-auth";

export const dynamic = "force-dynamic";

export default async function ApiKeysPage() {
  const user = await requirePageUser("/api-keys");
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
          <p>Use a key to sync backups, download media, and retrieve media progress, finished backup-job status, and errors from your own application.</p>
        </div>
      </div>
      <ApiKeyManager initialKeys={initialKeys} />
    </main>
  );
}
