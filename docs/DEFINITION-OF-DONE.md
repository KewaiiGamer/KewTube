# Definition of Done

A change is **done** when the operator accepts it on a running instance. This page lists what must be
true at each step: the author knows when to ask for review, the reviewer knows when the change can
merge, and the operator knows what to check. Every line must be checkable with a command, a link, or
something you can see on screen.

The rules themselves are in [AGENTS.md](../AGENTS.md). Where things live is described in
[ARCHITECTURE.md](ARCHITECTURE.md).

## 1. Ready for review (author)

Every change:

- [ ] It does what was asked, or the hand-over says which part it does not do and why.
- [ ] `npm test`, `npm run typecheck`, and `npm run build` pass on the **committed** tree. The
      hand-over or pull request pastes the counts (files and tests passed, failed, skipped). No test
      was skipped or deleted to make the checks pass.
- [ ] New or changed behavior has a test that fails without the change. A bug fix includes the
      reproducing case.
- [ ] The code rules in [AGENTS.md](../AGENTS.md#2-where-things-live) hold: routes call services,
      SQL uses parameters, related writes share a transaction, failures are recorded and not
      swallowed, partial results are kept, and secrets stay on the server. There is no dead code.
- [ ] The docs are part of the change. `README.md`, `.env.example`, and `docs/` match every page,
      route, variable, setting, column, script, or deployment step the change touches
      ([AGENTS.md](../AGENTS.md#5-keep-references-up-to-date)). Otherwise the hand-over says
      "Docs: not affected".
- [ ] The hand-over lists the integration paths exercised on a running instance (PostgreSQL, FilePot,
      `yt-dlp`, OAuth providers, YouTube API) and the ones that were not.
- [ ] Code and docs are in American English. Names follow
      [AGENTS.md](../AGENTS.md#3-names-commits-and-versions), and commits follow Conventional
      Commits.
- [ ] `git status` and `git diff --stat` show no `.env`, token, media file, database dump, or build
      output.

Depending on what the change touches:

| Area | Also required |
| --- | --- |
| Database schema | New installs get the column from `SCHEMA_SQL`, and existing installs from `ADD COLUMN IF NOT EXISTS`. Existing rows keep working, and nothing is dropped or renamed in place |
| Backups and sync | A failure in one video, comment page, or media download leaves earlier rows intact and appears as an issue on the result and the job. Pagination is followed to the end and IDs are deduplicated. Empty YouTube values do not overwrite saved ones. Tests use an injected `fetch` |
| Media | The unconfigured path ends in `not_configured` and the YouTube embed. A failure is recorded in `media_error`. Temporary files are removed, and progress still reaches `/downloads` and the watch page |
| Authentication and admin | Every new route, page, and server action validates the session or role on the server before it reads data: routes with `requireUser` or `requireAdmin`, pages with `requirePageUser` or `requirePageAdmin`, and actions with `hasValidSession`. The proxy's cookie check does not count. A test shows `401` without a session and `403` for a member on an admin route. Status endpoints never return secrets. Cookies stay HTTP-only. The last admin cannot be removed |
| UI | It works at desktop and phone widths, in light and dark color schemes, with no horizontal page scroll. Colors come from the CSS variables. Controls are reachable by keyboard. Screenshots are in the pull request |
| Docker and configuration | Every value comes from `.env` with a safe default in `docker-compose.yml` and is listed in `.env.example` and [CONFIGURATION.md](CONFIGURATION.md). `docker compose config` passes. After a `Dockerfile` change, `docker compose up --build` works from a clean checkout |
| API | The [route table](ARCHITECTURE.md#api-routes) lists the method, access, and status codes. Errors are JSON `{ "error": "…" }` |

## 2. Ready to merge (reviewer)

- [ ] Section 1 holds. The reviewer re-ran the three checks on the head commit.
- [ ] The reviewer read the whole diff, not only the description. For a refactor, behavior is
      unchanged: routes, status codes, SQL, cookies, and the variables that are read.
- [ ] Every review comment is answered with a commit or a reply.
- [ ] The branch is based on `main` and merges without conflicts.
- [ ] The merge happens only when the operator asks for it.

## 3. Accepted (operator)

- [ ] The change works on a running instance as described. The operator tries it, or reads the
      evidence in the hand-over: screenshots or command output.
- [ ] Anything that was left out has its own issue.

If something is missing, the operator reopens the work with a note saying what is missing.

## Quality signals we watch

These are not gates on a single change. When one of them drifts, open an issue:

- Tests: 0 failures on `main`, and coverage gaps from [DEVELOPMENT.md](DEVELOPMENT.md#tests) shrink
  instead of growing.
- Backups: few `partial` or `failed` jobs
  (`SELECT status, COUNT(*) FROM backup_jobs GROUP BY status;`), and no media stuck in `pending` or
  `downloading`.
- Docs: every variable the code reads is in [CONFIGURATION.md](CONFIGURATION.md). Compare the docs
  with `grep -rhoE "process\.env\.[A-Z_]+" src | sort -u`.
