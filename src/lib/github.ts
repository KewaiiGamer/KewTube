import "server-only";

import type { PatchNote } from "./types";

// Project repository recorded in AGENTS.md; forks can override it with GITHUB_REPOSITORY.
const REPOSITORY = process.env.GITHUB_REPOSITORY?.trim() || "KewaiiGamer/KewTube";

interface GitHubCommit {
  sha: string;
  html_url: string;
  parents: unknown[];
  commit: {
    message: string;
    author: { date: string | null };
  };
}

function readableTitle(message: string): string {
  const firstLine = message.split("\n")[0].trim();
  const conventional = /^(?:feat|fix|chore|docs|refactor|test|build|ci)(?:\([^)]+\))?!?:\s*(.+)$/.exec(firstLine);
  const text = conventional?.[1] ?? firstLine;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function screenshotFor(message: string): PatchNote["screenshot"] {
  if (!/^(feat|fix)(\(.+\))?!?:/.test(message)) return undefined;
  if (/api[- ]keys?/i.test(message)) return "api-keys";
  if (/download|media/i.test(message)) return "downloads";
  if (/notification|activity|changelog/i.test(message)) return "notifications";
  return undefined;
}

/** Read patch notes from the project's public GitHub commit history. */
export async function getPatchNotes(limit = 50): Promise<PatchNote[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
  const token = process.env.GITHUB_TOKEN?.trim();
  const response = await fetch(
    `https://api.github.com/repos/${REPOSITORY}/commits?per_page=${safeLimit}`,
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

  const commits = await response.json() as GitHubCommit[];
  return commits.flatMap((commit) => {
    const rawTitle = commit.commit.message.split("\n")[0];
    if ((commit.parents?.length ?? 0) > 1 || !/^(feat|fix)(\(.+\))?!?:/.test(rawTitle)) return [];
    const type = rawTitle.startsWith("feat") ? "feature" : "fix";
    return [{
      id: commit.sha,
      type,
      title: readableTitle(rawTitle),
      url: commit.html_url,
      createdAt: commit.commit.author.date ?? new Date().toISOString(),
      screenshot: screenshotFor(rawTitle),
    }];
  });
}
