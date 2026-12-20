"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { AuthError, requireUser } from "@/lib/auth";
import {
  importChannelBackup,
  importVideoBackup,
  refreshChannelBackup,
} from "@/lib/backups";
import { parseYouTubeUrl } from "@/lib/url";
import type { ActionState } from "./action-types";

const SESSION_EXPIRED: ActionState = {
  status: "error",
  message: "Your session has expired. Sign in again to continue.",
};

/**
 * Server actions can be posted from any page, and the proxy only checks that a
 * session cookie exists, so every action validates the session itself.
 */
async function hasValidSession(): Promise<boolean> {
  try {
    await requireUser();
    return true;
  } catch (error) {
    if (error instanceof AuthError) return false;
    throw error;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function stringField(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function revalidate(returnTo?: string): void {
  revalidatePath("/");
  revalidatePath("/library");
  if (returnTo?.startsWith("/")) revalidatePath(returnTo.split("?")[0]);
}

/** Import a pasted video or channel URL from the masthead dialog. */
export async function importUrlAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await hasValidSession())) return SESSION_EXPIRED;
  const input = stringField(formData, "url");
  if (!input) return { status: "error", message: "Paste a YouTube URL to import." };

  const parsed = parseYouTubeUrl(input);
  if (!parsed) {
    return {
      status: "error",
      message: "Enter a valid YouTube video, channel, handle, or username URL.",
    };
  }

  let destination: string;
  try {
    if (parsed.kind === "video") {
      const result = await importVideoBackup(input, { downloadMedia: true });
      if (result.status === "failed") {
        return { status: "error", message: result.error ?? "The video could not be imported." };
      }
      destination = `/watch/${result.videoId ?? parsed.id}`;
    } else {
      const result = await importChannelBackup(input, { downloadMedia: false });
      const channelId = result.channelId ?? (parsed.id.startsWith("UC") ? parsed.id : null);
      if (!channelId) {
        return { status: "error", message: result.error ?? "The channel could not be imported." };
      }
      destination = `/channel/${channelId}`;
    }
  } catch (error) {
    return { status: "error", message: errorMessage(error) };
  }

  revalidate();
  redirect(destination);
}

/** Save a live search result without requiring a separate API route. */
export async function saveVideoAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await hasValidSession())) return SESSION_EXPIRED;
  const videoId = stringField(formData, "videoId");
  const returnTo = stringField(formData, "returnTo");
  if (!videoId) return { status: "error", message: "A video ID is required." };

  try {
    const result = await importVideoBackup(
      { kind: "video", id: videoId },
      { downloadMedia: true },
    );
    if (result.status === "failed") {
      return { status: "error", message: result.error ?? "The video could not be saved." };
    }
    revalidate(returnTo);
    return {
      status: "success",
      message: result.errors.length > 0 ? "Saved with some warnings" : "Saved to your library",
    };
  } catch (error) {
    return { status: "error", message: errorMessage(error) };
  }
}

/** Synchronize every uploaded video for a channel through the uploads playlist. */
export async function syncChannelAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  if (!(await hasValidSession())) return SESSION_EXPIRED;
  const channelId = stringField(formData, "channelId");
  const returnTo = stringField(formData, "returnTo");
  if (!channelId) return { status: "error", message: "A channel ID is required." };

  try {
    const result = await refreshChannelBackup(channelId, { downloadMedia: false });
    revalidate(returnTo);
    if (result.status === "failed") {
      return { status: "error", message: result.error ?? "The channel sync failed." };
    }
    return {
      status: "success",
      message:
        result.status === "partial" || result.errors.length > 0
          ? "Channel synced with some warnings"
          : "All channel videos synced",
    };
  } catch (error) {
    return { status: "error", message: errorMessage(error) };
  }
}
