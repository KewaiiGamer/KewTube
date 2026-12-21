# Development

KewTube is a single Next.js 16 App Router project in strict TypeScript, using React 19. Server code
uses `pg` for PostgreSQL, `@aws-sdk/client-s3` for FilePot, and `bcryptjs` for passwords. Tests run
on Vitest. Runtime dependencies are kept to that short list on purpose: add one only for a concrete
need ([AGENTS.md](../AGENTS.md#9-implementing-a-code-task)).

## Local setup

Requirements: Node.js 22 or newer and PostgreSQL 16 or newer. `yt-dlp` and FFmpeg are needed only
to try media downloads.

```sh
# A throwaway PostgreSQL that matches DATABASE_URL in .env.example.
# The Compose db service does not publish its port, so it cannot be used from the host.
docker run -d --name kewtube-postgres -e POSTGRES_DB=kewtube -e POSTGRES_PASSWORD=postgres \
  -p 127.0.0.1:5432:5432 postgres:16-alpine

cp .env.example .env   # set YOUTUBE_API_KEY, ADMIN_EMAIL, ADMIN_PASSWORD
npm ci
npm run dev            # http://localhost:3000
```

The schema is created when the dev server first initializes the database. Sign in with
`ADMIN_EMAIL` and `ADMIN_PASSWORD`. Without FilePot, saved videos play the YouTube embed and their
media status is `not_configured`. Any S3-compatible server works for local media tests: configure it
at `/admin` ([CONFIGURATION.md](CONFIGURATION.md#filepot-s3)).

## npm scripts

| Script | Runs | Use |
| --- | --- | --- |
| `npm run dev` | `next dev` | Development server on port 3000 with hot reload. Loads `.env` |
| `npm run build` | `next build` | Production build into `.next/`, with the standalone server in `.next/standalone/`. It does not need a database |
| `npm start` | `next start` | Serves a local build. Production runs `node server.js` from the standalone output ([OPERATIONS.md](OPERATIONS.md#host-install-no-docker)) |
| `npm test` | `vitest run` | All tests, once |
| `npm run typecheck` | `tsc --noEmit` | Type check of the whole project, tests included |

## Tests

Tests live in `tests/*.test.ts` and run in Vitest's Node environment. `vitest.config.mts` aliases
`server-only` to its empty module, so server services can be imported in tests, and resolves the
`@/` imports to `src/`, so pages and server actions can be imported too.

| File | Covers |
| --- | --- |
| `tests/url.test.ts` | URL parsing: watch, short, Shorts, embed, and live video URLs, and channel IDs, handles, usernames, and custom URLs |
| `tests/backups.test.ts` | The YouTube client helpers that backups rely on: pagination and the repeated-token guard, deduplication, batching, normalization, channel resolution, comment threads, and search |
| `tests/api-routes.test.ts` | Route handlers for health, search, video import, refresh, and delete, channel import, and media streaming with `Range`, including `401`/`403` mapping |
| `tests/api-keys.test.ts` | API-key hashing, ownership, authentication lookup, and the proxy bearer gate |
| `tests/api-key-routes.test.ts` | API-key route authentication, creation, listing, validation, and revocation |
| `tests/auth-api-keys.test.ts` | Session precedence, bearer fallback, session-only management, and admin-route authorization |
| `tests/job-routes.test.ts` | Backup-job status, error lookup, and authentication |
| `tests/yt-dlp-progress.test.ts` | Parsing `yt-dlp` progress lines |
| `tests/session-checks.test.ts` | The proxy's public paths and redirects, `requirePageUser` and `requirePageAdmin`, a page that reads no data without a session, a check that every protected page calls a guard, and server actions that refuse an expired session |
| `tests/downloads-list.test.tsx` | Retry and retry-all button visibility for failed, unconfigured, queued, and ready media states |
| `tests/video-card.test.tsx` | New-comment notifications, media status visibility, and request-syncing actions on video cards |
| `tests/saved-channels.test.ts` | Saved-channel inclusion, pagination, total counts, and downloaded, saved, and not-saved counters |
| `tests/notification-list.test.tsx` | UTC date grouping for navbar and activity entries |
| `tests/comments.test.tsx` | Ghost label and message for comments deleted on YouTube |
| `tests/video-player.test.tsx` | Local player selection for ready media and YouTube fallback for unavailable media |
| `tests/notifications.test.ts` | Notification event persistence and resource links |
| `tests/notification-events.test.ts` | Backup event ordering, summary events, deletion clearing, and backup-job query limits |
| `tests/github.test.ts` | Merged PR and non-PR patch-note mapping, deduplication, customer-readable summaries, screenshot selection, tokens, and API errors |
| `tests/patch-note-list.test.tsx` | Date-grouped patch notes with feature screenshots |
| `tests/activity.test.ts` | Activity event persistence and day/month metric aggregation |
| `tests/activity-chart.test.tsx` | Activity metric graph and total rendering |
| `tests/notification-routes.test.ts` | Merged notification history and authentication |
| `tests/logout.test.ts` | Logout and proxy login redirects use `APP_URL` instead of the container request host, with request-URL fallback |
| `tests/oauth-settings.test.ts` | OAuth settings precedence: environment versus saved row, the automatic redirect URI that follows `APP_URL`, explicit overrides, and a status without secrets |
| `tests/media.test.ts` | `MEDIA_DOWNLOAD_DIR`: per-download directories under it, their removal, and a `failed` status when the directory cannot be created |
| `tests/configuration.test.ts` | The `Secure` cookie rules (`COOKIE_SECURE`, `APP_URL`, `NODE_ENV`) and the initial administrator seed's password check |

- **No real services.** Tests never call YouTube, an OAuth provider, FilePot, or PostgreSQL. The
  services take injectable options for this: `fetch`, `apiKey`, and `baseUrl` on the YouTube client
  (`YouTubeClientOptions`), and `downloader`, `s3Client`, `settings`, and `downloadDirectory` on
  `downloadVideoMedia`. Route tests replace whole modules with `vi.mock` (see the top of
  `tests/api-routes.test.ts`). API-key service tests mock the database query helper.
- **Not covered yet.** Code whose behavior lives in SQL has no tests against a real database: users
  and OAuth linking, session lookup, backup upserts, and media status updates. Settings tests use an
  in-memory `app_settings` mock. API-key service and route tests also mock PostgreSQL. The auth,
  register, downloads, and remaining admin routes have no route tests. Verify changes there on a
  running instance and say so in the hand-over.
- **Running a subset.** One file: `npx vitest run tests/url.test.ts`. By test name: `npx vitest run
  -t "Range"`. Watch mode: `npx vitest`.

## Checks before review

```sh
npm test
npm run typecheck
npm run build
docker compose config   # when Docker Compose is available
```

GitHub Actions runs the checks and a Docker image build on pull requests and pushes to `main`
(`.github/workflows/ci.yml`). Paste local results into the pull request or the hand-over, with the
test counts.
List the integration paths you exercised by hand (PostgreSQL, FilePot, `yt-dlp`, OAuth, YouTube
API) and the ones you did not.

## Extending KewTube

| Change | Where |
| --- | --- |
| New API route | `src/app/api/<resource>/route.ts`. Wrap member routes in `withMemberAccess` or session-only management in `withSessionAccess`. Admin routes call `requireAdmin()` inside `withApiErrors`. Parse input with the helpers in `src/lib/api.ts`, put the logic in a `src/lib/` service, add a case to `tests/api-routes.test.ts`, and add a row to the [route table](ARCHITECTURE.md#api-routes) |
| New page | `src/app/<path>/page.tsx` as a server component that calls `requirePageUser` (or `requirePageAdmin`) from `src/lib/page-auth.ts` before it reads data, with data from `src/components/server-content.ts` and mapping in `view-models.ts`. `tests/session-checks.test.ts` fails for a page without a guard. Add a navigation entry in `app-shell.tsx` if needed, and a row to the [page table](ARCHITECTURE.md#pages) |
| New server action | `src/components/actions.ts`. Start with the `hasValidSession()` check and return `SESSION_EXPIRED` when it fails, then call a `src/lib/` service |
| New public path | `isPublicPath` in `src/proxy.ts`, which lets requests without a session cookie through. Everything else needs the cookie, except API requests with a bearer token, which routes validate. A public route must not return member data |
| New table or column | Add it to `SCHEMA_SQL` for new installs and as `ALTER TABLE … ADD COLUMN IF NOT EXISTS` in `MIGRATION_SQL` for existing ones (`src/lib/db.ts`). Update the `*_COLUMNS` lists and the row types in `src/lib/types.ts`. Never drop or rename a column in place |
| New environment variable | Read it on the server only. Add it to `.env.example`, the `app.environment` list in `docker-compose.yml`, [CONFIGURATION.md](CONFIGURATION.md#environment-variables), and `README.md` |
| New admin setting | An `app_settings` key and a service shaped like `src/lib/settings.ts`: environment defaults, saved values on top, an advisory lock on save, write-only secrets, and a browser-safe status. Add an admin route with `requireAdmin`, and a panel in `src/app/admin/page.tsx` |
| New OAuth provider | The `OAuthProvider` type, the endpoint, token, scope, and profile mapping in `src/lib/auth.ts`, `OAUTH_ENV` and `OAUTH_PROVIDERS` in `src/lib/oauth-settings.ts`, `OAUTH_PROVIDERS` in `src/lib/oauth-routes.ts`, the labels in `login-form.tsx` and `oauth-settings.tsx`, and a migration for the `user_identities.provider` check constraint |
| New YouTube field | The `part` list and `normalize*Resource` in `src/lib/youtube.ts`, the upsert in `src/lib/backups.ts` (keep `COALESCE`, so empty values never overwrite saved ones), and a column migration |

## UI conventions

- The interface follows YouTube's desktop design as described in the
  [design spec](superpowers/specs/2026-12-20-kewtube-design.md): a 56 px masthead, a 240 px guide
  that collapses to 72 px, Roboto or Arial, 16:9 thumbnails, and a two-column watch layout that
  stacks below 1000 px. No page may scroll horizontally.
- Styles live in `src/app/globals.css`. Colors and sizes are CSS variables in `:root`, with dark
  values under `prefers-color-scheme: dark`. Use `var(--foreground)`, `var(--muted)`,
  `var(--border)`, `var(--primary)`, and the other variables instead of literal colors, including in
  inline styles. Class names follow a block-and-element pattern (`media-progress__fill`).
- Components are server components by default. Add `"use client"` only for interactivity (forms,
  polling, the player). Client components call KewTube's `/api/*` routes or server actions and
  import only types from `src/lib/`.
- Error and empty states use `EmptyState` and the `notice` classes, so a failing query shows a
  message instead of breaking the page.

## Code rules

The rules for every change and review are in [AGENTS.md](../AGENTS.md#2-where-things-live): KISS
and YAGNI, one responsibility per file, dependencies pointing inward, one home per external system,
transactions for related writes, recorded failures, kept partial results, and secrets on the server.
The boundaries table in [ARCHITECTURE.md](ARCHITECTURE.md#boundaries) shows where each concern lives.

## Workflow

- Work happens on a branch from `main` in focused Conventional Commits
  ([AGENTS.md](../AGENTS.md#3-names-commits-and-versions)).
- A change is ready for review when [DEFINITION-OF-DONE.md](DEFINITION-OF-DONE.md) section 1 holds.
- The operator decides when to push, open or merge a pull request, and publish to
  `https://github.com/KewaiiGamer/KewTube`.
