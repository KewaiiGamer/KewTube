import { describe, expect, it } from "vitest";

import { parseYtDlpProgress } from "../src/lib/yt-dlp-progress";

describe("parseYtDlpProgress", () => {
  it("parses yt-dlp download percentages and retains the progress detail", () => {
    expect(parseYtDlpProgress("[download]  45.6% of 10.00MiB at 1.00MiB/s ETA 00:05")).toEqual({
      percent: 45.6,
      detail: "[download]  45.6% of 10.00MiB at 1.00MiB/s ETA 00:05",
    });
  });

  it("handles completed downloads and ignores unrelated output", () => {
    expect(parseYtDlpProgress("[download] 100% of 10.00MiB")?.percent).toBe(100);
    expect(parseYtDlpProgress("[info] Downloading video")).toBeNull();
  });

  it("clamps unexpected percentages to the valid range", () => {
    expect(parseYtDlpProgress("[download] 140%")?.percent).toBe(100);
  });
});
