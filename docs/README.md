# KewTube documentation

The repository [`README.md`](../README.md) covers what KewTube is, local setup, and a quick
Docker Compose deployment. This folder is the reference behind it, plus the team's development
docs. Each topic has one home here.

## Reference

| Doc | Read it for |
| --- | --- |
| [CONFIGURATION.md](CONFIGURATION.md) | Every environment variable; FilePot and OAuth settings in the admin dashboard and how they take priority over `.env`; YouTube API key and quota; KewTube API keys; the initial admin; where each kind of data is stored |
| [OPERATIONS.md](OPERATIONS.md) | Running on a server with Docker Compose, first setup, volumes and backups, reverse proxy and HTTPS, media downloads and `yt-dlp` updates, account administration, upgrades, host install, troubleshooting |

## Team

| Doc | Read it for |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Components, boundaries, pages and API routes, authentication and sessions, the life of a video and a channel backup, media download progress and playback, data model, repository map |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Local setup, npm scripts, tests, checks before review, extending KewTube, UI conventions, code rules, and workflow |
| [DEFINITION-OF-DONE.md](DEFINITION-OF-DONE.md) | What must be true before review, before merge, and before the operator accepts a change |
| [superpowers/specs/](superpowers/specs/2026-12-20-kewtube-design.md) | The approved product design: intent, goals, non-goals, and builder decisions |
| [superpowers/plans/](superpowers/plans/2026-12-20-kewtube-implementation.md) | The implementation plan and its review focus |

Rules for assistants and contributors are in [`AGENTS.md`](../AGENTS.md).

## By question

| I want to… | Go to |
| --- | --- |
| Run KewTube on a server | [OPERATIONS.md](OPERATIONS.md#running-with-docker-compose) |
| Connect FilePot so videos play locally | [OPERATIONS.md](OPERATIONS.md#first-setup), fields in [CONFIGURATION.md](CONFIGURATION.md#filepot-s3) |
| Let people sign in with Google, Discord, or GitHub | [CONFIGURATION.md](CONFIGURATION.md#oauth-providers) |
| Create API keys for programmatic syncs and downloads | [README.md](../README.md#api-keys), [ARCHITECTURE.md](ARCHITECTURE.md#authentication-and-sessions) |
| Stop strangers from registering | [OPERATIONS.md](OPERATIONS.md#registration) |
| Know why a video plays the YouTube embed | [ARCHITECTURE.md](ARCHITECTURE.md#playback), then [OPERATIONS.md](OPERATIONS.md#troubleshooting) |
| Follow or retry a media download | [OPERATIONS.md](OPERATIONS.md#media-downloads) |
| Reset the admin password | [OPERATIONS.md](OPERATIONS.md#accounts) |
| Back up the database | [OPERATIONS.md](OPERATIONS.md#backups) |
| Add an API route, page, setting, or column | [DEVELOPMENT.md](DEVELOPMENT.md#extending-kewtube) |
| Know when my change is ready | [DEFINITION-OF-DONE.md](DEFINITION-OF-DONE.md) |
