import "server-only";

import { nonPrPatchNotes } from "./non-pr-patch-notes";
import type { PatchNote } from "./types";

// Project repository recorded in AGENTS.md; forks can override it with GITHUB_REPOSITORY.
const REPOSITORY = process.env.GITHUB_REPOSITORY?.trim() || "KewaiiGamer/KewTube";

interface GitHubPullRequest {
  number: number;
  html_url: string;
  title: string;
  body: string | null;
  merged_at: string | null;
  closed_at: string | null;
}

function readableTitle(message: string): string {
  const firstLine = message.split("\n")[0].trim();
  const conventional = /^(?:feat|fix|chore|docs|refactor|test|build|ci)(?:\([^)]+\))?!?:\s*(.+)$/.exec(firstLine);
  const text = conventional?.[1] ?? firstLine;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function readableBody(body: string | null): string {
  if (!body) return "";
  const summary = /## Summary\s*\n([\s\S]*?)(?=\n## |\s*$)/.exec(body);
  const text = (summary?.[1] ?? body)
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[-*+]\s+/gm, "• ")
    .replace(/[`*_~]/g, "")
    .trim();
  return text.length > 600 ? `${text.slice(0, 597)}…` : text;
}

function screenshotFor(message: string): PatchNote["screenshot"] {
  if (!/^(feat|fix)(\(.+\))?!?:/.test(message)) return undefined;
  if (/api[- ]keys?/i.test(message)) return "api-keys";
  if (/download|media/i.test(message)) return "downloads";
  if (/notification|activity|changelog/i.test(message)) return "notifications";
  return undefined;
}

/** Read customer-readable patch notes from merged pull requests on the project's GitHub repository. */
export async function getPatchNotes(limit = 50): Promise<PatchNote[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
  const token = process.env.GITHUB_TOKEN?.trim();
  const response = await fetch(
    `https://api.github.com/repos/${REPOSITORY}/pulls?state=closed&per_page=${safeLimit}`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) throw new Error(`GitHub patch notes request failed (${response.status})`);

  const pulls = await response.json() as GitHubPullRequest[];
  const prNotes = pulls.flatMap((pull) => {
    if (!pull.merged_at || !/^(feat|fix)(\(.+\))?!?:/.test(pull.title)) return [];
    const type: PatchNote["type"] = pull.title.startsWith("feat") ? "feature" : "fix";
    return [{
      id: `pr-${pull.number}`,
      type,
      title: readableTitle(pull.title),
      url: pull.html_url,
      createdAt: pull.merged_at ?? pull.closed_at ?? new Date().toISOString(),
      body: readableBody(pull.body),
      screenshot: screenshotFor(`${pull.title}\n${pull.body ?? ""}`),
    }];
  });

  // PR #2 already covers this change under a different commit SHA.
  const nonPrNotes = nonPrPatchNotes.filter((note) => !note.id.startsWith("commit-01512b9"));
  const byTitle = new Map<string, PatchNote>();
  for (const note of [...nonPrNotes, ...prNotes]) {
    const key = note.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const existing = byTitle.get(key);
    byTitle.set(key, existing ? {
      ...existing,
      ...note,
      body: note.body || existing.body,
      screenshot: note.screenshot ?? existing.screenshot,
    } : note);
  }
  return Array.from(byTitle.values())
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .slice(0, safeLimit);
}
