# KewTube architecture

KewTube is a Next.js App Router application backed by PostgreSQL and FilePot S3-compatible object storage. YouTube Data API v3 supplies live discovery and synchronization metadata; `yt-dlp` supplies downloadable media.

## Request and data flow

1. Browser pages in `src/app/` and components in `src/components/` call route handlers or server read models.
2. Route handlers in `src/app/api/` authenticate members, validate input, and call services in `src/lib/`.
3. `src/lib/youtube.ts` normalizes YouTube API resources and follows pagination.
4. `src/lib/backups.ts` upserts channels, videos, comments, and backup jobs while preserving partial results.
5. `src/lib/db.ts` initializes and migrates PostgreSQL schema; `src/lib/auth.ts` and `src/lib/users.ts` manage sessions, roles, and linked OAuth identities.
6. `src/lib/media.ts` downloads with `yt-dlp`, streams uploads to FilePot, and reads stored objects with HTTP Range support.
7. `src/lib/settings.ts` stores admin-managed FilePot configuration in `app_settings` without exposing secrets to browsers.

## Important boundaries

- Browser code never receives API keys, OAuth client secrets, database credentials, or FilePot secrets.
- Home and recommendation feeds read saved PostgreSQL content; search can retrieve live YouTube results.
- Video bytes live in FilePot, while PostgreSQL stores metadata and object references.
- YouTube embed remains a fallback when stored media is unavailable.
- Channel-wide sync uses the uploads playlist and marks the channel synced only after processing finishes.

See the preserved upstream `upstream/ARCHITECTURE.md` for the original kewbench architecture.
