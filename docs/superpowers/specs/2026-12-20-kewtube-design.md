# KewTube design

Date: 2026-12-20

## Intent

Build a self-hosted YouTube backup viewer at `github.com/KewaiiGamer/KewTube`. A user can paste YouTube channel or video URLs, search YouTube, save channel/video metadata and comments in PostgreSQL, and open saved videos in a YouTube-style watch page.

## Goals

- Reproduce YouTube's current desktop design closely: masthead, guide, search, home video grid, channel page, watch page, metadata, actions, recommendations, and comments.
- Import channels and videos by pasted URL and search for videos or channels through YouTube.
- Persist channel and video metadata plus comment snapshots in PostgreSQL.
- Download video media and store it in FilePot's S3-compatible object storage.
- Allow members to create and revoke API keys for programmatic syncs, media downloads, media progress,
  and finished backup-job status/error reporting.
- Provide a navbar notification history and `/patch-notes` page covering GitHub project features and fixes grouped by date with relevant screenshots. Mark comments deleted on YouTube with a ghost indicator. Add an `/activity` log with recent events and day/month graphs for likes, comments, and subscribers.
- Synchronize video like/dislike counts and rich channel information including descriptions and social links. Show an unsynced-channel warning and provide channel-wide synchronization for all uploaded videos.
- Provide a usable watch experience with locally stored media, an embedded YouTube fallback, and saved comments.
- Deploy with `docker compose up` using separate app and PostgreSQL services and persistent volumes.

## Non-goals and constraints

- This is a backup viewer, not a complete replacement for YouTube. It downloads and stores media for backed-up videos.
- Authentication supports email/password credentials plus Google, Discord, and GitHub OAuth2, with persistent HTTP-only sessions and linked provider identities. Members can also create and revoke per-user API keys; keys inherit the owning user's role and do not add separate scopes or per-user backup isolation. API-key management requires a session cookie. Admins can configure FilePot S3 and manage users; members can browse, search, import, save, and watch content. Subscriptions and collaboration features are out of scope.
- YouTube Data API v3 requires a server-side `YOUTUBE_API_KEY`. The key must never be exposed to browser code.
- FilePot is configured as S3-compatible storage from KewTube's admin dashboard. The dashboard saves endpoint, bucket, region, access key, secret key, and path-style settings server-side in PostgreSQL, with environment variables as optional defaults. Secrets are never returned to browser code. The FilePot service itself is external to the Compose stack unless the user provides a container definition.
- Media downloads use `yt-dlp` and may require FFmpeg for format selection or conversion. Download availability and formats depend on YouTube and video permissions.
- YouTube availability, embedding permissions, API quota, media-download permissions, storage capacity, and API terms still apply.
- The initial interface targets desktop; responsive behavior should remain usable on smaller screens.

## Approaches

1. **Next.js + Express + SQLite** — considered before the user's stack choice; rejected because it adds an unnecessary backend framework and different database.
2. **Next.js + PostgreSQL** — selected by the user. Next.js App Router route handlers provide server-side YouTube API integration, while PostgreSQL provides durable relational storage and a straightforward Docker Compose deployment.
3. **Static frontend + scraping** — considered earlier; rejected because search, comments, and URL ingestion are less reliable without the YouTube Data API.

## Implementation outline

- Use Next.js with TypeScript and App Router. Keep YouTube API access in server-only modules and route handlers.
- Add PostgreSQL schema and a small migration mechanism for channels, videos, comments, and imported timestamps/raw payloads.
- Parse common YouTube URL forms: watch URLs, shortened URLs, Shorts, channel IDs, handles, legacy usernames, and custom channel URLs where resolvable.
- Use YouTube Data API v3 at `https://youtube.googleapis.com/youtube/v3` for search, channel details, upload playlist items, video details, and paginated comment threads/replies. Save snapshots with timestamps and handle API errors/quota exhaustion cleanly.
- Resolve channel URLs with `channels.list` filters (`id`, `forHandle`, or `forUsername`) and resolve custom `/c/` URLs server-side before storing the canonical channel ID. Parse watch, shortened, Shorts, embed, and live video URLs.
- Batch video metadata lookups in groups of up to 50 IDs. Follow `nextPageToken` for search, uploads, comment threads, and replies. Fetch complete replies through `comments.list` when a thread contains more than the embedded reply preview.
- Treat search as discovery and the uploads playlist as the authoritative source for bulk channel imports. Public YouTube API-key access may omit private, owner-only, members-only, moderated, or disabled-comment data.
- Build the UI to mirror YouTube's layout, typography, colors, spacing, icons, and interaction patterns. Include home/search results, channel views, saved library views, and watch pages with saved comments.
- Use a fixed 56px masthead, 240px expanded/72px collapsed guide, 40px search field and icon targets, Roboto/Arial typography, YouTube red `#ff0000`, light-theme text `#0f0f0f`, secondary text `#606060`, and subtle borders/hover fills.
- Use a responsive home grid with 16:9 thumbnails, 12px thumbnail radius, two-line titles, and compact metadata. Use a two-column watch layout with a roughly 400px recommendation rail, collapsing below 1000px. Channel pages use an inset rounded banner, large circular avatar, channel header, and scrollable tabs.
- Support responsive guide collapse, horizontal chip/tab scrolling, stacked watch columns, and usable narrow-screen layouts without horizontal page overflow.
- Add `/login`, `/register`, and `/api/auth/*` routes with bcrypt password hashes, database-backed sessions, public member registration, and Google/Discord/GitHub OAuth2 start/callback routes. Seed an initial admin from `ADMIN_EMAIL` and `ADMIN_PASSWORD` environment variables.
- Add `/api-keys` for per-user key creation, one-time token display, listing, and revocation. Store only
  SHA-256 token hashes in PostgreSQL and accept bearer tokens on member APIs. Video and channel import
  POSTs finish before returning a `jobId`; `/api/jobs/<id>` retrieves finished-job status and error,
  while the media/download endpoints provide media progress polling.
- Allow Google, Discord, and GitHub OAuth settings to be configured at `/admin`; saved admin values take priority over environment defaults.
- Track `yt-dlp` download progress in PostgreSQL, display it on saved video pages, and provide a `/downloads` page listing all media downloads.
- Add a **Retry download** action to `/downloads` for failed, unconfigured, and queued items. Its `POST /api/videos/<id>/media` endpoint retries only media and preserves metadata and comments.
- Add paginated saved channels with downloaded, saved, and not-saved counters, per-video media status and request-syncing actions on channel pages, retry-all and scroll-stable downloads polling, plus a navbar notification history and `/patch-notes` page with date grouping and deleted-comment indicators.
- Add an `/admin` dashboard with a FilePot S3 configuration form, connection testing, clear configured/not-configured status, and user management for creating/listing members and assigning roles. Only admins can access it.
- Add `docker-compose.yml`, app and PostgreSQL Dockerfiles/configuration as needed, environment examples, and setup documentation.
- Verify with focused tests for URL parsing and data mapping, plus build/type checks and a Docker Compose configuration check where Docker is available. GitHub Actions runs the checks and a Docker image build on pull requests and pushes to `main`. Add an activity log with persistent events and day/month metric graphs.

## Builder decisions

- Store normalized metadata in PostgreSQL and retain raw API JSON where useful for later backups or debugging.
- Keep imported/search results separate conceptually: search discovers content; explicit import/save actions create durable backups.
- Channel imports save channel metadata, uploaded video metadata, comments, and replies. Backups are refreshable records updated in place, with manual refresh and delete actions.
- Home and recommendation feeds use saved PostgreSQL content; YouTube search retrieves live results.
- Like, dislike, subscribe, and share are YouTube-linked controls. Save creates a local backup.
- Partial imports retain successful records and expose failed items for retry.
- Download media with `yt-dlp`, upload it to FilePot under video-specific object keys, and record object metadata in PostgreSQL. Serve playback through a short-lived S3 presigned URL or an application streaming route, with YouTube embed as a fallback when media is unavailable.
- Keep large media out of the Git repository and PostgreSQL; PostgreSQL stores metadata and object references only.

## Approval status

The operator approved the implementation through successive requirements: Next.js with PostgreSQL, FilePot S3 media storage, admin/member users, Google/Discord/GitHub OAuth2, rich synchronization metadata, channel-wide synchronization, and per-user API keys. The final design uses local FilePot-backed playback with YouTube embed fallback and a server-side YouTube Data API key, with optional owner OAuth for owner-visible fields.
