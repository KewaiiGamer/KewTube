/** Resolve a public application URL, preferring APP_URL over the request host. */
export function appUrl(path: string, fallback: string): URL {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      return new URL(path, configured);
    } catch {
      // Fall back to the request URL when APP_URL is invalid.
    }
  }
  return new URL(path, fallback);
}
