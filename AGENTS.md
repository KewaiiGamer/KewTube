# AGENTS.md — rules for AI assistants and contributors

KewTube is a self-hosted YouTube backup viewer. Signed-in members search YouTube, import channels and
videos by URL, and watch saved backups in a YouTube-style interface. Metadata, comments, and replies
live in PostgreSQL. Media downloaded with `yt-dlp` lives in FilePot, an external S3-compatible object
store. This file says how an assistant works in this repository. Write code, docs, commit messages,
and pull requests in American English, and answer the operator in their language.

## 1. Rule precedence

1. **Operator decisions**: what the operator decided in the current conversation or recorded on a
   GitHub issue or pull request. Before you act on a request that contradicts an earlier decision,
   point out the conflict and say where the decision was made.
2. **[`docs/DEFINITION-OF-DONE.md`](docs/DEFINITION-OF-DONE.md) and the code rules in section 2.**
   They apply to every change and every review.
3. **Backup integrity and secret boundaries.** A failed or partial import never erases records that
   were saved before it. Secrets never reach browser code, logs, or Git, except an API key's one-time
   creation response and owner display. Media bytes never go into Git or PostgreSQL.
4. **The approved design**: the spec in
   [`docs/superpowers/specs/`](docs/superpowers/specs/2026-12-20-kewtube-design.md) and the plan in
   [`docs/superpowers/plans/`](docs/superpowers/plans/2026-12-20-kewtube-implementation.md).
5. **Reference docs** in [`docs/`](docs/README.md), then `README.md` and `.env.example`. When they
   disagree with items 1–4, fix the docs, never the other way round.

When you are unsure about a rule, search `docs/` before answering. Do not invent rules or "best
practices" that these sources do not ask for.

## 2. Where things live

| Path | What | Rules |
| --- | --- | --- |
| `src/app/` | Next.js App Router pages (`**/page.tsx`), the root layout, and API route handlers (`api/**/route.ts`) | A route validates input, calls a service function, and shapes the response. A protected page calls `requirePageUser` or `requirePageAdmin` before it reads data. See the route and page tables in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#api-routes) |
| `src/components/` | React UI (app shell, cards, player, forms, admin panels), server actions (`actions.ts`), and server read models (`server-content.ts`, `view-models.ts`) | Every server action validates the session first. Client components (`"use client"`) call only KewTube's own `/api/*` routes or server actions, and import only types from `src/lib/` |
| `src/lib/` | Server services: PostgreSQL (`db.ts`), sessions, users, and API keys, OAuth, the YouTube client, backups, FilePot settings, and media | Services own synchronization and persistence. Modules that read secrets import `server-only` |
| `src/proxy.ts` | The Next.js proxy: sends requests without a session cookie to `/login` and allows bearer-token API requests through for route-level validation (or returns `401` for `/api/*`) | An optimistic check only, never the authorization boundary. Keep it free of database and auth imports |
| `src/instrumentation.ts` | Creates the schema and seeds the initial admin when the Node server starts | |
| `tests/` | Vitest unit and route tests (`*.test.ts`) | Every behavior change has a test that fails without it |
| `docs/` | Reference and team docs, one topic per file. `docs/superpowers/` holds the approved design and plan | Part of every change (section 5) |
| `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `.env.example` | Deployment | Every value comes from `.env`, with a safe default in Compose |
| `.env`, `node_modules/`, `.next/`, media files, database dumps | Local state and secrets | Never committed |

### Code rules (these override any other implementation habit)

- **KISS, then YAGNI.** One file has one responsibility. Do not add an abstraction before the second
  real duplication. `src/lib/youtube.ts` and `src/lib/backups.ts` are already large: put a new
  concern in a new file instead of growing them.
- **Dependencies point inward.** Pages, server actions, and route handlers call `src/lib/` services.
  Services call `src/lib/db.ts`. `src/lib/` never imports from `src/app/` or `src/components/`.
- **One home per external system.** SQL goes through `query` or `withTransaction` from
  `src/lib/db.ts`, always with `$n` parameters. It lives in `src/lib/` services and in the read
  models of `src/components/server-content.ts`. YouTube Data API calls belong only in
  `src/lib/youtube.ts`, and OAuth provider calls only in `src/lib/auth.ts`. S3 calls and the
  `yt-dlp` process belong only in `src/lib/media.ts`.
- **Transactions for related writes.** A channel, its video placeholders, and a settings row with
  its advisory lock are written in one `withTransaction` call.
- **Record failures; do not hide them.** A caught error ends up somewhere a person can see it: on the
  backup job, on the video's sync or media status, in the JSON response, or in the server log. A
  `catch` that ignores an error is allowed only for best-effort work, and a comment must say why
  (for example, removing a temporary download directory).
- **Keep partial results.** A failure in one video, comment page, or media download is reported as an
  issue in the backup result. Records that succeeded stay saved.
- **Validate the session where the data is read.** The proxy only checks that a session cookie
  exists. Pages call `requirePageUser` or `requirePageAdmin` (`src/lib/page-auth.ts`), server actions
  and member API routes call `requireUser`, and admin routes call `requireAdmin`, before any data
  access.
- **Secrets stay on the server, except one-time API-key display.** `YOUTUBE_API_KEY`,
  `YOUTUBE_OAUTH_ACCESS_TOKEN`, OAuth client secrets, FilePot keys, database credentials, password
  hashes, session tokens, and `GITHUB_TOKEN` never appear in a client component, an API response, or a log line. An
  API key's raw token is returned once at creation and displayed to its owner; only its hash is
  persisted. Status endpoints report only whether a secret is set (`hasSecretKey`, `hasClientSecret`).
- **No hard-coded identities or secrets.** Configuration comes from environment variables or from
  the admin dashboard ([`docs/CONFIGURATION.md`](docs/CONFIGURATION.md)).

## 3. Names, commits, and versions

- Files: `kebab-case.ts` and `kebab-case.tsx` modules and components (`video-card.tsx`,
  `oauth-settings.ts`), `PascalCase` React component names inside them, and the Next.js special file
  names (`page.tsx`, `layout.tsx`, `route.ts`). Docs in `docs/` are `UPPERCASE.md`.
- Use one name per concept, and reuse the vocabulary of the code and the docs: *backup*, *import*,
  *refresh* or *sync*, *saved* versus *live*, *media status*, *member*, *admin*, *FilePot*.
- Commits follow Conventional Commits (`feat: …`, `fix: …`, `docs: …`, `chore: …`), with one logical
  change per commit. The title says what changed. A body, when needed, is a short list and does not
  narrate the session. End the message with the attribution trailer that your session context
  provides.
- The version is `0.1.0` in `package.json`. There are no tags or releases. Create them only on
  request (section 7).

## 4. Facts

- Repository: `https://github.com/KewaiiGamer/KewTube`, owned by `KewaiiGamer`, who is also the
  operator. `main` is the default and published branch. The `origin` remote uses SSH.
- Stack: Node.js 22 or newer, Next.js 16 App Router with `output: "standalone"`, React 19, strict
  TypeScript 5, `pg` 8, `@aws-sdk/client-s3`, `bcryptjs`, and Vitest 4. The runtime image is
  `node:22-bookworm-slim` plus Python 3, `yt-dlp` (installed with pip at build time), and FFmpeg.
- Data: PostgreSQL 16 (the Compose service `db`). The schema is created and migrated in place when
  the server starts. Media goes to a FilePot bucket outside the Compose stack, under
  `videos/<videoId>/<file>`.
- External services: YouTube Data API v3 (a key with a daily quota), the Google, Discord, and GitHub
  OAuth apps, and FilePot.
- Accounts: `admin` and `member` roles. Anyone who can reach the app can register as a member at
  `/register` or by signing in with a configured OAuth provider.
- API keys: Members can create and revoke per-user bearer tokens at `/api-keys`. Raw tokens are
  shown once; only SHA-256 hashes are stored. API keys authenticate as the owning user and inherit
  their role. Key management requires a session cookie; bearer keys cannot manage other keys.
- Notifications: Signed-in members see a navbar history combining backup jobs and stored events at
  `/patch-notes`, plus an `/activity` log with day/month metric graphs. Comments missing from a
  complete YouTube sync are marked deleted and shown with a ghost icon.
- GitHub token: stored at `/home/t3/.config/kewtube/github_token` with owner-only permissions, or
  provided through an environment variable. Never print, log, or commit it.

## 5. Keep references up to date

When a change adds, renames, or removes a page, API route, environment variable, admin setting,
database table or column, npm script, or deployment step, update all of the following in the same
change:

1. The doc that describes it in `docs/`. Route and page tables are in `ARCHITECTURE.md`, variables
   and settings in `CONFIGURATION.md`, and deployment and troubleshooting in `OPERATIONS.md`. A new
   doc also gets a line in `docs/README.md`.
2. `README.md`, when it lists the item (requirements, configuration, deployment, verification).
3. For a variable: `.env.example` and the `app.environment` list in `docker-compose.yml`. The
   container receives only the variables listed there.
4. The design spec in `docs/superpowers/specs/`, when the change departs from the approved design.
5. This file, when a fact or rule here changes.

Before you hand work over, check that every link you touched opens, and use `grep` to confirm that
no old spelling of a renamed thing is left.

## 6. Git, checks, and tools

- Work on a branch from `main`. Commit when the operator asks or the task says to. Push, open a pull
  request, or merge only on request. Never force-push a shared branch or rewrite published commits.
- Run the checks before asking for review:

  ```sh
  npm test
  npm run typecheck
  npm run build
  docker compose config   # when Docker Compose is available
  ```

  GitHub Actions runs these checks and a Docker image build on pull requests and pushes to `main`
  (`.github/workflows/ci.yml`). Paste local results, with counts, into the pull request or the hand-over.
- These checks do not exercise PostgreSQL, FilePot, `yt-dlp`, OAuth providers, or the real YouTube
  API. When you change one of those paths, try it on a running instance
  ([`docs/OPERATIONS.md`](docs/OPERATIONS.md)) or state explicitly that it was not verified. Never
  claim that an integration check passed when it did not run.
- Use `gh` for GitHub. Tokens come from the environment or a file in the user's home directory. Never
  print, log, or commit them.

## 7. Never without an explicit request

- Push, open or merge a pull request, delete a branch, or create a release or tag.
- Change repository, organization, or branch-protection settings.
- Send traffic to a production instance, its database, or its FilePot bucket.
- Spend YouTube API quota in bulk, for example with channel imports or scripted searches.
- Delete saved backups, users, or Docker volumes (`docker compose down -v`).
- Publish anything outside this repository that contains secrets, private data, or third-party
  content.
- Commit `.env`, tokens, media files, database dumps, or other local state.

## 8. No noise

Git keeps every version, so:

- **One file per artifact.** Edit the existing file. Do not create copies, `-v2`, `-old`, or
  `backup/` folders. Recover old content with `git log` and `git show`.
- **No status documents.** Do not commit progress reports, hand-overs, validation notes, or
  verification screenshots unless someone asks for them. `docs/superpowers/` holds the approved
  design and plan only.
- **Replace, do not layer.** When something changes, rewrite the old text. Do not add "update of
  <date>" sections.
- **Write for the final reader.** A doc says what is true. It does not describe the conversation
  with an assistant or what the assistant did.
- Before you finish, reread what you wrote and cut anything that would not help a teammate a month
  from now.

## 9. Implementing a code task

- **One request at a time.** Read the goal and any recorded decisions. Do not add features or
  refactors outside the task.
- **Start from what exists.** Find the closest existing feature and follow its shape. Read the docs
  for the part you touch: [`ARCHITECTURE.md`](docs/ARCHITECTURE.md) and
  [`CONFIGURATION.md`](docs/CONFIGURATION.md).
- **Explain the path before a large change.** Write a short plan in plain words that covers the
  request, the rules, the data, and the files, using the names that appear in the code. Put it in
  the conversation or the pull request, not in a new file.
- **Respect the layers** (section 2). Routes and actions call services. Services hold the rules and
  the SQL. `db.ts` owns the connection pool and the schema.
- **Comment the why**, not each line.
- **Justify complexity.** Add a dependency, interface, or layer only for a concrete need of the task.
- **Test the behavior,** including the cases that protect data and access: a partial import keeps
  earlier rows, an unconfigured FilePot falls back to the YouTube embed, a member gets `403` on admin
  routes, and an unauthenticated request gets `401`.
- **Confirm with executable checks** (section 6). Keep what you ran separate from what still needs
  verification on a running instance.
