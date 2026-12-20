export interface YtDlpProgress {
  percent: number;
  detail: string;
}

/** Parse yt-dlp's human-readable download progress line. */
export function parseYtDlpProgress(line: string): YtDlpProgress | null {
  const match = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
  if (!match) return null;
  const percent = Math.max(0, Math.min(100, Number(match[1])));
  return { percent, detail: line.trim() };
}
