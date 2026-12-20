"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { CheckIcon, SaveIcon, ShareIcon } from "./icons";
import type { SyncStatus } from "@/lib/types";

export function SaveButton({ videoId, returnTo, label = "Save" }: {
  videoId: string;
  returnTo: string;
  label?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  async function save(): Promise<void> {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/videos/${encodeURIComponent(videoId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ downloadMedia: true }),
      });
      const data = await response.json().catch(() => ({})) as { status?: string; error?: string; errors?: unknown[] };
      if (!response.ok) throw new Error(data.error || "The video could not be saved.");
      const warning = data.status === "partial" || Boolean(data.errors?.length);
      setMessage({ kind: warning ? "error" : "success", text: warning ? "Saved with some warnings" : "Saved to your library" });
      router.refresh();
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error ? error.message : "The video could not be saved." });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="action-control">
      <button className="button button--secondary button--small" type="button" onClick={save} disabled={pending || message?.kind === "success"}>
        {message?.kind === "success" ? <CheckIcon /> : <SaveIcon />}
        {pending ? "Saving…" : message?.kind === "success" ? "Saved" : label}
      </button>
      {message ? <span className={`action-message action-message--${message.kind}`} role="status">{message.text}</span> : null}
    </div>
  );
}

export function SyncChannelButton({ channelId, syncStatus }: {
  channelId: string;
  returnTo: string;
  syncStatus: SyncStatus;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(syncStatus === "syncing");
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    setPending(syncStatus === "syncing");
  }, [syncStatus]);

  async function sync(): Promise<void> {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/channels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId, downloadMedia: false }),
      });
      const data = await response.json().catch(() => ({})) as {
        status?: string;
        error?: string;
        errors?: unknown[];
      };
      if (!response.ok) throw new Error(data.error || "The channel sync failed.");
      const warning = data.status === "partial" || Boolean(data.errors?.length);
      setMessage({
        kind: warning ? "error" : "success",
        text: warning ? "Channel synced with some warnings" : "All channel videos synced",
      });
      router.refresh();
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error ? error.message : "The channel sync failed." });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="action-control">
      <button className="button button--secondary button--small" type="button" onClick={sync} disabled={pending} aria-busy={pending} title={pending ? "Channel sync already in progress" : undefined}>
        {pending ? "Syncing…" : message?.kind === "success" ? <CheckIcon /> : null}
        {pending ? "Syncing…" : message?.kind === "success" ? "Synced" : "Sync all"}
      </button>
      {message ? <span className={`action-message action-message--${message.kind}`} role="status">{message.text}</span> : null}
    </div>
  );
}

export function SyncVideoButton({ videoId }: { videoId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  async function sync(): Promise<void> {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/videos/${encodeURIComponent(videoId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ downloadMedia: false }),
      });
      const data = await response.json().catch(() => ({})) as {
        status?: string;
        error?: string;
        errors?: unknown[];
      };
      if (!response.ok) throw new Error(data.error || "The video sync failed.");
      const warning = data.status === "partial" || Boolean(data.errors?.length);
      setMessage({
        kind: warning ? "error" : "success",
        text: warning ? "Video synced with some warnings" : "Video synced",
      });
      router.refresh();
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error ? error.message : "The video sync failed." });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="action-control">
      <button className="button button--secondary button--small" type="button" onClick={sync} disabled={pending} aria-busy={pending}>
        {pending ? "Syncing…" : message?.kind === "success" ? <CheckIcon /> : null}
        {pending ? "Syncing…" : message?.kind === "success" ? "Synced" : "Request syncing"}
      </button>
      {message ? <span className={`action-message action-message--${message.kind}`} role="status">{message.text}</span> : null}
    </div>
  );
}

export function ShareButton() {
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button className="button button--secondary button--small" type="button" onClick={copyLink}>
      {copied ? <CheckIcon /> : <ShareIcon />}
      {copied ? "Copied" : "Share"}
    </button>
  );
}
