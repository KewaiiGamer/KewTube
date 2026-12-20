# AGENTS.md — KewTube

Rules for AI assistants and contributors working in this repository. Write code and documentation in American English and answer the operator in their language.

## Rule precedence

1. Decisions recorded by the operator in the current conversation.
2. `docs/superpowers/specs/` and `docs/superpowers/plans/`.
3. `README.md`, `.env.example`, and the adapted references in `docs/kewbench/`.
4. `docs/kewbench/upstream/` is retained as source material from `KewSolutions/kewbench`; it is not authoritative for KewTube's implementation.

When instructions conflict, update the relevant KewTube document rather than silently changing the implementation.

## Repository map

| Path | Responsibility |
| --- | --- |
| `src/app/` | Next.js App Router pages and API route handlers |
| `src/components/` | YouTube-style React interface and server read models |
| `src/lib/` | Authentication, PostgreSQL, YouTube API, backup, settings, and FilePot media services |
| `tests/` | Vitest unit and route tests |
| `docs/superpowers/` | KewTube design and implementation plan |
| `docs/kewbench/` | Adapted documentation and preserved upstream reference copies |
| `Dockerfile`, `docker-compose.yml` | Container and PostgreSQL deployment |

## Stack and boundaries

Use Next.js App Router, TypeScript, React, PostgreSQL through `pg`, AWS S3 SDK for FilePot, `yt-dlp`, FFmpeg, Vitest, and Docker Compose. Keep YouTube API calls, OAuth exchanges, database access, S3 access, and media downloads on the server. Never expose `YOUTUBE_API_KEY`, OAuth client secrets, FilePot credentials, database credentials, or access tokens to browser code.

Follow KISS, YAGNI, and one-file/one-responsibility boundaries. Routes validate input and call service functions; services own synchronization and persistence. Preserve successful records during partial imports. Use parameterized SQL and transactions for related writes. Do not hard-code identities or secrets; use environment variables or the admin dashboard.

## Documentation

When adding or changing a route, environment variable, deployment step, or user-visible behavior, update the relevant documentation in the same change. Keep `README.md` and `.env.example` current. Do not edit preserved upstream copies to pretend they describe KewTube; put adaptations in `docs/kewbench/`.

## Git and publication

Use Conventional Commits and focused changes. Do not force-push shared history or rewrite published commits. The project is published at `https://github.com/KewaiiGamer/KewTube`; the `origin` remote uses SSH. GitHub tokens must come from a secure file or environment variable and must never be printed, logged, or committed. The server token is stored at `/home/t3/.config/kewtube/github_token` with owner-only permissions.

## Checks before review

Run:

```sh
npm test
npm run typecheck
npm run build
```

Run `docker compose config` when Docker Compose is available. Report unavailable Docker, PostgreSQL, FilePot, or `yt-dlp` integration checks explicitly rather than claiming they passed.

## Never without an explicit request

- Create releases, tags, or branch-protection changes.
- Merge pull requests or delete branches.
- Publish private upstream content outside this repository.
- Commit `.env`, tokens, media files, or local database state.
