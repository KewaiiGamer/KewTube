"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { importUrlAction } from "./actions";
import { initialActionState } from "./action-types";
import { CloseIcon, PlusIcon } from "./icons";

export function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [state, formAction, isPending] = useActionState(importUrlAction, initialActionState);
  const inputRef = useRef<HTMLInputElement>(null);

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
        <form action={formAction} className="import-form">
          <label htmlFor="youtube-url">YouTube video or channel URL</label>
          <input
            ref={inputRef}
            id="youtube-url"
            name="url"
            type="text"
            inputMode="url"
            placeholder="https://www.youtube.com/watch?v=…"
            required
            disabled={isPending}
          />
          <p className="form-hint">Video, shortened, Shorts, channel, handle, username, and custom URLs are supported.</p>
          {state.status === "error" ? <p className="form-error" role="alert">{state.message}</p> : null}
          <div className="import-dialog__actions">
            <button className="button button--secondary" type="button" onClick={onClose} disabled={isPending}>Cancel</button>
            <button className="button button--primary" type="submit" disabled={isPending}>
              <PlusIcon />{isPending ? "Importing…" : "Import backup"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
