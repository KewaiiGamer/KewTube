"use client";

import { useState, type CSSProperties, type FormEvent } from "react";

import type { OAuthProvider, OAuthSettingsStatus } from "@/lib/types";

const PROVIDERS: { id: OAuthProvider; label: string }[] = [
  { id: "google", label: "Google" },
  { id: "discord", label: "Discord" },
  { id: "github", label: "GitHub" },
];

const inputStyle: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "9px 11px",
  border: "1px solid var(--border)",
  borderRadius: 6,
  color: "var(--foreground)",
  background: "var(--background)",
  font: "inherit",
};

function ProviderCard({ provider, label, initial }: {
  provider: OAuthProvider;
  label: string;
  initial: OAuthSettingsStatus;
}) {
  const [clientId, setClientId] = useState(initial.clientId);
  const [clientSecret, setClientSecret] = useState("");
  const [redirectUri, setRedirectUri] = useState(initial.redirectUri);
  const [status, setStatus] = useState(initial);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch("/api/admin/oauth", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, clientId, clientSecret, redirectUri }),
      });
      const data = await response.json().catch(() => ({})) as OAuthSettingsStatus & { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to save OAuth settings");
      setStatus(data);
      setRedirectUri(data.redirectUri);
      setClientSecret("");
      setNotice("Saved. Admin settings now take priority over .env.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to save OAuth settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="oauth-provider-card">
      <h3>{label}</h3>
      <p className="oauth-provider-card__status">Status: {status.configured ? "Configured" : "Not configured"}</p>
      <form onSubmit={save} style={{ display: "grid", gap: 12 }}>
        <label style={{ display: "grid", gap: 6, fontSize: 14 }}>Client ID
          <input value={clientId} onChange={(event) => setClientId(event.target.value)} style={inputStyle} autoComplete="off" />
        </label>
        <label style={{ display: "grid", gap: 6, fontSize: 14 }}>Client secret
          <input type="password" value={clientSecret} onChange={(event) => setClientSecret(event.target.value)} style={inputStyle} placeholder={status.hasClientSecret ? "Saved secret (leave blank to keep)" : "Client secret"} autoComplete="new-password" />
        </label>
        <label style={{ display: "grid", gap: 6, fontSize: 14 }}>Redirect URI
          <input value={redirectUri} onChange={(event) => setRedirectUri(event.target.value)} style={inputStyle} placeholder={`Automatic: ${status.defaultRedirectUri}`} />
          <span style={{ color: "var(--muted)", fontSize: 13 }}>
            Leave empty to follow APP_URL. Register this callback URL with {label}: <code>{redirectUri.trim() || status.defaultRedirectUri}</code>
          </span>
        </label>
        <button type="submit" disabled={saving} style={{ padding: "9px 16px", border: 0, borderRadius: 6, background: "var(--primary)", color: "var(--primary-foreground)", font: "inherit", cursor: "pointer" }}>
          {saving ? "Saving…" : `Save ${label}`}
        </button>
      </form>
      {notice ? <p role="status" style={{ color: "var(--muted)" }}>{notice}</p> : null}
    </section>
  );
}

export function OAuthSettings({ initialSettings }: {
  initialSettings: Record<OAuthProvider, OAuthSettingsStatus>;
}) {
  return (
    <section style={{ marginBottom: 32 }}>
      <h2>OAuth providers</h2>
      <p style={{ color: "var(--muted)" }}>A saved provider ignores its environment variables. With an empty redirect URI, the callback URL follows APP_URL; set APP_URL to the public HTTPS URL in production.</p>
      <div className="oauth-provider-grid">
        {PROVIDERS.map((provider) => <ProviderCard key={provider.id} provider={provider.id} label={provider.label} initial={initialSettings[provider.id]} />)}
      </div>
    </section>
  );
}
