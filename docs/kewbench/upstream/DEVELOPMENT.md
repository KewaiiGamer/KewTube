# Development

kewbench runs TypeScript directly on Node ≥ 24 (type stripping, no build step for the backend). The web
UI is React + Vite. Dependencies are kept tiny on purpose: Hono, `yaml`, `zod`, the official Anthropic SDK
(`@anthropic-ai/sdk`, only for the Claude judge) and Node built-ins (`node:sqlite`, `node:test`,
`node:util` `parseArgs`).

## npm scripts

| Script | Runs | Use |
| --- | --- | --- |
| `npm start` | `node src/cli.ts serve` | UI + API + runner |
| `npm run dev` | `serve` with `--watch-path=src` | API that restarts on backend changes |
| `npm run dev:web` | Vite on `:5173` | UI with hot reload; proxies `/api` to `KEWBENCH_PORT` (7420) |
| `npm run build` | Vite build into `web/dist` | Needed before `npm start` serves the UI |
| `npm run docs:dev` | Vite on `:5174` | Documentation site (`site/`) with live reload of `site/content/` and `docs/` |
| `npm run docs:build` | Vite build into `site/dist` | Static docs site; the server serves it at `/docs/` |
| `npm run docs:check` | `scripts/check-site-links.ts` | Fails on a broken page link, heading anchor or repository path in the site, or a page missing from `site/content/nav.yaml` |
| `npm run typecheck` | `tsc --noEmit` for backend and `web/` | |
| `npm run lint:deps` | dependency-cruiser (`.dependency-cruiser.cjs`) and `scripts/check-placement.ts` | Layering rules ([ARCHITECTURE.md](ARCHITECTURE.md#layering-rule)); a few seconds, no processes spawned |
| `npm run lint:unused` | knip (`knip.json`) | Unused files, exports and dependencies; an export used only in its own file is fine |
| `npm run lint:size` | `scripts/size-report.ts` | Files past the size signals (modules ~300, components ~200 lines); warning only |
| `npm run test:unit` | `node:test` on `test/unit/**`, one file at a time, with `test/helpers/no-spawn.ts` | Pure tests: no process, git, Docker or port; **the set to run on Windows** |
| `npm run test:integration` | `node:test` on `test/integration/**`, one file at a time | Tests that spawn (CLI, git, harness CLIs, Docker) or listen on ports; run on Linux, in Docker or in CI |
| `npm test` | `test:unit`, then `test:integration` | All tests |
| `npm run kewbench -- <cmd>` | `node src/cli.ts <cmd>` | CLI |
| `npm run mock-llm` | `scripts/mock-openai.ts` on `127.0.0.1:11434` | Try harnesses without spending tokens |

## Tests

- Runner: `node:test`. Two folders (#127):
  - `test/unit/<mirror of src/>` (`test/unit/scoring/leaderboard.test.ts`, `test/unit/web/route.test.ts`):
    no child process, git, Docker or listening server. `npm run test:unit` loads `test/helpers/no-spawn.ts`,
    which makes every `child_process` call fail the file, and the dependency-cruiser rule
    `unit-tests-start-no-processes` forbids `child_process` and the git fixture there. Safe on Windows.
  - `test/integration/`: everything that spawns (CLI runs, git, verify checks, harness CLIs, Docker) or
    starts a server on a port. On Windows these open many console windows: run them in Docker or CI.
  - Helpers in `test/helpers/`: `app.ts` (`makeApp`, `waitFor`, `processGone`; pure) and `git-fixture.ts`
    (`git`, `makeFixture`: a tiny git repo and task catalog in a temp dir, `KEWBENCH_TEST_TMP` sets
    where; integration only). Data in `test/fixtures/`.
- Tests never call a real provider. They use the deterministic OpenAI-compatible mock
  (`scripts/mock-openai.ts`): a user message line `MOCK_FIX: <shell command>` makes the "model" run that
  command through its shell tool, `MOCK_ANSWER: <text>` makes it write `ANSWER.md`, and
  `MOCK_TOOLS: broken` / `MOCK_TOOLS: context-overflow` script malformed tool calls or a context-length
  400 for the tool-use diagnostics. Process harnesses are
  tested with the fake CLIs in `test/fixtures/` (`fake-claude.sh`, `fake-opencode.sh`, `fake-pi.sh`).
  The Claude judge takes an injectable client (`AnthropicClient` in `src/llm/anthropic.ts`); its tests
  pass a fake one (`test/unit/judge/judge.test.ts`), so no request reaches Anthropic.
- One file: `node --test test/unit/scoring/leaderboard.test.ts` (a unit file: add
  `--import ./test/helpers/no-spawn.ts` to keep the guard).
- Error classification and scoring changes always come with tests (see `test/integration/hardening.test.ts`,
  `test/integration/provider-outage.test.ts`, `test/unit/scoring/leaderboard.test.ts`, `test/unit/runner/requeue.test.ts`).

## Checks before review

GitHub Actions runs two jobs in `.github/workflows/ci.yml` for every pull request and for every push to
`main`; a newer push to the same PR cancels the run in progress. `check` runs `npm ci`, typecheck,
the layering rules (`npm run lint:deps`), unused code (`npm run lint:unused`), the size signals
(`npm run lint:size`, a warning listed in the job summary, never a failure), build, the docs site's links and build (`npm run docs:check`, `npm run docs:build`) and tests on Node 26
on `ubuntu-latest`, as two parallel jobs that split the test files
(two files at once per job; the first runs typecheck, the lint scripts, build and the slow files listed in
`.github/test-shard-1.txt`, balanced by measured time, the second every other file, i.e. all of `test/unit/` and the
remaining integration files; `npm test` locally runs every file, one at a time); the runner has Docker, so the Docker-backed tests in
`test/services.test.ts` run there too (they are skipped only where `docker info` fails), with the
Postgres and Redis images restored from the Actions cache instead of pulled from Docker Hub each run. `docker`
builds the image (without the agent CLIs; straight into the engine's image store when it uses the
containerd image store, otherwise loaded into it; the layer cache is written by pushes to `dev` and
`main` only, pull requests read it) and checks its agent user inside it:
`docker/smoke-agent-user.sh`, `docker/smoke-docker-socket.sh` (as root) and `test/agent-user-docker.test.ts` (skipped everywhere else). Run the
checks locally as well and say in the PR what ran:

```bash
npm run typecheck
npm run lint:deps
npm run lint:unused
npm test                 # on Windows: npm run test:unit, and let CI (or Docker) run test:integration
npm run build
npm run docs:check && npm run docs:build   # when site/content/ or docs/ changed
node src/cli.ts validate <repo>/<task>   # when a task was added or changed
```

A run that is still queued or in progress is not a pass: paste the local results in the PR.

### From Windows: run the checks in a `node:26` container

Windows machines usually have Node 22, which is too old. Run the checks in a throwaway Linux container
instead. The copy keeps the container's `node_modules` off your checkout, and `chmod` restores the exec
bits a Windows checkout loses:

```bash
docker run --rm -v "$PWD":/src:ro -w /work node:26-bookworm bash -c '
  cp -a /src/. /work && rm -rf node_modules web/dist &&
  chmod +x test/fixtures/*.sh scripts/*.sh bin/kewbench.js &&
  npm ci --no-audit --no-fund && npm run typecheck && npm run build && npm test'
```

In Git Bash prefix the command with `MSYS_NO_PATHCONV=1` so `/src` and `/work` are not rewritten. If
shell scripts fail with `bad interpreter` or patches do not apply, the checkout has CRLF line endings:
clone with `git -c core.autocrlf=false clone …` (see [OPERATIONS.md](OPERATIONS.md#troubleshooting)).

## Extending kewbench

| Change | Where |
| --- | --- |
| New harness | One file in `src/harness/` implementing `Harness` from `types.ts`; register it in `src/harness/index.ts` and add its name to `HARNESSES` in `src/config.ts`; document it in [HARNESSES.md](HARNESSES.md) |
| New provider | Configuration only (Settings → Providers, or `kewbench config import`) |
| New API route | The resource's file in `src/server/routes/`; logic goes in a lower layer; its response type in `src/shared/api-types.ts`, checked with `satisfies` in the route |
| New query | A function in the table's repository in `src/db/` and a `Store` method in `src/db.ts` that calls it |
| New task | [TASKS.md](TASKS.md), then `node src/cli.ts validate <repo>/<task>` |

## Web UI components and motion

Pages use the shared components in `web/src/components/` instead of native or one-off controls, so
every dropdown, tab bar and panel looks and behaves the same:

| Component | File | Behavior |
| --- | --- | --- |
| Select (combobox with more than 12 options) | `Select.tsx`, `Popover.tsx` | Opens below or above the trigger (origin-aware), arrow keys, Home/End, Enter, type to filter |
| Menu (row "more actions") | `Menu.tsx` | Arrow keys between items |
| Tabs | `Tabs.tsx` | Indicator slides to the active tab; arrow keys, Home/End |
| Dialog, Drawer | `Dialog.tsx` | Focus moves in and back, Tab stays inside, exit animation before unmount |
| Toast | `Toast.tsx` | Rise and fade, stacked, errors may carry Retry |
| Tooltip, hover card | `Tooltip.tsx` | CSS `:hover` / `:focus-visible` only (never `:focus-within`), so one shows at a time; tooltips are delayed in, instant out |
| Badge, Switch, Bar, KPI tile, Skeleton | `ui.tsx`, `KpiTile.tsx` | KPI numbers cross-fade in place; skeletons pulse, then content fades in |

Every popup, menu and panel closes on Escape (only the top one) and on a click outside
(`use-presence.ts`). Colors come from the tokens in `web/src/styles/tokens.css` (light, dark and
`data-theme`), never from literals in a page.

Motion follows the [transitions.dev](https://transitions.dev) patterns, reimplemented with our tokens
(`--dur-*`, `--ease-*`, `--rise`, `--shift`, `--blur`, `--scale-in`, `--tip-delay`): only `transform`,
`opacity` and `filter` animate, transitions name their properties (never `transition: all`), and under
`prefers-reduced-motion: reduce` every duration and distance is zero and looping animations stop.

## Code rules

The rules for every change and review live in the `kewbench-code` skill,
[`.claude/skills/kewbench-code/SKILL.md`](../.claude/skills/kewbench-code/SKILL.md): KISS > SOLID > YAGNI,
the layering rule ([ARCHITECTURE.md](ARCHITECTURE.md#layering-rule)), fail loud (no swallowed errors),
benchmark integrity (hidden tests stay hidden, attempts stay isolated, error classification is scoring)
and size signals. It also lists the search commands a Reviewer runs.

## Workflow

How work is organized lives in the `kewbench-workflow` skill,
[`.claude/skills/kewbench-workflow/SKILL.md`](../.claude/skills/kewbench-workflow/SKILL.md), summarized in
[`AGENTS.md`](../AGENTS.md):

- Every change starts from a GitHub issue and goes through a pull request on
  [`KewSolutions/kewbench`](https://github.com/KewSolutions/kewbench); issues move across the kewbench
  Project in the KewSolutions org by their `status::*` label.
- Two roles: the **Executor** (issue assignee) writes the change; the **Reviewer** (requested PR
  reviewer) approves and merges. Nobody merges their own PR.
- PRs say `Closes #N` for every issue they resolve, so **merging closes them**; **Miguel validates**
  the merged result on the closed issue and reopens it with what is missing when it is not OK.
- Changes to scoring, pass/fail or a task definition say so in the PR: they change past results.
