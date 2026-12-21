# Architecture

KewTube is one Next.js server (App Router, `output: "standalone"`) that renders the pages, serves
the JSON API, talks to the YouTube Data API, and runs `yt-dlp` for media downloads. All durable state
lives in PostgreSQL. Media files live in an external FilePot bucket, which is S3-compatible.

```mermaid
flowchart TB
  B["Browser: pages and client components"] -->|"HTML, server actions, fetch /api/*"| entry
  subgraph entry["Entry points"]
    direction LR
    MW["src/proxy.ts session/bearer gate"] ~~~ P["src/app/**/page.tsx"] ~~~ R["src/app/api/**/route.ts"] ~~~ A["src/components/actions.ts"]
  end
  subgraph read["Read models"]
    SC["src/components/server-content.ts, view-models.ts"]
  end
  subgraph services["Services in src/lib/"]
    direction LR
    AU["auth.ts, page-auth.ts, users.ts, api-keys.ts, oauth-routes.ts, oauth-settings.ts"] ~~~ BK["backups.ts"] ~~~ YT["youtube.ts, url.ts"] ~~~ ME["media.ts, yt-dlp-progress.ts"] ~~~ ST["settings.ts"]
  end
  DB["src/lib/db.ts pool, schema, transactions"]
  entry --> read --> DB
  entry --> services --> DB
  YT -->|HTTPS| YAPI[("YouTube Data API v3")]
  AU -->|HTTPS| OAP[("Google, Discord, GitHub OAuth")]
  ME -->|spawn| YTDLP["yt-dlp + FFmpeg"]
  ME -->|S3| FP[("FilePot bucket")]
  DB --> PG[("PostgreSQL")]
```

## Components

| Component | Where | Responsibility |
| --- | --- | --- |
| Pages | `src/app/**/page.tsx`, `src/app/layout.tsx` | Server-rendered pages ([table below](#pages)). The root layout loads the current user and wraps every page in the app shell. Every page is `force-dynamic` |
| App shell | `src/components/app-shell.tsx` | Masthead (search, import dialog, library, notifications, patch notes, admin, account), the guide (Home, Library, Downloads, Activity, Search, API keys, and Admin for admins), and the mobile navigation |
| Server actions | `src/components/actions.ts` | `importUrlAction` (masthead import: a video with media, a channel without media), `saveVideoAction` (Save button: with media), and `syncChannelAction` (Sync all: without media). Each one validates the session first and revalidates `/` and `/library` afterwards |
| Read models | `src/components/server-content.ts`, `src/components/view-models.ts` | Saved feeds, saved channels with media/sync counters, saved comments with deletion state, comment notifications, and the downloads list read from PostgreSQL. They map saved rows and live YouTube resources to the same view data, so a page renders either one |
| Client components | `src/components/*.tsx` with `"use client"` | Login, registration, admin forms, the video player, media progress, and the downloads list. They call only KewTube's own `/api/*` routes or server actions |
| API key manager | `src/components/api-key-manager.tsx` | Member API-key creation, one-time token display, listing, copying, and revocation |
| Notification UI | `src/components/notification-bell.tsx`, `notification-list.tsx`, `patch-note-list.tsx`, `patch-note-screenshots.ts`, `activity-chart.tsx` | Navbar notification history, GitHub patch notes with feature screenshots, and activity metric graphs |
| Proxy | `src/proxy.ts` | The Next.js proxy (formerly middleware), on the Node runtime. Lets public paths and bearer-token API requests through. Otherwise requires a `kewtube_session` cookie: `/api/*` gets `401`, and pages redirect to `/login?next=…` |
| Startup | `src/instrumentation.ts` | On the Node runtime, with `DATABASE_URL` set, runs `ensureDatabase()` once. A failure is logged (`KewTube database initialization failed`) and does not stop the server |
| API helpers | `src/lib/api.ts` | `withMemberAccess` (session or API-key authentication), `withSessionAccess` (session-only management), `withApiErrors`, JSON body readers, and `backupResultResponse`. Errors map to statuses: `AuthError` to `401`/`403`, validation and URL errors to `400`, YouTube `400`/`404` passed through, anything else to `500`, always as `{ "error": "…" }` |
| Database | `src/lib/db.ts` | One `pg` pool (10 connections). An idempotent schema, additive `ADD COLUMN IF NOT EXISTS` migrations, and indexes. Upserts the initial admin. Exposes `query` and `withTransaction` |
| Sessions and sign-in | `src/lib/auth.ts` | Session creation and lookup, cookie flags, `requireUser`, `requireSessionUser`, `requireAdmin`, password sign-in, OAuth authorization URLs, code exchange, and profile normalization |
| API keys | `src/lib/api-keys.ts` | Per-user hashed bearer tokens, creation, listing, revocation, authentication, and last-used tracking |
| Page session checks | `src/lib/page-auth.ts` | `requirePageUser` and `requirePageAdmin`: validate the session before a page reads data, redirecting to `/login?next=…` or `/?error=admin_required` |
| Password policy | `src/lib/password-policy.ts` | The minimum password length and the check that refuses a weak `ADMIN_PASSWORD` |
| Users | `src/lib/users.ts` | bcrypt hashing (cost 12), user creation, role changes (the last admin cannot be demoted), initial admin seed, and OAuth identity linking |
| OAuth flow | `src/lib/oauth-routes.ts` | Start and callback handlers: the state and return-path cookies, and redirects with error codes |
| OAuth settings | `src/lib/oauth-settings.ts` | Provider configuration from `app_settings` (`oauth:<provider>`) or the environment, the redirect URI resolved from `APP_URL` when none is set explicitly, and the browser-safe status |
| FilePot settings | `src/lib/settings.ts` | S3 settings from `app_settings` (`filepot_s3`) merged over the environment defaults, validation, and the browser-safe status |
| YouTube client | `src/lib/youtube.ts` | Data API v3 requests (API key and/or owner OAuth token), pagination with a repeated-token guard, batching (50 IDs), normalization, channel resolution (IDs, handles, usernames, custom `/c/` names), comment threads with full replies, search with hydration, and social links from the public channel page |
| URL parsing | `src/lib/url.ts` | Parses video URLs (watch, `youtu.be`, Shorts, embed, live) and channel URLs (ID, handle, `/user/`, `/c/`) without a network request |
| Backups | `src/lib/backups.ts` | Video and channel imports and refreshes, upserts, sync statuses, `backup_jobs` rows, partial results, and deletion |
| Media | `src/lib/media.ts`, `src/lib/yt-dlp-progress.ts` | `yt-dlp` downloads with progress, the FilePot upload, object streaming with `Range`, deletion, and the connection test |
| Types | `src/lib/types.ts` | Row types, domain types, and API types shared by the server and client components (type imports only) |

## Boundaries

| Concern | Only in |
| --- | --- |
| SQL | `src/lib/` services and `src/components/server-content.ts`, through `query`/`withTransaction` with `$n` parameters (the logout route also deletes its own session row) |
| YouTube Data API and youtube.com pages | `src/lib/youtube.ts` |
| OAuth token and profile requests | `src/lib/auth.ts` |
| S3 (FilePot) | `src/lib/media.ts` |
| Spawning processes | `src/lib/media.ts` (`yt-dlp`) |
| Reading secrets | Server modules. `settings.ts`, `oauth-settings.ts`, `api-keys.ts`, `notifications.ts`, `notification-history.ts`, `media.ts`, `youtube.ts`, `backups.ts`, `page-auth.ts`, and `server-content.ts` import `server-only`, so a client import fails the build |
| Business rules | Services, not routes. A route parses the request, calls a service, and shapes the response |

These rules are checked in review. No lint rule enforces them yet.

## Pages

| Path | Access | Shows |
| --- | --- | --- |
| `/` | member | Home: the 24 most recently saved videos |
| `/library` | member | Up to 100 saved videos and paginated saved channels (24 per page) with downloaded, saved, and not-saved counters; saved video cards show new-comment notifications |
| `/search?q=` | member | Live YouTube search results, each with a Save button |
| `/channel/<id>` | member | A saved channel and its saved videos, or the live channel when it is not saved and `YOUTUBE_API_KEY` is set. Saved video cards show media status and **Request syncing** actions. An unsynced or failed channel shows a warning and **Sync all** |
| `/watch/<id>` | member | A saved or live video: the local player or the YouTube embed ([Playback](#playback)), media progress for saved videos, comments (saved or live), and an "Up next" rail of saved videos |
| `/downloads` | member | Up to 200 videos with their media status and progress bars, retry actions, and retry-all support. Videos with the most recent media activity come first; a video with no media activity is ordered by its creation time. Refreshes every 3 s without resetting scroll |
| `/patch-notes` | member | Merged pull request titles and bodies plus non-PR commit notes grouped by date with screenshots for relevant features, and an older changelog section linked to full backup history |
| `/changelog` | member | Full backup and event history with backup jobs, comments, description changes, new videos, and deletions |
| `/activity` | member | Recent download/error/comment/like/subscriber logs and day/month metric graphs |
| `/api-keys` | member (session cookie) | Create, copy once, list, and revoke API keys for programmatic access |
| `/login` | public | Email and password form, plus a button for each configured OAuth provider |
| `/register` | public | Member registration (email and a password of at least 8 characters) |
| `/admin` | admin | FilePot settings and connection test, OAuth providers, and user management |

## API routes

Every route answers JSON. Errors are `{ "error": "…" }`.

`POST /api/videos` and `POST /api/channels` finish the backup before returning a result with `jobId`.
`GET /api/jobs/<id>` retrieves the finished job's status and error. Media progress is polled through
`GET /api/videos/<id>/media` and `GET /api/downloads`, not the job endpoint.

| Route | Methods | Access | Does |
| --- | --- | --- | --- |
| `/api/health` | GET | public | `{ "status": "ok" }`. Liveness only; it does not query the database |
| `/api/auth/login` | POST | public | `{ email, password }` sets the session cookie and returns `{ user, session: { expiresAt } }`. Returns `401` on bad credentials |
| `/api/auth/register` | POST | public | `{ email, password }` (password of 8 or more characters) creates a member, signs them in, and returns `201`. Returns `409` when the email exists |
| `/api/auth/logout` | GET, POST | public | Deletes the session row and clears the cookie. A GET, an HTML request, or a form post redirects to `/login` |
| `/api/auth/session` | GET | public | `{ user, authenticated }` |
| `/api/auth/<provider>/start` | GET | public | Redirects to Google, Discord, or GitHub. `?next=` sets the return path. Returns `503` when the provider is not configured and `404` for an unknown provider |
| `/api/auth/<provider>/callback` | GET | public | Checks the state, signs in, and redirects to the return path, or to `/login?error=oauth_failed`, `oauth_state_mismatch`, or `oauth_not_configured` |
| `/api/search` | GET | member | Parameters: `q` (or `query`), `type` (`video` or `channel`), `pageToken`, and `maxResults` (1–50) |
| `/api/videos` | POST | member | `{ url, downloadMedia = true }` imports a video. Returns the backup result: `500` when it failed, `200` otherwise, including `partial` |
| `/api/videos/<id>` | GET, POST, DELETE | member | GET returns the saved video. POST refreshes metadata, comments, and media (`{ downloadMedia = true }`). DELETE removes the FilePot object, then the row and its comments |
| `/api/videos/<id>/media` | GET, POST | member | GET returns `{ mediaStatus, mediaProgress, mediaProgressDetail, mediaError }` for polling. POST retries the media download without refreshing metadata or comments; returns `404` for a missing video and `500` for a failed download |
| `/api/channels` | POST | member | `{ url }` imports a channel, and `{ channelId }` (or `{ id }`) refreshes a saved one. `downloadMedia` defaults to `false` |
| `/api/media/<id>` | GET | member | Streams the FilePot object, forwarding `Range` (`206` for partial content). Returns `404` when the media is not ready |
| `/api/downloads` | GET | member | `{ downloads }`: the same list as `/downloads` |
| `/api/notifications` | GET | member | `{ notifications }`: merged backup-job and event history, newest first. Returns `401` without authentication |
| `/api/api-keys` | GET, POST | session cookie | GET lists the current user's active keys without token hashes. POST `{ name }` creates a key and returns it with its raw `token` once; `201` on success, `400` for invalid input. Bearer-only requests return `401` |
| `/api/api-keys/<id>` | DELETE | session cookie | Revokes one of the current user's keys. Returns `200`, `404` when not found or owned by another user, `400` for an invalid ID, and `401` for bearer-only requests |
| `/api/jobs/<id>` | GET | member | Returns a backup job's status, error, and timestamps for finished-job lookup; media progress is polled through the media/download endpoints; `404` when missing and `400` for an invalid ID |
| `/api/admin/settings` | GET, PUT, POST | admin | FilePot status (without the secret), save, and connection test. POST runs `HeadBucket` with the submitted values merged over the saved ones, without saving |
| `/api/admin/oauth` | GET, PUT | admin | Status of the three providers (without the secret), and save one provider: `{ provider, clientId?, clientSecret?, redirectUri? }` |
| `/api/admin/users` | GET, POST, PATCH | admin | List users. Create one (`{ email, password, role = "member" }`, `409` on a duplicate). Change a role (`{ id, role }`; demoting the last admin returns `400`) |

## Authentication and sessions

- **Optimistic gate.** The proxy treats `/login`, `/register`, `/api/health`, and `/api/auth/*` as
  public. Every page needs a `kewtube_session` cookie. An `/api/*` request with an
  `Authorization: Bearer …` header also passes the proxy for route-level validation. The proxy checks
  only credential presence and is not the authorization boundary. Public login redirects use
  `APP_URL` when configured, falling back to the request URL for local development, so container
  hostnames such as `0.0.0.0` do not leak into browser redirects.
- **Session checks.** Code that reads or changes data validates the session against the database
  first:
  - every protected page calls `requirePageUser`, and `/admin` calls `requirePageAdmin`
    (`src/lib/page-auth.ts`);
  - the server actions call `requireUser`;
  - member API routes use `withMemberAccess`, session-only management routes use `withSessionAccess`,
    and admin routes call `requireAdmin`.

  API-key management routes require a session cookie instead of accepting a bearer token. An invalid
  or expired cookie therefore gets `401` from the API, an error state from a server action, and a
  redirect to `/login?next=…` from a page. A member who opens `/admin` is sent to
  `/?error=admin_required`. Because the root `loading.tsx` streams the page shell first, a page
  redirect after a forged cookie arrives as a `200` response that contains only the shell and a
  client-side redirect. The page itself reads no data.
- **Sessions.** A session is a random 32-byte token stored in `sessions` that expires after 30 days.
  The cookie is HTTP-only and `SameSite=Lax`. `COOKIE_SECURE=true` or `false` decides the `Secure`
  flag. When `COOKIE_SECURE` is empty, the cookie is `Secure` when `APP_URL` starts with `https:`,
  or, with no `APP_URL`, in production. Signing in, OAuth callbacks, and signing out all use this
  rule. Signing out deletes the row. Expired rows are not purged automatically
  ([OPERATIONS.md](OPERATIONS.md#accounts)).
- **API keys.** Members create keys at `/api-keys`. A key is a random `kt_…` token shown once;
  PostgreSQL stores its SHA-256 hash, owner, name, display prefix, and lifecycle timestamps.
  `Authorization: Bearer <token>` authenticates as the owning user, including their role. Revoked
  keys and keys belonging to deleted users cannot authenticate. This version has no separate key
  scopes or expiry. The `/api-keys` page and `/api/api-keys` management routes require a session
  cookie; bearer keys are accepted by other member APIs.
- **Passwords.** Passwords are stored as bcrypt hashes with cost 12. Users who sign in only through
  OAuth have no password hash.
- **Registration.** `/register` creates a `member` with a password of at least 8 characters
  (`MIN_PASSWORD_LENGTH`) and signs them in. There is no setting that turns
  registration off ([OPERATIONS.md](OPERATIONS.md#registration)).
- **OAuth.** The start route sets two cookies that expire after 10 minutes,
  `kewtube_oauth_state_<provider>` and `kewtube_oauth_next_<provider>`, then redirects to the
  provider. The callback compares the state, exchanges the code, and reads the profile. For GitHub,
  it also reads the verified email list. Then `findOrCreateOAuthUser` runs inside a transaction
  with an advisory lock on the provider identity:
  1. If the provider identity is already linked, the callback signs in that user. If the user has no
     email yet, it is filled in from a verified provider email that no other user has.
  2. Otherwise, if the provider reports a **verified** email that matches an existing user, the
     callback links the identity to that user. The link is refused when the user is already linked
     to a different account of the same provider.
  3. Otherwise, the callback creates a new `member`. The email is left empty when the provider did
     not verify it.

  OAuth sign-in therefore also registers new members.
- **Roles.** The roles are `admin` and `member`. The initial admin comes from `ADMIN_EMAIL` and
  `ADMIN_PASSWORD` ([CONFIGURATION.md](CONFIGURATION.md#initial-administrator)). Admins create
  users and change roles at `/admin`. There must always be at least one admin.

## Life of a video backup

A video backup starts from the masthead import dialog, a Save button, `POST /api/videos`, or a
refresh with `POST /api/videos/<id>`.

1. **Parse.** `parseYouTubeUrl` turns the input into a video ID without a network request. Invalid
   input returns `400`.
2. **Mark.** The video row is upserted as `sync_status = 'syncing'`, and a `backup_jobs` row starts as
   `running`.
3. **Details.** `videos.list` (snippet, contentDetails, statistics, liveStreamingDetails) is upserted
   in a transaction. Empty values from YouTube never overwrite saved ones (`COALESCE`). For example,
   a refresh with a YouTube API key alone keeps a dislike count that only the owner's OAuth token can read.
   If this step fails, the video and the job become `failed` and the result is returned. The saved
   metadata and comments stay, because the failure updates only the sync columns.
4. **Channel.** The uploader's channel is resolved and upserted as `unsynced`. A single-video import
   never marks a channel as fully synced. A failure here is recorded as an issue.
5. **Comments.** Comment threads are paged with `commentThreads.list`. When a thread has more replies
   than its preview, they are fetched with `comments.list`. Each page is upserted as it arrives.
   Disabled comments or a failed page become issues.
6. **Media.** When `downloadMedia` is set, the download runs as described in
   [Media download and progress](#media-download-and-progress). A `failed` media status becomes an
   issue.
7. **Finish.** The job ends `completed`, or `partial` when there was any issue. The result carries
   the saved video, its channel, and the list of issues.

The initiating request returns only after the backup finishes. API clients can then use
`GET /api/jobs/<jobId>` to retrieve the job's status and first error, and poll
`GET /api/videos/<id>/media` for media progress and `mediaError`.

## Life of a channel backup

A channel backup starts from the masthead import dialog, **Sync all**, or `POST /api/channels`.

1. **Resolve.** The URL resolves to a canonical `UC…` channel ID. IDs, handles, and usernames resolve
   through `channels.list`. Custom `/c/` names resolve through the public channel page first. Social
   links come from the public "about" page when the API omits them.
2. **Mark.** The channel is upserted as `syncing` with its metadata, and a `backup_jobs` row starts
   as `running`.
3. **Uploads.** The uploads playlist (`playlistItems.list`) is paged to the end and deduplicated by
   video ID. This playlist, not search, is the authoritative list.
4. **Batches of 50.** For each batch, the video placeholders are written as `syncing` in one
   transaction, `videos.list` runs once, and then every video is upserted with its comments, and its
   media when requested. The UI always imports and syncs channels without media.
5. **Finish.** With no issues, the channel becomes `synced` and the job `completed`. Otherwise the
   channel becomes `failed` with the first error, and the job is `partial` when at least one video
   was saved, or `failed` when none was. The channel page then shows **Sync all** to retry.

## Media download and progress

`downloadVideoMedia` in `src/lib/media.ts` runs inside the request that asked for it. The request
returns only after the upload finishes, except in the watch-page case below.

1. The status becomes `pending` (0 %, "Waiting to download").
2. If FilePot is not configured (endpoint, bucket, access key, or secret key missing), the status
   becomes `not_configured` and the download stops. Metadata and comments are unaffected.
3. The status becomes `downloading` (0 %, "Starting download"), and a working directory
   `kewtube-media-XXXXXX` is created under `MEDIA_DOWNLOAD_DIR` (`/data/media` in Docker), or under
   the OS temporary directory when that variable is unset. If the directory cannot be created, the
   download fails like any other error.
4. The server runs `yt-dlp --no-playlist --newline --no-part --merge-output-format mp4 --output
   <dir>/<id>.%(ext)s https://www.youtube.com/watch?v=<id>`. FFmpeg merges separate video and audio
   streams. `parseYtDlpProgress` parses every `[download] NN.N%` line from stdout or stderr. The
   percentage (0–100, rounded) and the raw line are written to `media_progress` and
   `media_progress_detail` in order.
5. A non-zero exit fails the download with the last three output lines. Otherwise, the largest
   finished file is uploaded to FilePot with a streamed `PutObject` under `videos/<id>/<file>`. Its
   content type comes from the file extension.
6. The status becomes `ready` (100 %, "Downloaded"), and the object key, size, and content type are
   recorded. Any error instead sets `failed`, with the message in `media_error`. The temporary
   directory is always removed.

**Watch-page catch-up.** When a saved video still has `not_configured` media and FilePot is now
configured, opening its watch page schedules `downloadVideoMedia` after the response (Next.js
`after()`). This is how videos saved before FilePot was configured get their media, and how videos
from channel imports do (those are always saved without media).

**Progress readers.** On the watch page of a saved video, `MediaProgress` polls
`/api/videos/<id>/media` every 2 s until the status is `ready` or `failed`, then refreshes the page
so the local player appears. `/downloads` polls `/api/downloads` every 3 s. API-key clients can use
the same endpoints with the bearer header. `GET /api/jobs/<jobId>` provides finished-job status and
error lookup; the media endpoints above provide the pollable progress. The `/downloads` page offers
**Retry download** for `failed`, `not_configured`, and `pending` items. Its `POST
/api/videos/<id>/media` request retries only the media operation. **Retry all** processes every retryable item sequentially, and polling preserves the current scroll position.

A download interrupted by a server restart leaves `pending` or `downloading` behind. Failed or
interrupted downloads are not retried automatically
([OPERATIONS.md](OPERATIONS.md#media-downloads)).

## Playback

The watch page uses `<video src="/api/media/<id>">` when the media status is `ready`. The media
route reads the object key from PostgreSQL and streams the object from FilePot, forwarding the
browser's `Range` header so seeking works. The player falls back to the YouTube embed, with a note
and a link to YouTube, in these cases:

- the media status is anything other than `ready`, for example `not_configured`, `pending`,
  `downloading`, or `failed`;
- the media request fails in the browser (`onError`), for example because FilePot is unreachable or
  the object was removed.

Likes, dislikes, subscribe, and share link to YouTube. **Save** is the only action that changes
KewTube data.

## Data model

| Table | Holds |
| --- | --- |
| `users` | Email (unique; may be empty for OAuth users without a verified email), bcrypt hash (empty for OAuth-only users), `role` (`admin` or `member`) |
| `user_identities` | One row per linked provider account: `provider` (`google`, `discord`, `github`), the provider's subject ID, and the raw profile. Unique per provider subject and per user and provider |
| `sessions` | Token, user, expiry |
| `api_keys` | Per-user API key name, SHA-256 token hash, display prefix, creation, last-used, and revocation timestamps |
| `channels` | Channel metadata, counts, social links, `sync_status`, `sync_error`, the raw API JSON, and `backed_up_at` |
| `videos` | Video metadata, view, like, and dislike counts, the `media_*` columns (status, object key, content type, size, error, progress, progress detail, updated at), `sync_status`, the raw API JSON, and `backed_up_at` |
| `comments` | Top-level comments and replies (`parent_id`), raw API JSON, and `deleted_at` for YouTube deletions |
| `backup_jobs` | One row per import or refresh: video or channel, `status` (`running`, `completed`, `partial`, `failed`), first error, start and finish times |
| `notifications` | Persistent comment, deletion, description-change, and new-video events used by the navbar and patch notes |
| `activity_events` | Time-series download, error, like, comment, and subscriber activity used by the activity log graphs |
| `app_settings` | Key to JSON: `filepot_s3`, `oauth:google`, `oauth:discord`, `oauth:github` |
| `schema_migrations` | The applied schema version (`1`) |

Sync statuses are `unsynced`, `syncing`, `synced`, and `failed`. Media statuses are `pending`,
`downloading`, `ready`, `failed`, and `not_configured`, which is also the default for a new row.
Deleting a video cascades to its comments and jobs. Deleting a user cascades to their sessions,
identities, and API keys.

## Repository map

```
.github/workflows/ci.yml  CI/CD tests and Docker image build
src/
  images.d.ts            image module declarations for clean CI checkouts
  proxy.ts                 session-cookie gate and public paths (optimistic)
  instrumentation.ts       schema initialization at server start
  app/
    layout.tsx             root layout: current user and app shell
    page.tsx               home (saved feed)
    library/ search/ channel/[id]/ watch/[id]/ downloads/ api-keys/ patch-notes/ activity/ login/ register/ admin/
    error.tsx loading.tsx not-found.tsx globals.css
    api/
      health/              liveness
      api-keys/            list, create, and revoke API keys; [id] revoke
      jobs/[id]/           backup-job status and error lookup
      notifications/       merged sync and event history
      auth/                login, register, logout, session, [provider]/start, [provider]/callback
      search/              live YouTube search
      videos/              import; [id] get, refresh, delete; [id]/media progress and retry
      channels/            channel import and refresh
      media/[id]/          FilePot streaming with Range
      downloads/           media download list
      admin/               settings (FilePot), oauth, users
  components/
    app-shell.tsx          masthead, guide, mobile navigation
    actions.ts             server actions: import URL, save video, sync channel
    server-content.ts      server read models (SQL for feeds, comments, downloads)
    view-models.ts         saved and live data mapped to view data
    video-player.tsx       local player with YouTube embed fallback
    media-progress.tsx     media progress bar and polling
    downloads-list.tsx     downloads page list, retry actions, and scroll-stable polling
    notification-bell.tsx notification history dropdown
    notification-list.tsx date-grouped notification entries
    date-grouping.ts shared UTC date grouping and time formatting
    patch-note-list.tsx GitHub patch notes with feature screenshots
    patch-note-screenshots.ts patch-note image mapping
    activity-chart.tsx activity metric graphs
    api-key-manager.tsx   API-key creation, listing, copying, and revocation
    admin-settings.tsx oauth-settings.tsx user-management.tsx   admin dashboard panels
    login-form.tsx register-form.tsx import-dialog.tsx interactive.tsx comments.tsx …
  lib/
    db.ts                  pool, schema, migrations, initial admin, query, withTransaction
    api.ts                 route helpers and error mapping
    app-url.ts             public application URL resolution for redirects
    auth.ts users.ts       sessions, sign-in, OAuth exchange, users and identities
    api-keys.ts            hashed bearer tokens and API-key lifecycle
    notifications.ts       notification event persistence and reads
    notification-history.ts merged backup-job and event history
    github.ts              merged pull request and non-PR patch notes
    non-pr-patch-notes.ts  customer-readable notes for commits without a PR
    activity.ts            activity event persistence and metric aggregation
    page-auth.ts           session checks for pages
    password-policy.ts     minimum password length, initial admin password check
    oauth-routes.ts        OAuth start and callback
    oauth-settings.ts      OAuth provider configuration
    settings.ts            FilePot configuration
    youtube.ts url.ts      YouTube Data API client and URL parsing
    backups.ts             video and channel backups
    media.ts               yt-dlp download, FilePot upload, streaming, deletion
    yt-dlp-progress.ts     progress line parser
    types.ts               shared types
tests/                     Vitest: routes, session checks, configuration, OAuth settings, media, YouTube helpers, URLs
docs/                      this documentation; superpowers/ holds the approved design and plan
Dockerfile                 multi-stage build: npm ci, next build, runtime with yt-dlp and FFmpeg
docker-compose.yml         app + PostgreSQL with named volumes and health checks
```
