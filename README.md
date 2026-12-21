# KewTube

KewTube is a self-hosted YouTube backup viewer built with Next.js, PostgreSQL, yt-dlp, FFmpeg, and FilePot S3-compatible object storage. It saves channel and video metadata, comments, and replies in PostgreSQL; downloaded media is stored in FilePot rather than in Git or PostgreSQL.

## Requirements

- Node.js 22 or newer and npm for local development
- PostgreSQL 16 or newer
- Python 3 with `yt-dlp`, and FFmpeg, for media downloads
- Docker with the Compose plugin for the containerized deployment
- A YouTube Data API v3 key for live search and imports

## Local setup

1. Create a PostgreSQL database and copy the environment template:

   ```sh
   createdb kewtube
   cp .env.example .env
   ```

2. Edit `.env`. At minimum, set `YOUTUBE_API_KEY`, `ADMIN_EMAIL`, and a strong `ADMIN_PASSWORD` (at least 8 characters), and update `DATABASE_URL` if your local database differs from the example. There is no default administrator: the account is seeded at startup only when both values are set, and changing `ADMIN_PASSWORD` later does not replace an existing password hash.

3. Install dependencies and start the development server:

   ```sh
   npm ci
   npm run dev
   ```

   Open <http://localhost:3000>. The database schema is created idempotently when the application first initializes its database connection.

For media downloads, install `yt-dlp` (for example, `python3 -m pip install --user yt-dlp`) and FFmpeg using your operating system's package manager. Metadata backups can still be saved when media download or FilePot is unavailable.

If YouTube asks you to confirm that you are not a bot, export your YouTube cookies to a Netscape-format file and set `YOUTUBE_COOKIES_FILE` to its path. In Docker Compose, mount that file into the app container at the same path. FilePot S3 errors now include the HTTP status and raw response body to make HTML error pages easier to diagnose.

KewTube also requires a valid member login for downloads and synchronization APIs. When a member signs in with Google, KewTube stores the OAuth access token server-side and uses it to resolve YouTube player URLs without manually storing YouTube cookies. The cookie-file path remains a fallback for accounts without a valid Google token.

## Configuration

`.env` is ignored by Git. Keep YouTube, OAuth, database, administrator, and FilePot secrets server-side.

| Setting | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection used by local development. Compose derives its app connection from `POSTGRES_DB`, `POSTGRES_USER`, and `POSTGRES_PASSWORD`. |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Database and credentials for the Compose PostgreSQL service. Empty values fall back to `kewtube`, `postgres`, and `postgres`; set a strong password before the first start. |
| `YOUTUBE_API_KEY` | Server-side YouTube Data API v3 key. Enable the API and monitor quota in Google Cloud. |
| `YOUTUBE_OAUTH_ACCESS_TOKEN` | Optional owner OAuth access token for owner-only YouTube fields such as dislike counts. Public API-key responses keep hidden dislikes as `null`. |
| `YOUTUBE_COOKIES_FILE` | Optional path to a Netscape cookies file used when YouTube requires a bot check. Mount the file into the app container at the same path. |
| `APP_URL` | Public application URL. Login and OAuth callback redirects follow it, and an `https:` URL makes session cookies `Secure`. |
| `GITHUB_TOKEN` | Optional GitHub API token used by Patch notes to read project history without anonymous rate limits. |
| `GITHUB_REPOSITORY` | Optional `owner/repository` override for Patch notes; defaults to `KewaiiGamer/KewTube`. |
| `COOKIE_SECURE` | Optional `true` or `false` override for the `Secure` cookie flag. Empty means automatic. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Initial administrator credentials. Empty by default; nothing is seeded until both are set. The password needs at least 8 characters. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Optional Google OAuth2 configuration. Leave the redirect URI empty to follow `APP_URL`. |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI` | Optional Discord OAuth2 configuration. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI` | Optional GitHub OAuth2 configuration. |
| `FILEPOT_ENDPOINT`, `FILEPOT_BUCKET`, `FILEPOT_REGION`, `FILEPOT_ACCESS_KEY`, `FILEPOT_SECRET_KEY`, `FILEPOT_PATH_STYLE` | Optional environment defaults for FilePot S3 settings. |
| `MEDIA_DOWNLOAD_DIR` | Directory for in-progress `yt-dlp` downloads. Defaults to the system temporary directory; Compose sets `/data/media`. |

For each enabled OAuth provider, register the corresponding callback URL with the provider. By default it is `<APP_URL>/api/auth/<provider>/callback` and follows `APP_URL`; set a provider-specific `*_REDIRECT_URI` only when the callback must differ.

OAuth providers can also be configured at `/admin`. Values saved in the admin dashboard take priority over environment variables; leave the dashboard's redirect URI empty to keep following `APP_URL`. Public member registration is available at `/register`, and media download progress is available at `/downloads` and on each saved video's watch page.

### API keys

Signed-in members can open `/api-keys` to create, copy, list, and revoke API keys. The full token is
shown only when the key is created; KewTube stores its SHA-256 hash. Send the token to bearer-enabled
member API routes as `Authorization: Bearer <key>`. API keys act as the owning user and use the same
permissions and saved data as a signed-in session. The `/api-keys` page and `/api/api-keys` management routes
require the session cookie; a bearer key cannot create, list, or revoke keys.

For example, request a video sync and media download. `POST /api/videos` finishes the backup before
returning a `jobId`. `GET /api/jobs/<id>` retrieves that finished job's status and error; media
progress is polled separately through the media/download endpoints:

```sh
curl -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://youtu.be/VIDEO_ID","downloadMedia":true}' \
  http://localhost:3000/api/videos

curl -H "Authorization: Bearer YOUR_API_KEY" http://localhost:3000/api/jobs/JOB_ID
curl -H "Authorization: Bearer YOUR_API_KEY" http://localhost:3000/api/videos/VIDEO_ID/media
```

Channel syncs use `POST /api/channels` with `url` or `channelId`; set `downloadMedia` to `true` to
download channel videos. `POST /api/channels` also finishes the backup before returning a `jobId`.
`GET /api/downloads` lists media progress and errors, while video responses include sync and media
errors. Backup results include an `errors` array and a `jobId`.

### FilePot from the admin dashboard

FilePot is configured through `/admin` after signing in as an administrator. Enter the S3 endpoint, bucket, region, access key, secret key, and path-style option, then save and test the connection. Environment variables provide optional defaults, while dashboard values are stored server-side in PostgreSQL. The FilePot service itself is external to this Compose stack.

When FilePot is not configured or a media operation fails, KewTube records the media status and retains the saved metadata and comments. The watch page can use its YouTube embed fallback instead of a broken local player.

## Docker Compose deployment

1. Copy and edit the environment file:

   ```sh
   cp .env.example .env
   ```

   Set at least `YOUTUBE_API_KEY`, `ADMIN_EMAIL`, a strong `ADMIN_PASSWORD`, and a strong `POSTGRES_PASSWORD`. Set `APP_URL` to the public URL of the app.

2. Build and start the app and PostgreSQL services:

   ```sh
   docker compose up --build -d
   docker compose ps
   ```

   The app listens on <http://localhost:3000>. Compose waits for PostgreSQL's `pg_isready` health check before starting the app. The app also has a health check against `/api/health`.

3. Inspect logs or stop the stack:

   ```sh
   docker compose logs -f app
   docker compose down
   ```

The named `app_data` volume holds the in-progress download directory `/data/media`, and `postgres_data` persists PostgreSQL data. `docker compose down` does not delete these volumes. To deliberately remove both data volumes, use `docker compose down -v` and confirm that you no longer need the saved backups.

To rebuild after application changes, run `docker compose up --build -d` again. For a production deployment, put the app behind an HTTPS reverse proxy, set `APP_URL` to the public `https://` URL, and register the new callback URLs with the OAuth providers.

## Backup and media behavior

- YouTube search is live discovery; explicit imports and saves create durable PostgreSQL backups.
- Channel imports use the uploads playlist, follow pagination, and deduplicate video IDs. Metadata and comments are upserted so refreshes preserve previously successful records.
- API, quota, comment, and media failures can produce a partial import without erasing existing data.
- `yt-dlp` downloads media with progress reporting and FFmpeg supports format merging/conversion. Successfully downloaded files are uploaded to FilePot under video-specific object keys; PostgreSQL stores object references, progress, and media status, not media bytes.
- The `/downloads` page provides **Retry download** for failed, unconfigured, and queued items. `POST /api/videos/<id>/media` retries only the media operation and preserves metadata and comments.
- Saved channel cards include downloaded, saved, and not-saved counters with pagination, and saved video cards show new-comment notifications.
- Channel video cards show media status and a **Request syncing** action. The downloads page supports **Retry all** without resetting scroll position.
- The navbar includes a notification bell and a top-left **Patch notes** link to `/patch-notes`, with merged pull request titles and bodies, non-PR commit notes, older changelog entries, and screenshots for relevant features. Comments deleted on YouTube are labeled with a ghost icon.
- The left navigation includes **Activity** (accessible title “Activity log”) at `/activity` with recent activity entries and day/month graphs for new likes, comments, and subscribers.
- Large media files should not be committed to Git. Ensure the FilePot bucket has sufficient capacity and appropriate access credentials.

## Verification

Run the available checks before publishing:

```sh
npm test
npm run typecheck
npm run build
docker compose config
```

Docker Compose configuration validation requires Docker Compose; the other commands require the local Node dependencies. GitHub Actions runs the same checks and a Docker image build on pull requests and pushes to `main` (`.github/workflows/ci.yml`).

## GitHub publication

The project is intended for <https://github.com/KewaiiGamer/KewTube>. After committing the changes and authenticating with the available GitHub credentials, publish the branch with:

```sh
git remote add origin https://github.com/KewaiiGamer/KewTube.git  # omit if origin exists
git push -u origin main
```

Use the appropriate branch name if publishing a feature branch instead of `main`. Do not commit `.env` or other files containing credentials.
