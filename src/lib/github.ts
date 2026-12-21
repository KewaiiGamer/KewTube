import "server-only";

import type { PatchNote } from "./types";

const REPOSITORY = "KewaiiGamer/KewTube";

interface GitHubCommit {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: { date: string | null };
  };
}

function screenshotFor(message: string): PatchNote["screenshot"] {
  const normalized = message.toLowerCase();
  if (normalized.includes("api key") || normalized.includes("api-key")) return "api-keys";
  if (normalized.includes("download") || normalized.includes("media")) return "downloads";
  if (normalized.includes("notification") || normalized.includes("changelog")) return "notifications";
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
      cache: "no-store",
    },
  );
  if (!response.ok) throw new Error(`GitHub patch notes request failed (${response.status})`);

  const commits = await response.json() as GitHubCommit[];
  return commits.map((commit) => {
    const title = commit.commit.message.split("\n")[0];
    return {
      id: commit.sha,
      type: title.startsWith("feat:") ? "feature" : title.startsWith("fix:") ? "fix" : "other",
      title,
      url: commit.html_url,
      createdAt: commit.commit.author.date ?? new Date().toISOString(),
      screenshot: screenshotFor(title),
    };
  });
}
