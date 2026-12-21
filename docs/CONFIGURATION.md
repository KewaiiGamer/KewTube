# Configuration

KewTube reads configuration from two places:

- **The environment** (`.env` locally, the `app.environment` list in `docker-compose.yml` in Docker)
  holds what the server needs before it can open the database: the database URL, the YouTube
  credentials, the initial admin, and optional defaults for FilePot and the OAuth providers.
- **The admin dashboard** (`/admin`) holds the FilePot and OAuth provider settings. They are saved in
  the `app_settings` table and take priority over the environment defaults.

There is no other configuration file. Deployment steps are in [OPERATIONS.md](OPERATIONS.md).

## Environment variables

`next dev` and `next start` load `.env` from the repository root. In Docker, Compose reads `.env`
only to substitute `${VAR:-default}` in `docker-compose.yml`. **The container receives only the
variables listed under `app.environment`.** A variable that you add to `.env` alone does not reach
the app. Compose passes an unset variable as an empty string, and KewTube treats an empty value the
same as an unset one.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | `.env.example`: `postgresql://postgres:postgres@localhost:5432/kewtube`. Compose builds it from `POSTGRES_*` with host `db` | PostgreSQL connection. Required: without it, schema creation is skipped at startup and every query fails with `DATABASE_URL is required to connect to PostgreSQL` |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | `kewtube`, `postgres`, `postgres` (also when empty) | Compose only. They create the `db` service's database and build the app's `DATABASE_URL`. Set a strong password before the first start: PostgreSQL applies it only when it creates the `postgres_data` volume |
| `YOUTUBE_API_KEY` | empty | Server-side YouTube Data API v3 key ([YouTube API](#youtube-api)). Search and imports need it, or `YOUTUBE_OAUTH_ACCESS_TOKEN`. The watch and channel pages fall back to live YouTube data for unsaved items only when this key is set |
| `YOUTUBE_OAUTH_ACCESS_TOKEN` | empty | Optional channel-owner OAuth access token, sent with every YouTube request. It adds owner-only fields such as `dislikeCount` on the owner's videos. KewTube does not refresh it: replace it before it expires, or leave it empty |
| `YOUTUBE_COOKIES_FILE` | empty | Optional Netscape cookies file passed to `yt-dlp` when YouTube requires a bot check. Mount the file into the app container at the same path |
| `APP_URL` | `http://localhost:3000` | Public base URL for login and OAuth redirects and automatic OAuth callback URLs. With `https:` it makes the session cookie `Secure` |
| `GITHUB_TOKEN` | empty | Optional GitHub API token used by the Patch notes page to read the project's commit history without hitting anonymous rate limits |
| `GITHUB_REPOSITORY` | `KewaiiGamer/KewTube` | Optional `owner/repository` override used by Patch notes to read another fork's commit history |
| `COOKIE_SECURE` | empty | `true` or `false` overrides the `Secure` flag on the session and OAuth cookies. When empty, cookies are `Secure` when `APP_URL` is `https:`, or, with no `APP_URL`, when `NODE_ENV=production`. Set `false` only for a plain-HTTP deployment that does not use `APP_URL` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | empty | Initial administrator ([below](#initial-administrator)). There is no default account: nothing is seeded until both are set. The password needs at least 8 characters |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | empty | Environment defaults for Google sign-in ([OAuth providers](#oauth-providers)). Leave the redirect URI empty to follow `APP_URL` |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI` | empty | Environment defaults for Discord sign-in |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI` | empty | Environment defaults for GitHub sign-in |
| `FILEPOT_ENDPOINT`, `FILEPOT_BUCKET`, `FILEPOT_ACCESS_KEY`, `FILEPOT_SECRET_KEY` | empty | Environment defaults for FilePot ([FilePot S3](#filepot-s3)) |
| `FILEPOT_REGION` | `us-east-1` | S3 signing region |
| `FILEPOT_PATH_STYLE` | `true` | Path-style bucket addressing (`<endpoint>/<bucket>/<key>`). `0`, `false`, `no`, or `off` select virtual-hosted style |
| `MEDIA_DOWNLOAD_DIR` | the OS temporary directory; `/data/media` in Docker | Parent directory of the in-progress downloads. Each download gets its own `kewtube-media-XXXXXX` directory, which is removed after the upload. For host installs only: Compose always sets `/data/media` on the `app_data` volume |

The runtime image and Compose also set these variables. You do not normally change them:

| Variable | Value | Meaning |
| --- | --- | --- |
| `NODE_ENV` | `production` | Next.js production mode, which also makes cookies `Secure` when neither `COOKIE_SECURE` nor `APP_URL` decides |
| `PORT`, `HOSTNAME` | `3000`, `0.0.0.0` | Listen address of the standalone server inside the container |
| `NEXT_TELEMETRY_DISABLED` | `1` | Disables Next.js telemetry |
| `MEDIA_DOWNLOAD_DIR` | `/data/media` | Where `yt-dlp` downloads go before the upload, on the `app_data` volume |

Next.js sets `NEXT_RUNTIME` itself. `src/instrumentation.ts` reads it so that database
initialization runs only on the Node runtime. KewTube reads no `NEXT_PUBLIC_*` variable: Next.js
inlines such variables into every bundle at build time, so they cannot be changed at runtime.

## Admin dashboard settings

`/admin` is available to admins only. Each form saves one row in `app_settings` inside a transaction
with an advisory lock, so two admins saving at once cannot interleave. Secrets are write-only: the
API reports `hasSecretKey` or `hasClientSecret`, never the value, and leaving a secret field blank
keeps the saved secret.

### FilePot S3

Saved under the `filepot_s3` key.

| Field | Rule |
| --- | --- |
| Endpoint | `http://` or `https://` URL of the S3 API, for example `https://filepot.example.com` |
| Bucket | No whitespace. It must exist: KewTube does not create it |
| Region | No whitespace. Blank means `us-east-1` |
| Access key, secret key | Credentials with `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`, and `s3:ListBucket` (for `HeadBucket`) on the bucket |
| Path-style | On for most self-hosted S3 servers. Off for virtual-hosted buckets (`<bucket>.<endpoint>`) |

- **Precedence.** Saved values override the `FILEPOT_*` defaults field by field. The form always
  saves every field, so after the first save the dashboard values win.
- **Configured.** FilePot counts as configured when the endpoint, bucket, access key, and secret key
  are all set. Until then, media status is `not_configured` and the watch page plays the YouTube
  embed.
- **Test connection** sends `HeadBucket` with the form's values merged over the saved ones, without
  saving them, and shows the S3 error when it fails.
- **Objects** are stored as `videos/<videoId>/<videoId>.<ext>` (usually `.mp4`), with the content type
  set from the extension. PostgreSQL stores the key, size, and type, never the bytes.

### OAuth providers

Saved under the keys `oauth:google`, `oauth:discord`, and `oauth:github`. The login page shows a
button for every provider that has both a client ID and a client secret.

| Provider | Callback path | Scopes | Where to create the app |
| --- | --- | --- | --- |
| Google | `/api/auth/google/callback` | `openid email profile` | Google Cloud console: APIs & Services, Credentials, OAuth client ID, type *Web application*. Add the callback URL under *Authorized redirect URIs* |
| Discord | `/api/auth/discord/callback` | `identify email` | Discord Developer Portal: your application, OAuth2, *Redirects* |
| GitHub | `/api/auth/github/callback` | `read:user user:email` | GitHub: Settings, Developer settings, OAuth Apps, *Authorization callback URL* |

- **Callback URL.** By default the callback URL is automatic:
  `<APP_URL>/api/auth/<provider>/callback`, recomputed from the current `APP_URL` on every sign-in.
  An explicit redirect URI replaces it. That is either the dashboard's **Redirect URI** field or, for
  a provider that has not been saved in the dashboard, `<PROVIDER>_REDIRECT_URI`. Register exactly
  the URL in effect with the provider; the dashboard shows it under the field. For production, set
  `APP_URL` to the public `https://` URL.
- **Precedence.** For a provider without a saved row, the environment variables apply. Once the
  provider has been saved in the dashboard, **its environment variables are ignored**, including
  `<PROVIDER>_REDIRECT_URI`. A blank secret on the first save takes the secret from the
  environment.
- **Automatic redirect URI.** Leave the dashboard's **Redirect URI** field empty to follow `APP_URL`.
  The field shows only an explicit value, and its placeholder shows the automatic URL. A provider
  saved before this behavior existed may hold the URL that was in effect back then: clear the field
  and save to make it automatic.
- **Disabling.** Clear the client ID and save to disable a provider, even when `.env` still has
  values for it.
- **Account linking.** How a provider account is linked to a user (verified email only) is described
  in [ARCHITECTURE.md](ARCHITECTURE.md#authentication-and-sessions).

## Initial administrator

There is no default administrator. Every time the server starts, it upserts `ADMIN_EMAIL` as an
`admin` when both `ADMIN_EMAIL` and `ADMIN_PASSWORD` are set:

- The email is trimmed and lowercased. An invalid address stops database initialization with
  `ADMIN_EMAIL must be a valid email address`, and every database request then fails until you fix
  it.
- `ADMIN_PASSWORD` must have at least 8 characters and must not be `change-me-before-first-start`,
  the placeholder from older copies of `.env.example`. Otherwise nothing is seeded, and the log shows
  `KewTube initial administrator not seeded: …`. An admin that already exists keeps working.
- A new user gets `ADMIN_PASSWORD` as their password. **An existing password is never replaced**, so
  changing `ADMIN_PASSWORD` later has no effect on an account that has one. To reset it, see
  [OPERATIONS.md](OPERATIONS.md#accounts).
- The user is made `admin` again on every start, even if someone demoted them in the dashboard.
- Changing `ADMIN_EMAIL` adds a second admin. The previous admin keeps the role.

## YouTube API

1. In the Google Cloud console, create a project, enable **YouTube Data API v3**, and create an API
   key. Restrict the key to that API.
2. Set `YOUTUBE_API_KEY` and restart.

The default quota is 10,000 units a day. `search.list` costs 100 units per page, and each `list`
call that KewTube uses for videos, channels, playlist items, and comments costs 1 unit. Live search
is therefore the expensive operation. A channel import costs roughly one unit per 50 videos for the
uploads and the details, plus at least one unit per video for its comments. When the quota runs out,
search answers `500` with YouTube's message. An import in progress keeps what it already saved and
ends `partial`, or `failed` when nothing was saved.

YouTube API-key access sees only public data. Private, members-only, or owner-only fields, and comments on
videos with comments disabled, are missing from the backup.

## KewTube API keys

KewTube API keys are user credentials for programmatic access, separate from the server-side
`YOUTUBE_API_KEY` used to call YouTube. Members create and revoke them at `/api-keys`; there is no
environment variable for them. The raw token is returned once at creation, and PostgreSQL stores only
its SHA-256 hash, a display prefix, the owning user, and lifecycle timestamps. Send the token as
`Authorization: Bearer <key>` to member API routes. Keys inherit the owning user's role and are
revoked when that user is deleted. The `/api-keys` page and `/api/api-keys` management routes require
a session cookie, so a bearer key cannot manage other keys.

`POST /api/videos` and `POST /api/channels` finish their backups before returning a `jobId`.
`GET /api/jobs/<id>` retrieves the finished job's status and error; media progress is polled through
`GET /api/videos/<id>/media` and `GET /api/downloads`.

## Where data is stored

| Data | Stored in |
| --- | --- |
| Users, identities, sessions, API keys | PostgreSQL (`api_keys` stores hashes, not raw tokens) |
| Channels, videos, comments, raw API JSON, backup jobs | PostgreSQL |
| Media status and download progress | PostgreSQL (`videos.media_*`) |
| FilePot and OAuth settings, including their secrets | PostgreSQL (`app_settings`) |
| Media files | The FilePot bucket, under `videos/` |
| Downloads in progress | `MEDIA_DOWNLOAD_DIR` (`/data/media` on the `app_data` volume in Docker). Removed after each download |
| Secrets for the first start | `.env` (never committed) |
