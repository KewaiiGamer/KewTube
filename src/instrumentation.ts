export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return;

  try {
    const { ensureDatabase } = await import("./lib/db");
    await ensureDatabase();
  } catch (error) {
    // The health endpoint and request handlers still report database failures;
    // a missing local database should not prevent a production build.
    console.error("KewTube database initialization failed", error);
  }
}
