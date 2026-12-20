"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { CloseIcon, PlusIcon } from "./icons";

export function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const url = String(new FormData(event.currentTarget).get("url") ?? "");
      const response = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await response.json().catch(() => ({})) as { destination?: string; error?: string };
      if (!response.ok || !data.destination) throw new Error(data.error || "Unable to import backup");
      window.location.assign(data.destination);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to import backup");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <div className="import-dialog__header">
          <div>
            <p className="eyebrow">Add to your backup</p>
            <h2 id="import-title">Import from YouTube</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close import dialog"><CloseIcon /></button>
        </div>
        <form onSubmit={submit} className="import-form">
          <label htmlFor="youtube-url">YouTube video or channel URL</label>
          <input
            ref={inputRef}
            id="youtube-url"
            name="url"
            type="text"
            inputMode="url"
            placeholder="https://www.youtube.com/watch?v=…"
            required
            disabled={pending}
          />
          <p className="form-hint">Video, shortened, Shorts, channel, handle, username, and custom URLs are supported.</p>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <div className="import-dialog__actions">
            <button className="button button--secondary" type="button" onClick={onClose} disabled={pending}>Cancel</button>
            <button className="button button--primary" type="submit" disabled={pending}>
              <PlusIcon />{pending ? "Importing…" : "Import backup"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
