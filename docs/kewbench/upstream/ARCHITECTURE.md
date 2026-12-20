# Architecture

kewbench is one Node process (≥ 24, TypeScript run directly through type stripping) that serves the web
UI and API, owns the run queue and executes attempts. State lives in one SQLite file and a data
directory; tasks are plain files in `tasks/`.

```mermaid
flowchart TB
  WEB["web/ React UI"] -->|"fetch + EventSource"| entry
  subgraph entry["Entry points"]
    direction LR
    CLI["src/cli.ts + cli/"] ~~~ SRV["src/server/ API + SSE"] ~~~ APP["src/app.ts"]
  end
  subgraph orch["Orchestration"]
    RUN["src/runner/ queue, attempt, workspace, checks"]
  end
  subgraph domain["Domain folders, imported via index.ts"]
    direction LR
    T["tasks/"] ~~~ SC["scoring/"] ~~~ Q["quality/"] ~~~ CO["contestants/"] ~~~ SE["settings/"] ~~~ EX["export/"] ~~~ J["judge/"]
  end
  subgraph adapters["Adapters"]
    direction LR
    H["src/harness/"] ~~~ L["src/llm/"] ~~~ DB["src/db.ts Store + src/db/ repositories"]
  end
  subgraph found["Foundation"]
    direction LR
    CFG["src/config.ts"] ~~~ U["src/util/"] ~~~ SH["src/shared/ API types"]
  end
  entry --> orch --> domain --> adapters --> found
  entry --> domain
  WEB -.->|types only| SH
```

## Components

| Component | Where | Responsibility |
| --- | --- | --- |
| CLI | `src/cli.ts`, `src/cli/*.ts` | `cli.ts` loads `.env`, parses the flags (`cli/args.ts`, `node:util` `parseArgs`), builds the `App` and dispatches; one module per command in `src/cli/` (`serve`, `run`, `validate`, `scaffold`, `import`, `gc`, `tasks` and `contestants`, `leaderboard`, `report`, `compare`, `export-sft`, `export-logs`, `judge`) plus `cli/format.ts` for the text tables |
| App | `src/app.ts` | Composition root shared by both entry points: paths, boot settings from the environment (`src/config.ts`; everything else is read from the database), the one-time adoption of an old `kewmark.config.yaml` on upgrade (`src/settings/config-adoption.ts`), `Store`, event bus, tasks and suites, provider resolution, the agent environment with secrets removed |
| API | `src/server/server.ts`, `src/server/routes/*.ts` | Hono app: request hardening (Host check, same-origin writes, JSON-only posts), token auth via `Authorization: Bearer` or the `kewmark_token` cookie, one route file per resource (`attempts`, `contestants`, `events`, `judge`, `leaderboard`, `providers`, `runs`, `tasks`), static UI from `web/dist`, the documentation site from `site/dist` at `/docs/` (public, like the UI shell) |
| Live updates | `routes/events.ts`, `routes/attempts.ts` | Server-sent events: `/api/events` (coalesced attempt and run updates), `/api/attempts/:id/stream` (log lines of one attempt) |
| Runner | `src/runner/runner.ts` | Data-dir lock (`runner.lock`), queue scheduling under global, per-run and per-contestant concurrency, waits for missing harness CLIs, cancel / retry / shutdown re-queue |
| Attempt | `src/runner/attempt.ts` | One attempt end to end; the only place that decides `passed` / `failed` / `error` / `cancelled` |
| Workspace | `src/runner/workspace.ts`, `src/runner/venv.ts`, `src/runner/dependency-dirs.ts` | Git mirrors, cached dependency templates, workspaces, base snapshot, diff, protected-file restore, hidden-test injection; `venv.ts` points a workspace's Python virtualenvs at the workspace instead of the template; `dependency-dirs.ts` resets dependency and cache directories to the template's before the checks |
| Checks | `src/runner/verify.ts` | Runs `run` / `answer` / `unchanged` / `judge` checks and computes score and pass; `test-counts.ts` reads test runner summaries from `run` output (extra signal, not scored) |
| Services | `src/runner/services.ts`, `src/runner/services-local.ts`, `src/runner/services-host.ts` | Per-attempt Postgres / Redis from `services.yaml`: Docker containers, or local processes run as the slot's services user (`services-host.ts`, #184) |
| Sandbox | `src/runner/sandbox.ts` | Optional bubblewrap wrapper that hides `tasks/`, the data dir and git mirrors from agents |
| Agent user | `src/runner/agent-user.ts`, `src/runner/claude-login.ts`, `docker/kewmark-as-agent.sh`, `docker/kewbench-agent-helper.py`, `docker/kewbench-agent.py`, `src/runner/template-manifest.ts` | Runs agents, and then the attempt's hidden checks, as agent users in the Docker image, one per runner slot (`kewmark-agent-<n>`; `kewbench validate` has its own): per-attempt HOME with copies of the logins (the Claude login renewed in kewbench's HOME first and copied without its refresh token), hand-over of the attempt's directories (`0700` while the user has them), every agent and check process through the root-owned wrapper (run by the root agent helper for the user kewmark only, environment on file descriptor 3, umask `077`), every process and shared-temp file of the slot's user removed before the hand-back, slots retired when a hand-back fails; a leftover config file's and the data dir's modes; template seal and manifest check |
| Harnesses | `src/harness/` | `builtin.ts`, `opencode.ts`, `claude.ts`, `pi.ts`, `custom.ts`; registry and CLI availability in `index.ts`, CLI lookup in `binaries.ts`, shared helpers in `shared.ts`, the interface in `types.ts` |
| LLM client | `src/llm/openai.ts` | OpenAI-compatible chat completions with retries (network, 429, 5xx, `Retry-After`); raises `ProviderUnavailableError` when the provider stays down |
| Anthropic client | `src/llm/anthropic.ts` | The official Anthropic SDK client for the Claude judge on an API key (presence of `ANTHROPIC_API_KEY` only, never the value), typed error messages |
| Claude CLI client | `src/llm/claude-cli.ts` | The Claude judge on the subscription or an Anthropic account provider: each request as one `claude -p` turn with no tools in a temp HOME, its JSON result read back as a reply (#196) |
| Claude judge | `src/judge/` | Rubrics (`rubric.ts`), the grading request with its cached prefix (`prompt.ts`), structured-output schema and validation (`schema.ts`), the request and refusal handling (`claude.ts`), which credential signs in and its client (`credential.ts`), estimate, budget and grading of a run (`grade.ts`), background jobs and `judge.auto` (`jobs.ts`), per-contestant aggregation (`stats.ts`); never part of the score |
| Thinking cap | `src/llm/thinking-cap.ts` | Local per-attempt proxy that stops a reasoning model's thinking after `thinkingBudget` tokens and asks for the answer; speaks chat completions and Anthropic `/v1/messages` |
| Tasks | `src/tasks/tasks.ts`, `src/tasks/collections.ts`, `src/tasks/domains.ts`, `src/tasks/suites.ts` | Loads `task.yaml` and `services.yaml`, computes each task's hash, derives its collection and its knowledge areas (`tasks/domains.yaml`); `suites.ts` loads `suites.yaml` and builds the built-in suites |
| Benchmark import | `src/tasks/benchmark-import/`, `src/runner/import-task.ts`, `src/cli/import.ts` | One adapter per public benchmark (SWE-bench Verified: Hugging Face rows → task drafts, per-repo Python environments; Multi-SWE-bench: per-repo JSONL files → drafts with Vitest, Jest or Go checks); the runner part writes a draft with its hidden tests (test patch applied to the base commit from the git mirror); the command validates and keeps the valid tasks |
| Store | `src/db.ts`, `src/db/` | `node:sqlite` database `data/kewmark.db` (providers, contestants, runs, attempts, task baselines from `validate`, Claude judge results). `src/db.ts` holds the `Store` class every caller uses; it delegates to `src/db/`: `schema.ts` (tables and in-place column additions), `types.ts` (row types, re-exported by `src/db.ts`) and one repository per table (`settings`, `providers`, `contestants`, `runs`, `attempts`, `task-baselines`, `judge`). All SQL lives in `src/db*` |
| Leaderboard | `src/scoring/leaderboard.ts`, `src/scoring/group-scores.ts`, `src/util/stats.ts`, `src/quality/tool-use.ts`, `src/quality/quality.ts`, `src/quality/static-checks.ts`, `src/quality/answer-completeness.ts`, `src/scoring/reliability.ts`, `src/quality/behavior.ts`, `src/quality/agent-actions.ts`, `src/util/shell-words.ts`, `src/scoring/task-stats.ts`, `src/scoring/self-hosted.ts`, `src/scoring/report.ts` | Aggregation into contestant stats and the task matrix, regressions and paired comparison against a baseline, bootstrap intervals, tool-use rates from harness diagnostics and quality metrics (broke existing tests, diff vs the reference, static errors, answer completeness; not scored), reliability and efficiency (pass^k, interval width, cost per solve; not scored), agent behavior from transcripts (false success claims, tests run, destructive commands; not scored), per-task discrimination and suite lookup including `discriminative:<suite>`, self-hosted speed and GPU-hour cost, per-group scores (`group-scores.ts`: collections, knowledge areas, languages), median attempt time per task; Markdown and CSV reports |
| Provenance | `src/contestants/provenance.ts`, `src/runner/manifest.ts` | Run manifest (kewbench commit, suite hash, sampling, served model from `GET /models`) recorded in the background at run creation, and comparability warnings between compared runs |
| Contestants and providers | `src/contestants/manage.ts`, `src/contestants/providers.ts` | What the contestant and provider routes do: create / edit (a taken id on create, an unknown provider, a provider URL change without the key again are refused), variants (all or nothing), delete (a provider still in use is refused), redacted provider list, a provider's models; each returns the value or the refusal with its HTTP status |
| Checkpoints | `src/contestants/checkpoint.ts` | Checkpoint lineage (reads the training `run_manifest.json`, writes back its `evaluation` section) and derived contestants for model overrides |
| Gates | `src/scoring/scorecard.ts` | Gates and the scorecard of one run for `kewbench run --gate-…` / `--scorecard`, computed from the leaderboard and baseline comparison; Markdown in `report.ts` |
| Contamination | `src/tasks/contamination.ts`, `src/tasks/dataset-scan.ts`, `src/runner/contamination-check.ts` | Seen / possibly-seen tasks per checkpoint: solution-line and sha matching and the date rule (pure), the streamed and cached training-data scan, task source dates from the cached mirrors (no network), tasks listed in an `export-sft` sidecar next to the training data |
| Training-data export | `src/export/sft-export.ts`, `src/cli/export-sft.ts` | Passed builtin-harness attempts on train-split tasks (tag `train`) to qlora-8gb-pipeline `conversations` JSONL (pure conversion) and the sidecar the contamination check reads |
| Run log export | `src/export/run-logs.ts`, `src/export/run-logs-index.ts`, `src/export/redact.ts`, `src/util/tar.ts`, `src/cli/export-logs.ts` | A run's logs as a streamed `.tar.gz` (`GET /api/runs/:id/logs`, `export-logs`): the index, errors grouped by cause and per-attempt logs (pure text builders in `run-logs-index.ts`), every file capped and redacted (`redact.ts`, shared with the training-data export), written by a dependency-free ustar + gzip writer |
| Documentation site | `site/` | User docs: Markdown pages in `site/content/` (sidebar in `nav.yaml`) and the reference files of `docs/`, rendered at build time by `site/build/` (marked, highlight.js) into a hash-routed React + Vite site in the web UI's design tokens; `npm run docs:build` → `site/dist` |
| Web UI | `web/` | React + Vite pages ([WEB-UI.md](WEB-UI.md)): Overview, Leaderboard, Compare, Checkpoints, Runs, Tasks, Contestants, Settings, the attempt panel; sidebar and the suite/baseline context bar in `web/src/components/Shell.tsx`, routes and URL state in `web/src/route.ts`. Only `web/src/api.ts` talks to the API; its GETs go through a stale-while-revalidate cache (`web/src/cache.ts`: last data stays on screen while it is fetched again, one request per path, requests of a left page aborted), server events refetch the open views in place, and failed requests become toasts with Retry |

## Layering rule

Dependencies point inward: entry points → orchestration → domain + adapters → foundation. A lower
layer never imports a higher one; a type that two layers share lives in the lower one (for example
`CommandWrapper` is defined in `src/harness/types.ts` and used by `src/runner/sandbox.ts` and
`src/runner/agent-user.ts`).

| Concern | Only in |
| --- | --- |
| SQL | `src/db.ts` (`Store`) and its repositories in `src/db/` |
| Spawning processes | `src/util/exec.ts` |
| HTTP to model providers | `src/llm/` |
| Business logic | not in routes: a route parses the request, calls one function, shapes the response |
| `fetch` / `EventSource` in the UI | `web/src/api.ts` |
| Importing a domain folder (`src/tasks/`, `scoring/`, `quality/`, `contestants/`, `settings/`, `export/`) from outside it | its `index.ts` (tests may import the files inside) |
| API response types | `src/shared/api-types.ts`: the routes check their responses against them (`satisfies`), `web/src/types.ts` re-exports them |

`npm run lint:deps` checks these rules and runs in CI (`check`): dependency-cruiser
(`.dependency-cruiser.cjs`) fails on an import cycle (type-only imports excluded), on anything outside the
CLI and server importing them, on a domain module or the store importing `src/runner/`, on the store
importing code (not types) from a domain module, on `web/` importing `src/` other than `src/shared/` (or `src/` importing `web/`), on `web/` importing
`src/shared/` for more than types, on `src/shared/` importing anything outside it, on
`node:sqlite` outside `src/db*`, on `node:child_process` outside `src/util/exec.ts` and on code outside a
domain folder importing a file inside it other than its `index.ts` (`<domain>-only-via-index`);
`scripts/check-placement.ts` fails on `.prepare(` / `.db.exec(` outside `src/db*` and on `fetch(` /
`EventSource(` in `web/src` outside `api.ts`. The HTTP-to-providers and thin-route rules are checked in
review only.

The full rules (KISS, fail loud, benchmark integrity) are in the `kewbench-code` skill, see
[DEVELOPMENT.md](DEVELOPMENT.md#code-rules).

## Life of an attempt

A **run** is one contestant on a set of tasks with a repeat count; it creates one **attempt** per task
and repetition. The runner starts queued attempts while slots are free and calls `executeAttempt`,
which never throws and always stores a final status.

1. **Preparing.** Status `preparing`. Log files (`prepare.log`, `agent.log`, `verify.log`) and a private
   `tmp/` (used as `TMPDIR`) are created in `data/runs/<run>/<attempt>/`.
2. **Thinking cap.** If the contestant sets `thinkingBudget` and has a provider, a local proxy starts
   and the harness is pointed at it instead of the provider.
3. **Mirror.** The task repository is cloned or fetched once into `data/cache/repos/` and `ref` is
   resolved to a commit.
4. **Template.** The commit is exported without git history and the task's `setup` commands run once;
   the result is cached in `data/cache/templates/` keyed by repo, commit and setup, sealed (no group or
   world write bit) with a manifest of every entry (`src/runner/template-manifest.ts`). Each attempt
   checks the template against it first; a template that changed since it was built is an infra error
   and is built again.
5. **Services.** If the repo has a `services.yaml`, this attempt gets its own Postgres / Redis: Docker
   containers when a daemon is reachable, otherwise local processes run as the services user of its slot
   (never as kewbench's own user with agent users), each with a random password.
6. **Workspace.** The template is copied to `data/workspaces/<attempt>/` (Python virtualenvs in it are
   relocated, so they point at the workspace instead of the shared template); `patches` are applied,
   `overlay/` copied, `prepare` commands run, env files pointed at the services. Everything is committed
   to a **base snapshot** git dir at `data/snapshots/<attempt>.git`, outside the workspace. The agent's
   own `.git` is a copy of that snapshot with a single commit. In a Go repo, `go mod verify` checks the
   shared module cache; a cache that fails is an infra error ([TASKS.md](TASKS.md#test-configuration-the-agent-adds)).
7. **Prompt.** The task prompt plus kewbench's notes (work autonomously, do not commit, where to write
   the answer, which services exist) is written to `prompt.md`.
8. **Running.** Status `running`. The harness input (environment without kewbench's secrets, sandbox
   wrapper, pricing) is built first, then the harness runs with the attempt's timeout. Tokens, cost,
   turns, exit code and the timeout flag are recorded; a harness crash is recorded as an agent error and
   the attempt is still graded. With an agent user (`runner.agentUser`, set in the Docker image;
   `src/runner/agent-user.ts`) the attempt gets `<attempt>/agent/home` with copies of the harness
   logins and its own caches; right before the agent's first process the workspace, `tmp/` and
   `<attempt>/agent/` are handed to that user, every agent process (the built-in agent's tools
   included) starts as `/usr/local/bin/kewbench-agent run …` (through the image's root helper, which runs
   `kewmark-as-agent run …`), and when the harness returns
   every process of the attempt's agent user is killed (`killall`), the directories are handed back to
   kewbench and the HOME is deleted. kewbench failing to hand them over or back is an infra error; an ACL
   or a file of the agent user left in them fails the attempt as the agent's doing ([OPERATIONS.md](OPERATIONS.md#agent-user)).
9. **Diff.** Status `verifying`. The diff is computed from the trusted snapshot with a fresh index, never
   from the workspace's `.git`, so agent commits, index tricks or a deleted `.git` cannot hide changes,
   and it includes files the repo's `.gitignore` ignores (after the rest of the diff, and left out of
   the diff statistics). It is saved as `diff.patch`.
10. **Dependency directories.** The template is checked against its manifest again: a change fails the
    attempt when the agent ran as kewbench's own user, and is an infra error with an agent user (which
    cannot write it). Then the attempt's `tmp/` is emptied, every dependency and cache directory
    in the workspace (`node_modules`, `.venv`, `__pycache__`, …, at any depth) is deleted and the
    template's are copied back, then those virtualenvs are relocated again
    (`src/runner/dependency-dirs.ts`): the checks run with what `setup` installed, whatever the agent
    changed or installed, and without the agent's test-runner caches (see
    [TASKS.md](TASKS.md#dependency-and-cache-directories)). A file or symlink in the way fails the attempt.
11. **Protected files.** Files matched by `unchanged` checks that the agent touched are restored to
    their base version, and so are ignored files and package manager configuration (`.npmrc`,
    `pnpm-workspace.yaml`, `.yarnrc.yml`, …) of the starting code the agent changed; test configuration the agent added (`conftest.py`, `jest.config.*`, …, see
    [TASKS.md](TASKS.md#test-configuration-the-agent-adds)) and new files the repo's `.gitignore`
    ignores ([TASKS.md](TASKS.md#files-the-repos-gitignore-ignores)) are deleted. A nested git repository
    (whose files git does not list) fails the attempt.
12. **Hidden tests.** Only now are the task's `tests/` files copied into the workspace, overwriting agent
    files with the same path. A symlink on the path of a hidden file fails the attempt instead.
13. **Checks.** Checks run in order and produce the score and pass/fail
    ([SCORING.md](SCORING.md)). They get a fresh, empty HOME in `<attempt>/check/`, with empty
    npm config files and an empty `NODE_OPTIONS` (`src/runner/check-env.ts`), so nothing the agent
    wrote to its own HOME reaches them; pnpm does not switch to a version it downloaded, Go's build
    cache is fresh, and `go mod verify` runs again first (`src/runner/go-modules.ts`). With an agent
    user the checks run the agent's code as that user (`setupCheckUser`): steps 9 to 12 run as kewbench
    on the workspace kewbench took back, then the workspace, `tmp/` and `check/` are handed to the agent
    user, each `run` check starts through the wrapper (kewbench reads its exit code and output), the
    answer file of an `answer` or `judge` check is read as that user too (a link the agent planted
    reaches nothing of kewbench's; without an agent user kewmark refuses any link on its path), and after the last check
    every process of the user is killed and everything is handed back. What the agent's code left that
    kewbench may not keep (an ACL, a file still the user's) fails the attempt as the agent's doing. A
    required check that could not be evaluated ends the attempt as an infra error.
14. **Cleanup.** Service containers and the thinking-cap proxy stop, anything still owned by the agent
    user is handed back, `tmp/` and `check/` are removed, and the workspace and snapshot are
    deleted unless `runner.keepWorkspaces` keeps them. When kewbench cannot take the directories back
    from the agent user (twice), they are kept and the runner retires that slot until it restarts;
    at startup the runner takes back whatever agent users still own before any attempt starts.

Every state change is written to the `Store` and emitted on the event bus, which feeds the SSE streams.
Where each failure lands (infra vs agent) is in [SCORING.md](SCORING.md#infra-vs-agent-errors).

## Repository map

```
src/
  cli.ts                 entry point: help, flag parsing, dispatch
  cli/                   one module per command (run, compare, leaderboard, …), args, format
  app.ts                 composition root
  config.ts              boot settings from the environment (zod), provider/contestant schemas, paths
  attempt-status.ts      attempt status rules (FINAL_ATTEMPT_STATUSES)
  db.ts                  Store (SQLite), delegating to db/
  db/                    schema, row types, one repository per table
  Domain folders: index.ts is the public API, imported from outside; the files inside import each other.
  tasks/                 task loading and suites
    tasks.ts             task and services loading, task hash
    collections.ts       task collections and the derived default
    domains.ts           knowledge-area taxonomy and tasks/domains.yaml rules
    suites.ts            suites.yaml and built-in suites
    contamination.ts     seen / possibly-seen tasks: solution-line and sha matching, date rule
    dataset-scan.ts      streamed, cached training-data scan
    benchmark-import/    public benchmark adapters (SWE-bench Verified, Multi-SWE-bench), Hub reader
  scoring/               leaderboard and reports
    leaderboard.ts       aggregation, baseline comparison, run summaries
    group-scores.ts      per-collection / per-area scores of a contestant
    reliability.ts       pass^k / pass@k, interval width, tokens, time and cost per solve
    task-stats.ts        per-task discrimination, suite lookup with discriminative:<suite>
    self-hosted.ts       output tokens/s, median solve time, GPU-hour cost
    scorecard.ts         gates, exit codes and the scorecard of one run
    report.ts            Markdown and CSV reports, Markdown scorecard
  quality/               quality signals (not scored)
    quality.ts           broke existing tests, diff precision vs solution.patch
    quality-score.ts     the quality score and its components
    static-checks.ts     type-check / lint checks, their error counts, errors introduced vs the baseline
    answer-completeness.ts expected facts found by Q&A answer checks
    tool-use.ts          per-contestant tool-use rates from harness diagnostics
    behavior.ts          false success claims, self-verification, recovery, discipline
    agent-actions.ts     shell commands and finish calls from a transcript; test and destructive commands
  contestants/           contestant variants, checkpoint lineage and derived contestants, run provenance;
                         contestant and provider changes behind the routes (manage.ts, providers.ts)
  settings/              runtime settings (runtime.ts), setup export / import (config-transfer.ts),
                         one-time adoption of a pre-#97 kewmark.config.yaml (config-adoption.ts)
  export/                sft-export.ts: builtin transcript → fine-tuning conversation, export sidecar
  judge/                 Claude judge: rubric, prompt, schema, claude, credential, grade, jobs, stats
  server/                server.ts, respond.ts, routes/<resource>.ts
  runner/                runner, attempt, manifest, workspace, template-manifest, dependency-dirs, verify, test-counts, services, sandbox, agent-user, validate, scaffold, import-task, gc
  harness/               types, index, binaries, shared, builtin, opencode, claude, pi, custom
  llm/                   openai.ts, anthropic.ts, claude-cli.ts, thinking-cap.ts
  util/                  exec.ts, misc.ts, stats.ts (bootstrap intervals, paired comparison), shell-words.ts, lru.ts, …
  shared/                api-types.ts: API response types, shared with the web UI (types only, no imports)
web/src/                 main.tsx, api.ts, types.ts (re-exports src/shared/api-types.ts), pages/, components/
  pages/<area>/          one folder per page area: the page (e.g. leaderboard/Leaderboard.tsx) and its parts; pages/areas.ts shared
  components/            shared controls; charts/ (one file per chart, shared.ts helpers, index.ts)
site/                    documentation site (#142): content/ (Markdown pages, nav.yaml), build/ (renderer, Vite plugin), src/ (React)
tasks/                   <repo>/<task>/, <repo>/services.yaml, suites.yaml, domains.yaml, collections/*.txt
test/                    unit/ (mirrors src/, no processes), integration/, helpers/, fixtures/
scripts/                 mock-openai.ts, launcher.sh
docker/                  kewmark-as-agent.sh (the image's agent user wrapper), kewbench-agent-helper.py (the entrypoint: root helper that runs it) and kewbench-agent.py (its client), smoke-agent-user.sh and smoke-docker-socket.sh (CI), compose.services.yml (services overlay)
bin/kewbench.js           npm bin entry
```
