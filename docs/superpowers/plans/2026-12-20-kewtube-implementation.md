# KewTube Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a deployable Next.js YouTube backup viewer with live search, URL imports, PostgreSQL metadata/comment backups, FilePot S3 media storage, and a close YouTube interface.

**Architecture:** Next.js App Router route handlers provide server-only YouTube, PostgreSQL, S3, and media-download operations. React components reproduce YouTube's browsing and watch experiences, while an admin dashboard configures FilePot S3. Docker Compose runs the app and PostgreSQL with persistent storage.

**Tech Stack:** Next.js, TypeScript, React, PostgreSQL (`pg`), AWS S3 SDK for FilePot, `yt-dlp`, FFmpeg, Docker Compose, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-kewtube-design.md`

## Global Constraints

- Use Next.js App Router and PostgreSQL; do not introduce Express or SQLite.
- Reproduce YouTube's desktop design: 56px masthead, 240px/72px guide, responsive grids, watch and channel layouts, Roboto/Arial, YouTube colors.
- Keep `YOUTUBE_API_KEY`, FilePot credentials, and password/session secrets server-side.
- Require email/password or Google/Discord/GitHub OAuth2 authentication with `admin` and `member` roles; member APIs also accept per-user API keys, while API-key management requires a session cookie. Only admins can access user management and FilePot settings.
- Synchronize video like/dislike counts and rich channel metadata; surface unsynced warnings and channel-wide video sync actions.
- Store media in FilePot S3-compatible object storage, not Git or PostgreSQL.
- Support URL imports, live YouTube search, saved-only home/recommendations, comments/replies, refresh/delete, partial-import status, and admin S3 configuration.
- Deploy with `docker-compose.yml` and persistent PostgreSQL storage.

## Review Focus

- Malformed or unsupported YouTube URLs must return a useful validation error; parser tests cover watch, shortened, Shorts, channel ID, handle, username, and custom URLs.
- Missing API keys, quota errors, disabled comments, and partial imports must not erase previously saved data; service tests cover error mapping and upsert behavior where practical.
- Missing FilePot configuration must produce a clear admin status and a YouTube embed fallback rather than a broken player; admin/media tests cover the unconfigured path.
- Large channel uploads and comment replies must follow pagination and deduplicate by ID; service tests cover pagination helpers.
- Docker startup must initialize PostgreSQL schema and expose the app on port 3000; verify with build and Compose configuration checks.

## Task 1: Project foundation and durable schema

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `.gitignore`, `.env.example`, `src/lib/db.ts`, `src/lib/url.ts`, `src/lib/types.ts`, `src/lib/auth.ts`, `src/lib/users.ts`, `tests/url.test.ts`.

**Interfaces:**
- Produces: `query<T>(sql, params?)`, `ensureDatabase()`, `parseYouTubeUrl(input)`, `getCurrentUser`, `requireUser`, `requireAdmin`, user creation/listing, and shared database/API types.

- [ ] **Step 1:** Write Vitest cases for all supported URL forms and invalid input; run `npx vitest run` and confirm the parser tests fail before implementation.
- [ ] **Step 2:** Implement `parseYouTubeUrl` with a discriminated result containing `kind`, `id`, and optional handle/username/custom name.
- [ ] **Step 3:** Implement lazy PostgreSQL connection and idempotent schema creation for `users`, `sessions`, `api_keys`, `channels`, `videos`, `comments` (including `deleted_at`), `backup_jobs`, `notifications`, `activity_events`, and `app_settings`; include saved timestamps, media status/object fields, raw JSON, and timestamps.
- [ ] **Step 4:** Implement bcrypt password hashing, random database-backed sessions, HTTP-only cookie helpers, initial admin seeding from `ADMIN_EMAIL`/`ADMIN_PASSWORD`, and role checks.
- [ ] **Step 5:** Run `npx vitest run` and `npx tsc --noEmit`; expected PASS.

## Task 2: YouTube API and backup services

**Files:**
- Create: `src/lib/youtube.ts`, `src/lib/backups.ts`, `src/lib/media.ts`, `tests/backups.test.ts`.

**Interfaces:**
- Consumes: `parseYouTubeUrl`, `query`, `ensureDatabase`.
- Produces: `searchYouTube`, `importVideoBackup`, `importChannelBackup`, `refreshVideoBackup`, `deleteVideoBackup`, `downloadVideoMedia`, and normalized resource types.

- [ ] **Step 1:** Add failing tests for pagination/deduplication and URL-to-API filter mapping.
- [ ] **Step 2:** Implement server-only YouTube Data API v3 calls for search hydration, channel resolution, uploads, video details, comment threads, and complete replies.
- [ ] **Step 3:** Implement transactional upserts for channel/video metadata and comments, preserving successful rows when later API calls fail and recording backup job status.
- [ ] **Step 4:** Implement `yt-dlp` download plus S3 `PutObjectCommand`; record `pending`, `downloading`, `ready`, `failed`, or `not_configured` media states without failing metadata backup.
- [ ] **Step 5:** Run `npx vitest run` and `npx tsc --noEmit`; expected PASS.

## Task 3: Application API routes

**Files:**
- Create: `src/app/api/videos/route.ts`, `src/app/api/videos/[id]/route.ts`, `src/app/api/videos/[id]/media/route.ts`, `src/app/api/channels/route.ts`, `src/app/api/search/route.ts`, `src/app/api/media/[id]/route.ts`, `src/app/api/health/route.ts`, `src/app/api/jobs/[id]/route.ts`, `src/app/api/notifications/route.ts`.

**Interfaces:**
- Consumes: backup service functions and media storage helpers.
- Produces: JSON import/search/refresh/delete responses, media streaming, progress, and retry responses,
  finished backup-job status and error lookup, merged notification history, and health status. Video and channel import POSTs finish
  before returning a `jobId`; media progress is polled through the media/download endpoints.

- [ ] **Step 1:** Implement validated POST routes for video/channel URL imports and GET search with query/type parameters.
- [ ] **Step 2:** Implement video GET/DELETE and refresh POST routes with proper 400/404/500 responses.
- [ ] **Step 3:** Implement media GET with S3 `GetObjectCommand`, content headers, and HTTP Range forwarding; return 404 when media is not ready. Add the media retry POST endpoint.
- [ ] **Step 4:** Run `npx tsc --noEmit` and focused route/service tests; expected PASS.

## Task 4: YouTube-style interface and browsing pages

**Files:**
- Create: `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/search/page.tsx`, `src/app/watch/[id]/page.tsx`, `src/app/channel/[id]/page.tsx`, `src/app/library/page.tsx`, `src/app/patch-notes/page.tsx`, `src/app/activity/page.tsx`, `src/components/*`, `src/app/globals.css`.

**Interfaces:**
- Consumes: server database/YouTube read functions and normalized view models.
- Produces: masthead/guide, video cards/grids, search results, channel pages, watch player/metadata/actions/comments, and saved library.

- [ ] **Step 1:** Build the responsive app shell and global YouTube design tokens/styles.
- [ ] **Step 2:** Build reusable video cards/grids and saved-only home/library pages with useful empty states.
- [ ] **Step 3:** Build live search results and channel pages with banners, avatars, tabs, and video grids.
- [ ] **Step 4:** Build watch pages with local media or YouTube fallback, metadata/actions, recommendations, and saved/live comments with replies.
- [ ] **Step 5:** Add paginated saved-channel counters, channel media status and per-video sync actions, downloads retry-all and scroll-stable polling, navbar notification history, GitHub patch notes with feature screenshots, an activity log with day/month graphs, and deleted-comment indicators.
- [ ] **Step 6:** Run `npx tsc --noEmit` and `npm run build`; expected PASS.

## Task 5: Authentication and admin dashboard

**Files:**
- Create: `src/app/login/page.tsx`, `src/components/login-form.tsx`, `src/app/admin/page.tsx`, `src/components/admin-settings.tsx`, `src/components/user-management.tsx`, `src/app/api/auth/login/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/api/auth/session/route.ts`, `src/app/api/admin/settings/route.ts`, `src/app/api/admin/users/route.ts`, `src/app/api-keys/page.tsx`, `src/components/api-key-manager.tsx`, `src/app/api/api-keys/route.ts`, `src/app/api/api-keys/[id]/route.ts`, `src/lib/api-keys.ts`, `src/lib/settings.ts`, `src/proxy.ts`.

**Interfaces:**
- Consumes: `app_settings` and S3 helpers.
- Produces: `getFilePotSettings`, `saveFilePotSettings`, admin GET/PUT/test-connection responses, and API-key management responses.

- [ ] **Step 1:** Implement login/logout/session routes and middleware redirects for unauthenticated browser requests; protect admin APIs with `requireAdmin`.
- [ ] **Step 2:** Build the login form and admin-only FilePot settings form for endpoint, bucket, region, access key, secret key, and path-style mode, including save/test status.
- [ ] **Step 3:** Implement connection testing with S3 `HeadBucketCommand` and user management APIs/UI for creating and listing members with roles.
- [ ] **Step 4:** Implement per-user API-key creation and revocation, bearer authentication, session-only key management, and finished backup-job status and error lookup with focused tests.
- [ ] **Step 5:** Run type/build checks; expected PASS.

## Task 6: Containerization, documentation, and publication

**Files:**
- Create: `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `README.md`.

**Interfaces:**
- Produces: app/PostgreSQL Compose deployment and operator setup documentation.

- [ ] **Step 1:** Create a standalone Next.js image with Node, Python/`yt-dlp`, FFmpeg, and a writable media download directory.
- [ ] **Step 2:** Add PostgreSQL health checks, environment wiring, and persistent app/PostgreSQL volumes in `docker-compose.yml`.
- [ ] **Step 3:** Document local setup, API key, FilePot admin configuration, Docker commands, backup behavior, and GitHub publication.
- [ ] **Step 4:** Run tests, typecheck, production build, and `docker compose config` when Docker is available; report any unavailable check explicitly. Add the GitHub Actions CI/CD workflow in `.github/workflows/ci.yml`.
- [ ] **Step 5:** Commit and push the completed project to `github.com/KewaiiGamer/KewTube` using the available GitHub authentication.
