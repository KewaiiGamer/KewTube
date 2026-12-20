"use client";

import { useState, type CSSProperties, type FormEvent } from "react";

import type { FilePotSettingsInput, FilePotSettingsStatus } from "@/lib/types";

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

const labelStyle: CSSProperties = { display: "grid", gap: 6, fontSize: 14 };

type Notice = { kind: "success" | "error"; text: string } | null;
type Busy = "save" | "test" | null;

type SettingsResponse = Partial<FilePotSettingsStatus> & {
  error?: string;
  ok?: boolean;
  settings?: FilePotSettingsStatus;
};

export interface AdminSettingsProps {
  initialSettings: FilePotSettingsStatus;
}

export function AdminSettings({ initialSettings }: AdminSettingsProps) {
  const [endpoint, setEndpoint] = useState(initialSettings.endpoint);
  const [bucket, setBucket] = useState(initialSettings.bucket);
  const [region, setRegion] = useState(initialSettings.region);
  const [accessKey, setAccessKey] = useState(initialSettings.accessKey);
  const [secretKey, setSecretKey] = useState("");
  const [pathStyle, setPathStyle] = useState(initialSettings.pathStyle);
  const [statusInfo, setStatusInfo] = useState(initialSettings);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState<Busy>(null);

  function settingsInput(): FilePotSettingsInput {
    const input: FilePotSettingsInput = { endpoint, bucket, region, accessKey, pathStyle };
    // The API never returns the secret. An empty input means keep the saved one.
    if (secretKey) input.secretKey = secretKey;
    return input;
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy("save");
    setNotice(null);
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settingsInput()),
      });
      const data = (await response.json().catch(() => ({}))) as SettingsResponse;
      if (!response.ok) throw new Error(data.error || "Unable to save settings");
      if (data.configured !== undefined) setStatusInfo(data as FilePotSettingsStatus);
      setSecretKey("");
      setNotice({ kind: "success", text: "FilePot settings saved." });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "Unable to save settings" });
    } finally {
      setBusy(null);
    }
  }

  async function testConnection(): Promise<void> {
    setBusy("test");
    setNotice(null);
    try {
      const response = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settingsInput()),
      });
      const data = (await response.json().catch(() => ({}))) as SettingsResponse;
      if (!response.ok) throw new Error(data.error || "Unable to test connection");
      if (data.settings) setStatusInfo(data.settings);
      setNotice({
        kind: data.ok ? "success" : "error",
        text: data.ok ? "FilePot connection successful." : data.error || "FilePot connection failed.",
      });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "Unable to test connection" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section style={{ marginBottom: 32 }}>
      <h2 style={{ marginTop: 0 }}>FilePot S3 settings</h2>
      <p style={{ color: "var(--muted)" }}>
        Status: <strong>{statusInfo.configured ? "Configured" : "Not configured"}</strong>
        {statusInfo.bucket ? ` · Bucket: ${statusInfo.bucket}` : ""}
      </p>
      <form onSubmit={save} style={{ display: "grid", gap: 16, maxWidth: 640 }}>
        <label style={labelStyle}>
          Endpoint
          <input value={endpoint} onChange={(event) => setEndpoint(event.target.value)} placeholder="https://s3.example.com" style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Bucket
          <input value={bucket} onChange={(event) => setBucket(event.target.value)} style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Region
          <input value={region} onChange={(event) => setRegion(event.target.value)} placeholder="us-east-1" style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Access key
          <input value={accessKey} onChange={(event) => setAccessKey(event.target.value)} autoComplete="off" style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Secret key
          <input
            type="password"
            value={secretKey}
            onChange={(event) => setSecretKey(event.target.value)}
            placeholder={statusInfo.hasSecretKey ? "Saved secret (leave blank to keep)" : "Secret key"}
            autoComplete="new-password"
            style={inputStyle}
          />
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
          <input type="checkbox" checked={pathStyle} onChange={(event) => setPathStyle(event.target.checked)} />
          Use path-style URLs
        </label>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="submit"
            disabled={busy !== null}
            style={{ padding: "9px 16px", border: 0, borderRadius: 6, background: "var(--primary)", color: "var(--primary-foreground)", font: "inherit", cursor: "pointer" }}
          >
            {busy === "save" ? "Saving…" : "Save settings"}
          </button>
          <button
            type="button"
            onClick={testConnection}
            disabled={busy !== null}
            style={{ padding: "9px 16px", border: "1px solid var(--border)", borderRadius: 6, background: "var(--card)", color: "var(--foreground)", font: "inherit", cursor: "pointer" }}
          >
            {busy === "test" ? "Testing…" : "Test connection"}
          </button>
        </div>
      </form>
      {notice ? (
        <p role="status" style={{ color: notice.kind === "error" ? "var(--destructive)" : "var(--success)" }}>
          {notice.text}
        </p>
      ) : null}
      <p style={{ color: "var(--muted)", fontSize: 13 }}>
        The secret key is stored server-side and is never returned to the browser.
      </p>
    </section>
  );
}
