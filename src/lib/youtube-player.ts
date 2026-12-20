import "server-only";

export interface YouTubePlayerOptions {
  apiKey?: string;
  fetch?: typeof fetch;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

/** Resolve a playable URL with the Google OAuth token obtained at KewTube login. */
export async function getYouTubeStreamUrl(
  videoId: string,
  accessToken: string,
  options: YouTubePlayerOptions = {},
): Promise<string | null> {
  const apiKey = options.apiKey ?? process.env.YOUTUBE_API_KEY;
  if (!apiKey) return null;
  const fetcher = options.fetch ?? globalThis.fetch;
  const response = await fetcher(`https://www.youtube.com/youtubei/v1/player?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      context: { client: { clientName: "WEB", clientVersion: "2.20240726.00.00" } },
      videoId,
    }),
    cache: "no-store",
  });
  if (!response.ok) return null;
  const payload = asRecord(await response.json().catch(() => null));
  const streaming = asRecord(payload.streamingData);
  const formats = [
    ...(Array.isArray(streaming.formats) ? streaming.formats : []),
    ...(Array.isArray(streaming.adaptiveFormats) ? streaming.adaptiveFormats : []),
  ].map(asRecord);
  const format = formats.find((item) => typeof item.url === "string" && String(item.mimeType ?? "").includes("video/mp4"))
    ?? formats.find((item) => typeof item.url === "string");
  return typeof format?.url === "string" ? format.url : null;
}
