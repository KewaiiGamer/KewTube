"use client";

import { useState, type FormEvent } from "react";

export interface ApiKeyListItem {
  id: number;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface ApiKeyResponse {
  id: number;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  token?: string;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function ApiKeyManager({ initialKeys }: { initialKeys: ApiKeyListItem[] }) {
  const [keys, setKeys] = useState(initialKeys);
  const [name, setName] = useState("");
  const [createdKey, setCreatedKey] = useState<(ApiKeyListItem & { token: string }) | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  async function createKey(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setNotice(null);
    try {
      const response = await fetch("/api/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        apiKey?: ApiKeyResponse;
        error?: string;
      };
      if (!response.ok || !data.apiKey?.token) {
        throw new Error(data.error || "Unable to create API key");
      }
      const item: ApiKeyListItem = {
        id: data.apiKey.id,
        name: data.apiKey.name,
        keyPrefix: data.apiKey.keyPrefix,
        createdAt: data.apiKey.createdAt,
        lastUsedAt: data.apiKey.lastUsedAt,
      };
      setKeys((current) => [item, ...current]);
      setCreatedKey({ ...item, token: data.apiKey.token });
      setName("");
      setNotice({ kind: "success", text: "API key created. Copy it now; it will not be shown again." });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "Unable to create API key" });
    } finally {
      setSubmitting(false);
    }
  }

  async function revokeKey(key: ApiKeyListItem): Promise<void> {
    if (!window.confirm(`Revoke ${key.name}? Apps using it will stop working.`)) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/api-keys/${key.id}`, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to revoke API key");
      setKeys((current) => current.filter((item) => item.id !== key.id));
      if (createdKey?.id === key.id) setCreatedKey(null);
      setNotice({ kind: "success", text: `Revoked ${key.name}.` });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "Unable to revoke API key" });
    } finally {
      setSubmitting(false);
    }
  }

  async function copyToken(): Promise<void> {
    if (!createdKey) return;
    try {
      await navigator.clipboard.writeText(createdKey.token);
      setNotice({ kind: "success", text: "API key copied." });
    } catch {
      setNotice({ kind: "error", text: "Unable to copy the API key. Select and copy it manually." });
    }
  }

  return (
    <section aria-labelledby="api-key-manager-heading">
      <h2 id="api-key-manager-heading">Create an API key</h2>
      <p className="form-hint">
        Send the key to any member API route as <code>Authorization: Bearer &lt;key&gt;</code>.
      </p>
      <form className="api-key-form" onSubmit={createKey}>
        <label>
          Key name
          <input
            type="text"
            required
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="For example, automation"
          />
        </label>
        <button className="button button--primary" type="submit" disabled={submitting}>
          {submitting ? "Working…" : "Create API key"}
        </button>
      </form>

      {notice ? (
        <p
          role="status"
          className={notice.kind === "error" ? "api-key-notice api-key-notice--error" : "api-key-notice"}
        >
          {notice.text}
        </p>
      ) : null}

      {createdKey ? (
        <div className="api-key-created">
          <strong>Your new API key</strong>
          <div className="api-key-created__token">
            <code>{createdKey.token}</code>
            <button className="button button--secondary button--small" type="button" onClick={copyToken}>
              Copy
            </button>
          </div>
          <p className="form-hint">This is the only time the full key is shown.</p>
        </div>
      ) : null}

      <div className="section-heading">
        <h2>Your API keys</h2>
        <span>{keys.length} active</span>
      </div>
      {keys.length === 0 ? (
        <p className="api-key-empty">No API keys yet. Create one to use KewTube from another application.</p>
      ) : (
        <div className="api-key-list">
          {keys.map((key) => (
            <article className="api-key-item" key={key.id}>
              <div className="api-key-item__header">
                <div>
                  <h3>{key.name}</h3>
                  <code className="api-key-item__prefix">{key.keyPrefix}…</code>
                </div>
                <button
                  className="button button--secondary button--small"
                  type="button"
                  disabled={submitting}
                  onClick={() => revokeKey(key)}
                >
                  Revoke
                </button>
              </div>
              <dl className="api-key-item__meta">
                <div><dt>Created</dt><dd>{formatDate(key.createdAt)}</dd></div>
                <div><dt>Last used</dt><dd>{key.lastUsedAt ? formatDate(key.lastUsedAt) : "Never"}</dd></div>
              </dl>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
