# Operations

This page covers running KewTube on a server, keeping its data safe, handling media downloads and
accounts, upgrading, and fixing common problems. Every variable is described in
[CONFIGURATION.md](CONFIGURATION.md).

## Running with Docker Compose

```sh
git clone git@github.com:KewaiiGamer/KewTube.git && cd KewTube
cp .env.example .env
# Edit .env: YOUTUBE_API_KEY, APP_URL, ADMIN_EMAIL, ADMIN_PASSWORD (8 characters or more), and
# POSTGRES_PASSWORD=<strong password> (for example from `openssl rand -hex 24`).
docker compose up --build -d
docker compose ps
docker compose logs -f app
```

The app listens on port 3000 on every interface of the host.

| Service | What it runs |
| --- | --- |
| `db` | `postgres:16-alpine` with its data on the `postgres_data` volume. A `pg_isready` health check runs every 5 s. Its port is not published to the host |
| `app` | The image built from `Dockerfile`. It starts after `db` is healthy and publishes port `3000`. The `app_data` volume is mounted at `/data`. A health check calls `GET /api/health` every 10 s. The restart policy is `unless-stopped` |

The image is a multi-stage build on `node:22-bookworm-slim`. It runs `npm ci` and then `next build`
with standalone output. The runtime stage adds FFmpeg, Python 3, and `yt-dlp` (from pip) and runs
`node server.js` as the unprivileged `node` user. FilePot is not part of the stack: it is an
existing S3-compatible service that the app reaches by URL.

### First setup

1. Open `APP_URL` and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`. If the sign-in fails, look
   for `KewTube initial administrator not seeded` in `docker compose logs app`
   ([Troubleshooting](#troubleshooting)).
2. Open **Admin** (`/admin`), then **FilePot**: enter the endpoint, bucket, region, access key,
   secret key, and path-style setting. Select **Test connection**, then **Save**. Field rules are in
   [CONFIGURATION.md](CONFIGURATION.md#filepot-s3).
3. Optional: under **OAuth providers**, register the callback URL with Google, Discord, or GitHub,
   then paste the client ID and secret and save. The provider's button appears on `/login`
   ([CONFIGURATION.md](CONFIGURATION.md#oauth-providers)).
4. Create accounts under **Users**, or let people register at `/register`
   ([Registration](#registration)).
5. Check that it works: paste a video URL into the import dialog in the masthead, then follow the
   download on **Downloads** (`/downloads`) or on the video's watch page.
6. Optional: open `/api-keys` to create a key for programmatic syncs and downloads. Copy the full
   token once and send it as `Authorization: Bearer <key>`; see [API keys](../README.md#api-keys).

### Volumes

| Volume | Mounted at | Holds |
| --- | --- | --- |
| `postgres_data` | `/var/lib/postgresql/data` in `db` | Everything KewTube saves except media |
| `app_data` | `/data` in `app` | `/data/media` (`MEDIA_DOWNLOAD_DIR`), the space for downloads in progress |

`docker compose down` keeps both volumes. `docker compose down -v` **deletes the database**. Media
files stay in FilePot, but nothing in KewTube points to them any more.

## Backups

The database holds every backup record, user, session, API key, and setting, including the FilePot
and OAuth secrets. API-key rows contain hashes rather than raw tokens. Treat the dump as a secret.

```sh
# Dump (use your POSTGRES_USER and POSTGRES_DB)
docker compose exec -T db pg_dump -U postgres -d kewtube --format=custom > kewtube-$(date +%F).dump

# Restore into the running stack
docker compose stop app
docker compose exec -T db pg_restore -U postgres -d kewtube --clean --if-exists < kewtube-2026-12-20.dump
docker compose start app
```

Back up the FilePot bucket (objects under `videos/`) with the storage's own replication or backup
tools. Also keep a copy of `.env`.

## Reverse proxy and HTTPS

Put KewTube behind a TLS-terminating proxy, and then:

1. Set `APP_URL=https://tube.example.com` and run `docker compose up -d`. Session cookies become
   `Secure`, and the automatic OAuth callbacks switch to the public URL.
2. Register the new callback URL with every OAuth provider. A provider with an explicit redirect URI
   (in the dashboard, or `<PROVIDER>_REDIRECT_URI` in `.env`) keeps that URL: update it or clear it
   so that it follows `APP_URL` ([CONFIGURATION.md](CONFIGURATION.md#oauth-providers)).
3. Give the proxy a long read timeout. Saving a video waits for `yt-dlp` and the FilePot upload
   before the request returns.
4. Keep port 3000 away from the internet: firewall it, or bind the published port to
   `127.0.0.1:3000:3000` in `docker-compose.yml`.

An nginx example:

```nginx
server {
  listen 443 ssl;
  server_name tube.example.com;
  # ssl_certificate and ssl_certificate_key …

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 1h;
  }
}
```

nginx forwards the `Range` header by default, which seeking in the local player needs.

## Media downloads

How a download works step by step is described in
[ARCHITECTURE.md](ARCHITECTURE.md#media-download-and-progress). This table shows which actions
download media:

| Action | Downloads media |
| --- | --- |
| Importing a video URL from the masthead, or **Save** on a search result or an unsaved watch page | Yes |
| `POST /api/videos`, `POST /api/videos/<id>` | Yes, unless the body has `"downloadMedia": false` |
| Importing a channel URL from the masthead, **Sync all**, `POST /api/channels` | No, unless the API body has `"downloadMedia": true` |
| Opening the watch page of a saved video whose media is `not_configured` while FilePot is configured | Yes, in the background after the page renders |

- **Following progress.** **Downloads** lists every video with its media status, percentage, and
  the last `yt-dlp` progress line. The watch page of a saved video shows the same bar.
- **Disk.** Each download goes to `/data/media/kewtube-media-XXXXXX` and is removed after the upload,
  whether it succeeded or not. Leave room for about twice the largest video, because the separate
  streams and the merged file exist at the same time. Leftovers from a crash can be removed while no
  download is running:
  `docker compose exec app sh -c 'rm -rf /data/media/kewtube-media-*'`.
- **Retrying.** Failed downloads, and downloads interrupted by a restart (left as `pending` or
  `downloading`), are not retried automatically. The **Downloads** page shows **Retry download** for
  `failed`, `not_configured`, and `pending` items. It calls `POST /api/videos/<id>/media`, which
  retries only the media operation and preserves metadata and comments. **Retry all** processes every
  retryable item sequentially, shows completed/total progress, and stops the remaining queue if the
  page is left. Polling preserves the current scroll position. You can also refresh
  the video while signed in. For example, run this from the browser console on any KewTube page:

  ```js
  await fetch("/api/videos/<videoId>", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ downloadMedia: true }),
  }).then((response) => response.json());
  ```

  This also refreshes the video's metadata and comments.
- **Updating `yt-dlp`.** YouTube changes often break old `yt-dlp` releases. The image installs the
  latest release when it is built, so rebuild without the cache to update:

  ```sh
  docker compose build --no-cache app
  docker compose up -d
  docker compose exec app yt-dlp --version
  ```

## Accounts

Run SQL with `docker compose exec db psql -U postgres -d kewtube`.

- **Roles.** Admins create users and switch roles between `admin` and `member` at `/admin`. The last
  admin cannot be demoted. The `ADMIN_EMAIL` account is made admin again on every start.
- **Reset the admin password.** `ADMIN_PASSWORD` is applied only to an account without a password.
  To reset the password, clear it and restart so that the seed sets it again. Do this also for an
  admin created with `change-me-before-first-start`, the placeholder that older copies of
  `.env.example` used:

  ```sh
  # Optionally set a new ADMIN_PASSWORD in .env first. Use your ADMIN_EMAIL below.
  docker compose exec db psql -U postgres -d kewtube \
    -c "UPDATE users SET password_hash = NULL WHERE email = 'admin@example.com';"
  docker compose up -d --force-recreate app
  ```

- **Remove a user.** There is no button for this. Run
  `DELETE FROM users WHERE email = 'user@example.com';`, which also removes the user's sessions,
  linked OAuth identities, and API keys. Do not remove the last admin.
- **Sessions.** Sessions last 30 days. Expired rows are not purged automatically. To remove them,
  run `DELETE FROM sessions WHERE expires_at < NOW();`. To sign everyone out, run
  `DELETE FROM sessions;`.

### Registration

Registration is always open. Anyone who can reach the app can create a member account at
`/register`, and any account at a configured OAuth provider becomes a member on its first sign-in.
Members can search, import, save, refresh, and delete backups. For a private instance:

- restrict who can reach the app (VPN, firewall, or proxy authentication), or
- block `/register` and `/api/auth/register` at the proxy, and leave the OAuth providers
  unconfigured, or configure only providers whose accounts you control.

## Health and logs

- `docker compose ps` shows the health of both services. `GET /api/health` is a liveness check
  only and does not query the database. To check the database, run
  `docker compose exec db pg_isready -U postgres -d kewtube`.
- `docker compose logs -f app` shows the server log. These messages are useful to search for:

| Message | Meaning |
| --- | --- |
| `KewTube database initialization failed` | Schema creation or the admin seed failed at startup. The error follows |
| `KewTube initial administrator not seeded: …` | `ADMIN_PASSWORD` is shorter than 8 characters or is the example placeholder. Nothing else is affected |
| `OAuth <provider> callback failed` | The token exchange, the profile request, or account linking failed. The user sees `oauth_failed` |
| `FilePot settings request failed`, `User management request failed` | An unexpected error in the admin dashboard API |
| `Unable to retry media download for <id>` | The background download started from the watch page threw an error |

## Upgrades

```sh
git pull
docker compose up --build -d
docker compose logs -f app
```

On startup, the server creates missing tables and adds missing columns
(`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`). Migrations are additive only, so older
code keeps working with a newer schema if you need to roll back. Dump the database before you
upgrade.

Compare your `.env` with `.env.example` after an upgrade. `.env.example` no longer ships a default
administrator: if your admin was created with `change-me-before-first-start`,
[reset its password](#accounts).

## Host install (no Docker)

Requirements: Node.js 22 or newer, PostgreSQL 16 or newer, and Python 3 with `yt-dlp` and FFmpeg on
the `PATH` of the user that runs the server.

```sh
npm ci
npm run build
cp -r .next/static .next/standalone/.next/static
[ -d public ] && cp -r public .next/standalone/public
cd .next/standalone && node server.js
```

Provide the variables through the service manager, for example with systemd:

```ini
[Service]
User=kewtube
WorkingDirectory=/opt/kewtube/.next/standalone
EnvironmentFile=/opt/kewtube/.env
Environment=NODE_ENV=production PORT=3000 HOSTNAME=127.0.0.1
ExecStart=/usr/bin/node server.js
Restart=on-failure
```

Downloads go to the system temporary directory unless `MEDIA_DOWNLOAD_DIR` names another
directory, which the server user must be able to create and write.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Every page redirects to `/login`, or signing in loops | The session cookie is `Secure` but the site is opened over plain HTTP (for example, `APP_URL` is `https:` but you used `http://host:3000`, or `COOKIE_SECURE=true`). Open the app at `APP_URL`, or set `APP_URL` to the URL you actually use and run `docker compose up -d` |
| Logout or protected-page redirects use `0.0.0.0` | `APP_URL` is not set to the public application URL, or the request host is the container's `0.0.0.0`. Set `APP_URL` and restart the app |
| API requests return `401` with a key | The key is revoked, its user was deleted, or the request does not use `Authorization: Bearer <key>` |
| The admin password does not work after you changed `ADMIN_PASSWORD` | An existing password is never replaced. See [Reset the admin password](#accounts) |
| Signing in as `ADMIN_EMAIL` fails on a new install | Both `ADMIN_EMAIL` and `ADMIN_PASSWORD` must be set, and the log shows `KewTube initial administrator not seeded` when the password is too short or is the example placeholder. Fix `.env` and run `docker compose up -d` |
| A page or action says the session expired, or sends you to `/login` although you were signed in | The session expired, was deleted, or the cookie does not match a session. Sign in again |
| Every request fails with `DATABASE_URL is required to connect to PostgreSQL` | `DATABASE_URL` is missing (host install) |
| Log shows `ADMIN_EMAIL must be a valid email address` | Fix `ADMIN_EMAIL` and restart. Until then, every database request fails |
| An OAuth button is missing on `/login` | The provider has no client ID or no secret. A saved dashboard row overrides `.env`, so a provider saved with an empty client ID stays disabled |
| The provider reports a redirect URI mismatch | The callback URL registered with the provider differs from the one KewTube sends, which the dashboard shows under **Redirect URI**. It is the dashboard field when set, then `<PROVIDER>_REDIRECT_URI` for a provider never saved in the dashboard, then `<APP_URL>/api/auth/<provider>/callback` |
| `/login?error=oauth_state_mismatch` | More than 10 minutes passed, or the flow started on a different host than the callback (for example `localhost` versus `127.0.0.1`), so the state cookie was not sent. Start from `APP_URL` |
| `/login?error=oauth_failed` | The provider refused, or linking failed. The server log has the reason, for example `This email is already linked to a different github account` |
| `YOUTUBE_API_KEY or YOUTUBE_OAUTH_ACCESS_TOKEN is required…` | Set `YOUTUBE_API_KEY` in `.env` and run `docker compose up -d` |
| Search or imports fail with a quota error | The daily quota is used up. It resets at midnight Pacific time. Live search costs 100 units per page ([CONFIGURATION.md](CONFIGURATION.md#youtube-api)) |
| Every YouTube request fails with `401` although the key is valid | `YOUTUBE_OAUTH_ACCESS_TOKEN` has probably expired. It is sent with every request: replace it or remove it |
| `Sign in to confirm you’re not a bot` | Sign in to KewTube with Google so the OAuth access token can resolve a player URL, or export YouTube cookies to a Netscape-format file, set `YOUTUBE_COOKIES_FILE`, and mount that file into the app container at the same path |
| FilePot returns an XML deserialization error | The S3 endpoint returned an HTML error page. The recorded error now includes the HTTP status and raw response body; verify the endpoint, bucket, credentials, and path-style setting at `/admin` |
| Media shows "Waiting for FilePot" | FilePot is not configured. Configure it at `/admin`, then open the video's watch page to start the download |
| Media `failed` with `yt-dlp exited with code 1: …` | The last lines of `yt-dlp` output follow. Update `yt-dlp` ([Media downloads](#media-downloads)). Age-restricted, members-only, private, or region-locked videos may not be downloadable |
| Media `failed` with `spawn yt-dlp ENOENT` | `yt-dlp` is not on the server's `PATH` (host install) |
| Media stays `pending` or `downloading` | The server restarted during the download. [Retry it](#media-downloads) |
| Saving a long video ends with a `502` or `504` from the proxy | The proxy timed out while the download was running. Raise `proxy_read_timeout`, and check **Downloads**: the download may still finish on the server |
| The watch page plays the YouTube embed although the media is `ready` | `/api/media/<id>` failed, because FilePot is unreachable, the credentials changed, or the object was deleted. Run **Test connection** at `/admin`, and check the media request in the browser's network tab |
| **Test connection** fails | Check the endpoint URL and scheme, path-style versus virtual-hosted addressing, the region, that the bucket exists, and the credentials |
| The `app` container is unhealthy | Run `docker compose logs app`. A database problem appears as `KewTube database initialization failed` |
