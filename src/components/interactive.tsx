"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";

import { saveVideoAction, syncChannelAction } from "./actions";
import { initialActionState } from "./action-types";
import { CheckIcon, SaveIcon, ShareIcon } from "./icons";

export function SaveButton({ videoId, returnTo, label = "Save" }: {
  videoId: string;
  returnTo: string;
  label?: string;
}) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(saveVideoAction, initialActionState);

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [router, state.status]);

  return (
    <div className="action-control">
      <form action={formAction}>
        <input type="hidden" name="videoId" value={videoId} />
        <input type="hidden" name="returnTo" value={returnTo} />
        <button className="button button--secondary button--small" type="submit" disabled={isPending || state.status === "success"}>
          {state.status === "success" ? <CheckIcon /> : <SaveIcon />}
          {isPending ? "Saving…" : state.status === "success" ? "Saved" : label}
        </button>
      </form>
      {state.message ? <span className={`action-message action-message--${state.status}`} role="status">{state.message}</span> : null}
    </div>
  );
}

export function SyncChannelButton({ channelId, returnTo }: {
  channelId: string;
  returnTo: string;
}) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(syncChannelAction, initialActionState);

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [router, state.status]);

  return (
    <div className="action-control">
      <form action={formAction}>
        <input type="hidden" name="channelId" value={channelId} />
        <input type="hidden" name="returnTo" value={returnTo} />
        <button className="button button--secondary button--small" type="submit" disabled={isPending || state.status === "success"}>
          {state.status === "success" ? <CheckIcon /> : null}
          {isPending ? "Syncing all…" : state.status === "success" ? "Synced" : "Sync all"}
        </button>
      </form>
      {state.message ? <span className={`action-message action-message--${state.status}`} role="status">{state.message}</span> : null}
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
