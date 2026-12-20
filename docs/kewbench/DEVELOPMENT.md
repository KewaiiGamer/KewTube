# KewTube development

## Local commands

```sh
npm ci
npm run dev
npm test
npm run typecheck
npm run build
```

The application listens on `http://localhost:3000`. PostgreSQL must be available through `DATABASE_URL`; the initial administrator is seeded from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

## Tests

Vitest covers URL parsing, YouTube normalization/pagination, backup behavior, and API routes. Run the complete suite with `npm test`. Typechecking uses `npm run typecheck`, and the production compiler uses `npm run build`.

## Review checklist

- Add or update tests for behavior changes.
- Verify authentication and admin role enforcement.
- Check partial imports and pagination failures.
- Check FilePot configuration without exposing secrets.
- Check media streaming, Range responses, fallback playback, and object deletion.
- Run `docker compose config` when Docker is available and report unavailable integration checks.

The original kewbench development guide is preserved at `upstream/DEVELOPMENT.md`.
