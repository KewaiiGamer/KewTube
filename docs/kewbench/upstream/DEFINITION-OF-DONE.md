# Definition of Done

An issue is **done** when its PR merges: the `Closes #N` lines close it, and Miguel validates the
merged result on the closed issue, reopening it when something is missing. This page lists what must be true at each
step, so the Executor knows when to ask for review, the Reviewer knows when to merge, and Miguel knows
what to check. Each line must be checkable: a command, a link, or something you can see on screen.

The flow itself (labels, board, who does what) is in the `kewbench-workflow` skill; the code rules are in
the `kewbench-code` skill.

## 1. Ready for review (Executor, before `status::review`)

Every PR:

- [ ] Every acceptance criterion of each linked issue is met, or the PR says which one is not and why
      (and a follow-up issue exists).
- [ ] `npm run typecheck`, `npm test` and `npm run build` pass on the **committed** branch (Node ≥ 24);
      the PR pastes the counts (passed / failed / skipped). No test was skipped or deleted to make it pass.
- [ ] New or changed behavior has a test that fails without the change. Bug fixes include the
      reproducing case from the issue.
- [ ] Follows `kewbench-code`: layering (no upward imports), fail loud (no silent `catch`), no dead code,
      no secrets, size signals respected or justified.
- [ ] Docs are part of the change: `README.md` / `docs/` match every changed command, flag, config key,
      env var, route, path, scoring rule or deployment step, or the PR says "Docs: not affected".
- [ ] User-facing changes (a screen, button label, workflow, command or setting a user sees) update the
      matching page of the documentation site in `site/content/`; `npm run docs:check` passes.
- [ ] Naming and writing: American English, `UPPERCASE.md` docs, `kebab-case.ts` modules,
      `PascalCase.tsx` components.
- [ ] One commit per issue (fix-up commits allowed), each ending with `Related to #N` (process-only
      changes without an issue are the exception).
- [ ] The PR fills in "Effect on benchmark results" and adds its line under `## [Unreleased]` in
      `CHANGELOG.md` (starting with **Results:** when results change meaning).

Depending on what the PR touches:

| Area | Also required |
|---|---|
| Scoring, pass/fail, error classification, retry | The PR states the effect on past results; anything the agent controls never counts as infra; retry never re-runs agent failures (no best-of-N). A test covers each classification path that changed. |
| Runner, database | Old rows keep working: new columns are added in place (guarded `ALTER TABLE` or JSON); requeue resets every result column. |
| Benchmark tasks | `node src/cli.ts validate <repo>/<task>` passes: the baseline fails and the reference solution passes. The prompt does not leak the solution or the hidden checks; a trivial patch (empty, delete the test, hard-code the output) does not pass; the repo ref is pinned. |
| Web UI | Works at laptop width and on a phone (read-only), in light and dark, with reduced motion; no horizontal page scroll; popups close on a click outside and on Escape; keyboard reachable with visible focus; colors from tokens only. Screenshots in the PR. |
| Docker, config, CI | Every value comes from `.env` and is listed in `.env.example` with a safe default; no secret default; `docker compose up` works from a clean checkout; the CI file runs the same three checks. |
| CLI, API | Help text and `docs/` updated; exit codes documented; breaking changes called out in the PR. |

## 2. Ready to merge (Reviewer)

- [ ] Section 1 holds; the Reviewer re-ran the three checks on the PR head, or the CI run (`check`) is green on it.
- [ ] Read the whole diff, not only the description. For refactors: behavior is unchanged (routes,
      status codes, SQL, CLI argv and env, exports still used elsewhere).
- [ ] Every review conversation is resolved by a commit or an answer; no open "changes requested".
- [ ] The PR targets `dev` (stacked PRs are merged bottom-up after retargeting) and merges without
      conflicts.
- [ ] After merging: every issue of the PR is closed by its `Closes #N` line; leave a comment on each
      saying what Miguel should look at.

## 3. Validation (Miguel, on the closed issue)

- [ ] The change works on `dev` as the issue describes (Miguel tries it, or reads the evidence in the
      merge comment: screenshots, a benchmark run, command output).
- [ ] Results that changed meaning are explained (a stale-results note, a re-run plan).
- [ ] Anything left out has its own issue.

If something is missing, Miguel reopens the issue, comments what is missing and moves it back to
`status::doing`.

## Quality signals we watch

These are not gates on a single PR, but a reason to open an issue when they drift:

- Test suite: 0 failures on `dev` and `main`; the skipped count only goes down.
- Benchmark integrity: infra errors stay a small share of attempts in a run (above about 10 %, retry
  them before reading the results); saturated suites are flagged.
- Docs: no command, flag or env var in the code that `docs/` does not mention.
