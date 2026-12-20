export type YouTubeVideoId = string;

export type YouTubeUrlResult =
  | { kind: "video"; id: YouTubeVideoId }
  | {
      kind: "channel";
      /** The channel ID, or the source identifier until the channel is resolved. */
      id: string;
      handle?: string;
      username?: string;
      customName?: string;
    };

export class YouTubeUrlParseError extends Error {
  constructor(input: string) {
    super(`Invalid or unsupported YouTube URL: ${input}`);
    this.name = "YouTubeUrlParseError";
  }
}

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

const YOUTU_BE_HOSTS = new Set(["youtu.be", "www.youtu.be"]);

function decodeSegment(segment: string): string | null {
  try {
    const decoded = decodeURIComponent(segment);
    return decoded.length > 0 && !decoded.includes("/") ? decoded : null;
  } catch {
    return null;
  }
}

function validId(value: string | null): value is string {
  return value !== null && /^[A-Za-z0-9_-]+$/.test(value);
}

function channelResult(
  id: string,
  field?: "handle" | "username" | "customName",
): YouTubeUrlResult {
  return field ? { kind: "channel", id, [field]: id } : { kind: "channel", id };
}

/**
 * Parse a YouTube video or channel URL without making a network request.
 * Channel handles, usernames, and custom names remain unresolved until the
 * YouTube service resolves them to a canonical channel ID.
 */
export function parseYouTubeUrl(input: string): YouTubeUrlResult | null {
  const value = input.trim();
  if (!value) return null;

  let url: URL;
  try {
    const hasProtocol = /^[A-Za-z][A-Za-z\d+.-]*:/.test(value);
    url = new URL(hasProtocol ? value : `https://${value}`);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  const segments = url.pathname.split("/").filter(Boolean);

  if (YOUTU_BE_HOSTS.has(hostname)) {
    const id = segments[0] ? decodeSegment(segments[0]) : null;
    return validId(id) ? { kind: "video", id } : null;
  }

  if (!YOUTUBE_HOSTS.has(hostname)) return null;

  if (segments[0] === "watch") {
    return segments.length === 1 && validId(url.searchParams.get("v"))
      ? { kind: "video", id: url.searchParams.get("v") as string }
      : null;
  }

  if (["shorts", "embed", "live"].includes(segments[0] ?? "")) {
    if (segments.length < 2) return null;
    const id = decodeSegment(segments[1]);
    return validId(id) ? { kind: "video", id } : null;
  }

  if (segments[0] === "channel" && segments[1]) {
    const id = decodeSegment(segments[1]);
    return validId(id) ? channelResult(id) : null;
  }

  if (segments[0]?.startsWith("@")) {
    const handle = decodeSegment(segments[0].slice(1));
    return handle ? channelResult(handle, "handle") : null;
  }

  if (segments[0] === "user" && segments[1]) {
    const username = decodeSegment(segments[1]);
    return username ? channelResult(username, "username") : null;
  }

  if (segments[0] === "c" && segments[1]) {
    const customName = decodeSegment(segments[1]);
    return customName ? channelResult(customName, "customName") : null;
  }

  return null;
}

/** Throw a useful validation error when a route requires a parsed URL. */
export function parseYouTubeUrlOrThrow(input: string): YouTubeUrlResult {
  const parsed = parseYouTubeUrl(input);
  if (!parsed) throw new YouTubeUrlParseError(input);
  return parsed;
}
