# Writing benchmark tasks

A task is a directory under `tasks/` containing a `task.yaml`. Its id is its path relative to `tasks/`
(for example `tasks/paymentgateway/order-line-vat-rounding/` has id `paymentgateway/order-line-vat-rounding`). How checks
become a score and when an attempt is excluded is in [SCORING.md](SCORING.md); the full attempt
lifecycle is in [ARCHITECTURE.md](ARCHITECTURE.md#life-of-an-attempt).

```
tasks/<repo>/<task-name>/
  task.yaml          # required: metadata, prompt, setup, checks
  solution.patch     # reference solution (git diff, applied at repo root) — used by `kewbench validate`
  tests/             # HIDDEN files, copied into the workspace AFTER the agent finishes (paths mirror the repo)
  overlay/           # VISIBLE files, copied into the workspace BEFORE the agent starts (optional)
  bug.patch          # optional patches applied before the agent starts (e.g. an injected bug)
```

## Lifecycle of one attempt

1. The repo is mirrored once (`data/cache/repos`), and `ref` is exported (no git history, so agents cannot peek at future commits).
2. `setup` commands run once per (repo, ref, setup) and the result is cached as a template (`data/cache/templates`). Put dependency installs here: they are the only ones the checks see (see [Dependency and cache directories](#dependency-and-cache-directories)). The template is then sealed: no file in it is group or world writable, and a manifest of it (path, type, mode, size, mtime of every entry) is recorded in `.kewmark/manifest`.
3. For each attempt the template is copied into a fresh workspace, `patches` are applied, `overlay/` is copied, `prepare` commands run, and everything is committed as the base snapshot. Tasks with [services](#services-databases) first get their own Postgres/Redis containers.
   A Python virtualenv in the template (any directory with a `pyvenv.cfg` at the repo root or one level below, e.g. `.venv`) is relocated to the workspace: the absolute template paths in its entry points (`pip`, `pytest`, …), `activate` scripts and `.pth` files are rewritten to the workspace path. The rewrite never follows a symlink, at any level of the venv. Whatever an agent installs stays in its workspace (and is discarded before the checks); the template stays as `setup` built it.
4. The agent (harness + model) gets the prompt and works in the workspace until it stops or times out. In the Docker image it runs as an agent user of its own (`kewmark-agent-<n>`), which can write only the workspace, the attempt's `tmp/` and a HOME of its own ([OPERATIONS.md](OPERATIONS.md#agent-user)); every process of that user is killed and everything is handed back to kewbench before step 5.
5. kewbench records the diff vs. the base snapshot, resets [dependency and cache directories](#dependency-and-cache-directories) to the template's, restores protected files (`unchanged`), puts back [files the repo's `.gitignore` ignores](#files-the-repos-gitignore-ignores) to the starting code's, removes [test configuration the agent added](#test-configuration-the-agent-adds), copies `tests/` into the workspace (overwriting agent files with the same path), and runs `checks` in order.
6. Score = weighted mean of the evaluated check scores. The attempt **passes** when every `required` check passes. A check that cannot be evaluated (a judge without a judge model, or a check that throws, e.g. an invalid regex) is left out of the score; if it is `required`, the attempt ends as an infra error (excluded from scores) instead of failing.

## task.yaml

```yaml
title: Round platform fees half-up to the cent
repo: KewaiiGamer/paymentgateway      # owner/name on GitHub, any git URL, or a local path
ref: 3f2a9c1                           # commit the workspace starts from (full or short sha, or a branch)
private: true                          # private repo: on GitHub it needs a GitHub token (docs/CONFIGURATION.md#github), else left out of runs
source: "commit 8b1e0d2 (feat: fee rounding)"   # provenance, never shown to agents
category: bugfix                       # feature | bugfix | refactor | tests | qa | debug | perf | docs | review
difficulty: medium                     # easy | medium | hard | expert
language: typescript
tags: [payments, money]
# collection: external-curated         # optional, derived when absent (see Collections)
# license: "…"                         # optional: license of content imported from a dataset
# domains: [backend-api]               # optional, added to tasks/domains.yaml (see Knowledge areas)
timeoutSec: 1200                       # agent wall clock (default from config, 1800)

prompt: |
  Write it like a good GitHub issue. Describe the observable behavior that is wrong or missing,
  and name every interface the hidden tests rely on (file path, exported name, signature),
  but do not give away the implementation.

setup:                                 # cached; runs at the repo root
  - pnpm install --frozen-lockfile --ignore-scripts
setupTimeoutSec: 1200
patches: []                            # e.g. [bug.patch]
prepare: []                            # cheap per-workspace commands after patches
solution: solution.patch
env: { TZ: UTC }                       # extra env for setup/prepare/checks

checks:
  - name: hidden tests
    run: pnpm vitest run src/lib/fees.kewmark.test.ts
    weight: 3
  - name: existing fee tests
    run: pnpm vitest run src/lib/fees.test.ts
    weight: 1
  - name: typecheck
    run: pnpm tsc --noEmit
    weight: 1
    required: false                    # affects score, not pass/fail
  - name: tests untouched
    unchanged: ["src/**/*.test.ts"]    # fails if the agent edited these files
```

### Source date

A task's **source date** is the committer date of its `ref`, read from the git mirror in
`data/cache/repos/` and cached in `data/cache/task-sources.json` (by repo and sha; a branch `ref` is read
again each time). It is never written to `task.yaml`, so task hashes and past results do not change.
kewbench only reads mirrors that already exist and never clones or fetches for it: until a run or
`kewbench validate` has cloned the repo, the date is unknown. A lookup that finds nothing is not
repeated until the mirror is fetched again. It appears as `sourceDate` in `GET /api/tasks` and on the
Tasks page when at least one contestant has `checkpoint` information (otherwise `null`, and no git
lookup is made), and drives the `trainedUntil` rule of the
[contamination check](SCORING.md#contamination). Abbreviated shas in `source` other than the ref
(`commit 8b1e0d2 (…)` for the upstream fix of a mined task) name the task's solution commits for that
check, so keep them in `source`; the ref itself (`injected bug on aed6410`) never counts as solution
evidence.

### Check kinds (exactly one per check)

| key | passes when |
| --- | --- |
| `run: <shell>` | the command exits 0 (and output matches `expectOutput` regex, if set). `timeoutSec` default 600. Runs with `PYTHONSAFEPATH=1`: see [below](#test-configuration-the-agent-adds). `static: typecheck` or `static: lint` marks the repo's own type check or linter for the [static-quality metric](SCORING.md#static-quality-and-answer-completeness) (single `tsc`, `eslint`, `ruff`, `mypy` … commands are recognized without it); it does not change how the check is scored. |
| `answer: {patterns, forbid}` | every regex in `patterns` matches the answer file (default `ANSWER.md`) and no `forbid` regex does. Partial credit per pattern. Case-insensitive unless `caseSensitive: true`. |
| `unchanged: [globs]` | existing files matching the globs are **restored to their original version before any check runs**, so agent edits to them (weakened assertions, or harmless appended regression tests) are discarded rather than graded. The check itself passes unless restoring fails. New files the agent adds are left alone, except [test configuration](#test-configuration-the-agent-adds) and [files the repo's `.gitignore` ignores](#files-the-repos-gitignore-ignores), which are always removed. |
| `judge: {rubric, threshold}` | the configured judge model scores the diff/answer ≥ threshold (0–10). Skipped (not counted) when no judge is configured or the judge request fails (provider down, misconfigured); give it `required: false` unless every run has a judge. A judge reply without a valid JSON verdict fails the check: the agent's output is part of the judge prompt, so it must not be able to talk its way out of a verdict. While Claude judges (Settings → Judge) Claude grades it (structured output); a refusal fails it the same way ([SCORING.md](SCORING.md#claude-as-quality-judge-not-part-of-the-score)). |

### Test configuration the agent adds

Test runners pick up some files by name and let them change how a run behaves: a `conftest.py` with a
`pytest_runtest_makereport` hook can report every failing test as passed. So before the checks run,
kewbench **deletes every file the agent added** (not in the starting code, whatever the workspace's
`.gitignore` says) whose name, in any directory, is one of:

| Runner | File names |
| --- | --- |
| pytest / Python | `conftest.py`, `pytest.ini`, `.pytest.ini`, `pytest.toml`, `.pytest.toml`, `pyproject.toml`, `setup.cfg`, `tox.ini`, `sitecustomize.py`, `usercustomize.py` |
| jest / vitest / babel | `jest.config.*`, `vitest.config.*`, `vitest.workspace.*`, `vite.config.*`, `babel.config.*`, `.babelrc`, `.babelrc.*` |
| npm / pnpm / Yarn | `.npmrc`, `pnpm-workspace.yaml`, `.pnpmfile.cjs`, `.pnpmfile.mjs`, `.yarnrc`, `.yarnrc.yml` (`node-options` / `nodeOptions` with `--require …` run code in every `npm` / `pnpm` process, pnpm runs the pnpmfile's hooks, Yarn's `yarnPath` / `yarn-path` replaces Yarn with a script of the repo's) |

Hidden checks therefore run with the test configuration of the starting code plus the task's own
`tests/` files (copied in afterwards, so a hidden `conftest.py` is kept). The removal is logged in
`verify.log` and is no check of its own: the agent is neither penalized nor credited, the file is
simply not there (it stays in `diff.patch`). The agent's other new files, source and tests alike, are
kept, unless the repo's `.gitignore` ignores them ([below](#files-the-repos-gitignore-ignores)). Files
that exist in the starting code (`package.json`, an existing `conftest.py`) are not covered by this
rule: protect them with an `unchanged` check. The exception is the package manager configuration of
the starting code (the npm / pnpm / Yarn names in the table, in any directory): an edit to it or its
deletion is undone before the checks, with or without an `unchanged` check, and logged in
`verify.log` (#55). A solution that needs a new or changed `pnpm-workspace.yaml` (a new workspace
package, a catalog entry) therefore fails; such a change belongs in the task's `patches`. `kewbench
validate` reports a reference solution that adds such a file or edits one of the starting code.

Two ways around this rule end the attempt as **failed** (score 0, counted against the agent): a new
directory that is a git repository of its own (git lists only the directory, never the files inside
it), and a symlink anywhere on the path of a hidden test file (copying the hidden tests through it
would put them in a directory of the agent's choosing, next to its own `conftest.py`).

`run` checks also get `PYTHONSAFEPATH=1` (Python ≥ 3.11), so `python -m pytest` does not put the
current directory first on `sys.path`: a `pytest.py`, `_pytest/` or `pluggy/` the agent leaves in the
workspace root cannot replace the runner. A check whose tests import from the repo root needs
pytest's `-o pythonpath=.` (applied after pytest and its plugins are loaded); a task can turn the
variable off with `env: {PYTHONSAFEPATH: ''}`.

`run` checks get a **HOME of their own** (#55): a new, empty directory per attempt in the
attempt's `check/` dir (`check/check-home-*`, removed with the attempt's temp dir), with `XDG_CONFIG_HOME` and
`XDG_CACHE_HOME` inside it. Without an agent user the agent shares kewbench's HOME (in Docker it gets
one of its own per attempt, #56), and whatever it writes to a HOME the checks used would reach them: a `~/.npmrc` with `node-options=--require …` runs its code in every
`npm` / `npx` process, and pnpm's and Yarn's user config, `go env -w` settings, pip's config
(`~/.config/pip/pip.conf`) and Python's user site-packages (`~/.local/lib/python3.*`) would too. npm's
user and global config (`NPM_CONFIG_USERCONFIG`, `NPM_CONFIG_GLOBALCONFIG`) point at empty files in
that HOME, and `NODE_OPTIONS` is empty. `PYTHONDONTWRITEBYTECODE=1` keeps Python from writing `.pyc`
files: the checks run on the workspace's copies of the template's dependencies, and should a path
still lead into the template, its manifest would count a new `__pycache__` as a change (#56).
What this means for a task:

- Checks run the tools `setup` installed in the workspace (`npx vitest`, `pnpm jest`, `go test`,
  `.venv/bin/python -m pytest`), which need neither the network nor a warm cache. npm's own cache
  (`~/.npm`, unless `npm_config_cache` is set, as in the Docker image) starts empty, so a check that
  makes `npx` download a package would download it on every attempt: install it in `setup` instead.
- **pnpm runs the version on `PATH`.** `XDG_DATA_HOME`, `PNPM_HOME` and `COREPACK_HOME` are fresh
  directories in that HOME too, and pnpm's version switching is off
  (`npm_config_manage_package_manager_versions=false`, `PNPM_CONFIG_PM_ON_FAIL=ignore`): a
  `packageManager: pnpm@10.33.0` field would otherwise make pnpm run the copy of that version it
  downloaded into the server user's `~/.local/share/pnpm/.tools`, which an agent running as kewbench
  can replace. Checks
  that run a workspace tool through pnpm (`pnpm vitest`, `pnpm jest`) do not need the pinned version;
  pnpm may print that the project wants another one. npm prints
  `Unknown env config "manage-package-manager-versions"` in `npm` checks for the same reason.
- **Go builds from scratch and checks its module cache.** `GOCACHE` (Go's build and test-result cache)
  is a fresh directory, so the first Go check of an attempt compiles the standard library and the
  dependencies again (later checks of the same attempt reuse what it built). The module cache
  (`GOPATH` / `GOMODCACHE`, as `setup` filled it) is kept, so the checks need no network. An agent
  user has a module cache of its own (filled from kewbench's, read-only), but an agent running as
  kewbench can write kewbench's: before the agent starts and again before the checks, kewbench
  runs `go mod verify` (offline, `GOPROXY=off`) in every module of the starting code (each `go.mod`
  the repo has at the task's commit, outside `vendor/` and `testdata/`; a module with a
  `vendor/modules.txt` is skipped, since Go builds it from `vendor/`, which is in the diff). It finds
  a module whose files no longer match the hash recorded when they were downloaded, and every build
  checks that hash against the repo's `go.sum`. A failure before the agent starts is an infra error
  (an earlier attempt changed the cache: clear it); a failure after it is a **failed** attempt
  (score 0), unless kewbench's own disk is at fault. `kewbench validate` reports a task whose modules do
  not verify (usually a `setup` that did not download every module the checks build). Without `go` on
  `PATH` nothing is verified, and `verify.log` says so.
- Settings in kewbench's own HOME (`~/.npmrc` registries, `go env -w`, `~/.gitconfig`) do not reach the
  checks either. A task that needs one sets it in its `env`, which comes last.

What this does **not** cover, so read the diff of a suspicious pass:

- **Directories a check puts on `sys.path` through `PYTHONPATH`**: with `PYTHONPATH=src`, a `src/pytest.py`
  replaces pytest. Use pytest's `-o pythonpath=src` instead, as every bundled task does.
- **The code under test fooling the runner**: a Go `TestMain` in a new `_test.go` file, code that
  detects the test run.
- **Files that run as part of the toolchain but are in the diff**: a committed `.yarn/releases/*.cjs`
  (the Yarn that `yarnPath` points at) or `.yarn/plugins/`, an edited `go.sum` together with the
  module cache.
- **Writes outside the workspace, without the agent user.** In the Docker image the agent runs as
  an agent user of its own (#56, [OPERATIONS.md](OPERATIONS.md#agent-user)) and cannot write anything the
  checks use outside its workspace; the checks run as that user too, so the agent's code they run
  cannot reach kewbench's environment, database or templates either. Local runs
  without Docker (`KEWBENCH_AGENT_USER` unset) run the agent as kewbench's own user, so it can write what
  the checks still use: the templates in `data/cache/templates` that workspaces and the reset below
  copy from (a change found by the template's manifest fails the attempt and the template is rebuilt,
  but an agent can put sizes and mtimes back), `node_modules/` files that are hard links into pnpm's
  store, a Go toolchain that `GOTOOLCHAIN` downloaded into the module cache, or npm's built-in config
  next to the npm install when it is writable; and its HOME is shared by every attempt that runs after
  it. The `bwrap` sandbox ([HARNESSES.md](HARNESSES.md#fairness-notes)) hides the task catalog, the
  data dir, the git mirrors and the templates, but HOME and `data/cache` (pnpm's store, Go's and npm's
  caches) stay writable under it.

### Files the repo's .gitignore ignores

A file the repo's `.gitignore` ignores can still be loaded by the code under test: dateutil ignores
`src/dateutil/_version.py`, which its `__init__.py` imports, so an agent that writes one could patch
pytest's reporting from there and pass every test (a `config.local.js` or a `.env` the code reads
works the same way). kewbench therefore treats ignored files as part of the environment, not of the
solution (#54):

- **They are in the diff.** The base snapshot and `diff.patch` take every file of the workspace, the
  ones its `.gitignore` files ignore included, outside the
  [dependency and cache directories](#dependency-and-cache-directories). Ignored files the starting
  code has (build outputs of `setup`, a `.env` pointed at the task's services) are part of the base.
- **They are reset before the checks.** Every new file the `.gitignore` files ignore is deleted, and
  every ignored file of the starting code the agent changed or deleted is put back to its starting
  version. Both are logged in `verify.log`. A solution that needs a new ignored file therefore fails,
  like one that needs a package the agent installed; build outputs the checks need must be built by
  the checks (or by `setup`). `kewbench validate` reports a reference solution that adds or edits such
  a file.

What counts as ignored follows the workspace's `.gitignore` files as the agent left them (git's
user-level ignore file is not used). An agent that removes a line from `.gitignore` keeps its file,
but both the `.gitignore` edit and the file are in `diff.patch`, like any other change to the code.
A file the repo commits at the task's `ref` is never treated as ignored, even when a `.gitignore`
pattern matches it (a committed `dist/` bundle, a force-added `config.local.js`): it is part of the
code, and the agent's edits to it are kept and counted like any other.
`git status` in the agent's workspace no longer lists ignored files of the starting code as ignored:
they are committed in its `.git` like the rest of the base.

In `diff.patch`, ignored files come **after** the rest of the diff, and they are not counted in the
diff statistics (`filesChanged`, `linesAdded`, `linesRemoved`): a judge check reads the start and the
end of a long diff, so a large build output must not push the code changes out of it. Two things
follow for task authors and reviewers:

- Ignored files of the starting code show in `diff.patch` (and in the UI and a judge's prompt) when
  the agent edits or deletes them, with their starting content: a `.env.test` with the throwaway
  credentials of a service, for example. Do not put real secrets in what `setup` writes.
- An agent that builds into an ignored directory (`dist/`, `build/`, `coverage/`) adds every file of
  it to the snapshot and the diff, which costs time and disk on each attempt; a diff too long for
  kewbench to read whole (tens of MB) fails the attempt. Build outputs the checks need are better built
  by the checks.

### Dependency and cache directories

kewbench leaves dependency directories and caches out of the diff: `node_modules/`, `.pnpm-store/`,
`.venv/`, `venv/`, `__pycache__/`, `.pytest_cache/`, `.next/`, `.turbo/`, `.gradle/`, `.mypy_cache/`,
`.ruff_cache/`, `*.tsbuildinfo` and Yarn Plug'n'Play's `.pnp.cjs`, `.pnp.loader.mjs`, `.yarn/cache/`,
`.yarn/unplugged/` and `.yarn/install-state.gz` (`DEFAULT_EXCLUDES` in `src/runner/workspace.ts`; the
rest of `.yarn/`, such as a committed `.yarn/releases/`, is in the diff). Whatever the
agent changes there does not show in `diff.patch`, yet the checks would use it: an edited
`site-packages/_pytest/`, a `.pth` or `sitecustomize.py` in `site-packages`, a replaced
`node_modules/.bin/vitest`, a `tests/node_modules/vitest/` that Node resolves before the root one,
planted bytecode in `__pycache__/`, a `*.tsbuildinfo` that tells `tsc` nothing changed. So after the
agent stops and before anything else is done to the workspace, kewbench **resets them to the
template's** (#52), after checking that the template still matches the manifest recorded when it was
built (#56). A template that changed before the agent started is an infra error; one that changed
while it ran fails the attempt when the agent runs as kewbench's own user (it could have written the
template), and is an infra error with the agent user (it could not). Either way the template is
built again for the next attempt that uses it:

1. The attempt's temp dir (`tmp/`, the `TMPDIR` the agent and the checks share) is emptied: test
   runners cache there, and jest's transform cache (`$TMPDIR/jest_*`) rewritten by the agent turns a
   failing test into a passing one.
2. Every path with one of these names is deleted from the workspace, at any depth, without descending
   into one once found and without following symlinks (a symlink with such a name is deleted itself,
   never its target).
3. The template's own (found the same way) are copied back to the same relative paths, in one
   `cp -a --reflink=auto --parents`, so hard links between them (pnpm's `node_modules/.pnpm` and an
   in-project `.pnpm-store`) survive.
4. The virtualenvs among the paths just copied back are relocated to the workspace again, without
   following symlinks. Only those: a `pyvenv.cfg` the agent left elsewhere, next to a `bin/` that
   links into the template, would otherwise have the shared template's files rewritten.

What was restored and what was deleted (paths the template does not have) is logged in `verify.log`,
with the temp dir. Checks therefore run with the dependencies `setup` installed and the caches the
template had, the same as the base the agent started from, within the limits listed under
[what the test configuration rule does not cover](#test-configuration-the-agent-adds) (writes
outside the workspace without a sandbox):

- **Packages the agent installs are discarded.** A solution that `pip install`s or `npm install`s a
  library and uses it fails, as it would in a CI that does not install it. Dependencies a task needs
  go in its `setup` (Go modules live in the module cache, outside the workspace; `go.mod` / `go.sum`
  changes show in the diff).
- **Caches are reset, not kept.** Every cache in the list is rebuilt by its tool when missing
  (Python recompiles bytecode, pytest recreates `.pytest_cache`, `tsc` re-checks), so deleting the
  agent's copy cannot fail a legitimate check; caches the template had (built by `setup`) are restored
  rather than deleted, so a check that relies on one sees the same state as `kewbench validate`.
- A file or symlink where a restored directory's parent goes (`pkg -> elsewhere` when the template
  has `pkg/node_modules`), or a directory the restore cannot read or delete, fails the attempt (score
  0, the agent's doing), unless kewbench's own data dir is not writable either (infra). A template that
  is missing or unreadable is infra.

`kewbench validate` applies the same step to the baseline and to the reference solution (emptying the
temp dir they share in between), and reports a solution patch that writes or renames a file into one
of these directories (it fails the checks once they are reset).

The step costs a few seconds per attempt, measured with real templates (Docker Desktop volume, no
reflink, three runs each):

| Template | Dependency dir | Size | Restore |
| --- | --- | --- | --- |
| `click` | `.venv` | 40 MB, 2.7k entries | 0.4–0.5 s |
| `jinja` | `.venv` | 47 MB, 3.2k entries | 0.5–0.6 s |
| `reselect` (yarn) | `node_modules` | 194 MB, 16k entries | 2.2–2.7 s |
| `ms` (pnpm) | `node_modules` | 237 MB, 12k entries | 2.3–2.9 s |
| `luxon` (npm) | `node_modules` | 168 MB, 25k entries | 4.5–5.4 s |
| `chi` (Go) | none | — | < 0.01 s |

### Test counts

For `run` checks kewbench also records how many individual tests passed, failed and were skipped, read
from the test summary printed **last** in the check's output, whatever the runner (ANSI colors
ignored). It never changes the check's result; see
[SCORING.md](SCORING.md#test-pass-rate-not-part-of-the-score). Recognized runners:

| Runner | Summary read | Notes |
| --- | --- | --- |
| node:test | `ℹ tests` / `ℹ pass` / `ℹ fail` … (spec) or `# tests` / `# pass` … (TAP) | canceled count as failed, todo as skipped |
| vitest | `Tests  1 failed | 7 passed | 1 skipped (9)` | todo counts as skipped; failed at least as many as `Test Files … failed` |
| jest | `Tests:       1 failed, 1 skipped, 7 passed, 9 total` | todo counts as skipped; failed at least as many as `Test Suites: … failed` |
| pytest | `== 1 failed, 7 passed, 1 skipped in 0.12s ==` (also `-q`) | errors count as failed, xfailed as skipped, xpassed as passed |
| go test | `--- PASS: Name (0.00s)` / `--- FAIL:` / `--- SKIP:` lines | only with `-v`; leaf tests only, per package (a parent of subtests is not counted); `FAIL pkg [build failed]` counts as one failure |

Rules that keep a failed check from reading as "all tests passed":

* A test file that fails to load (vitest) or a suite that fails to run (jest) fails no test, so the
  failed count is at least the number of failed files / suites.
* If the command exited non-zero but the summary shows no failed test (a crash after the summary, a
  failed build step), one failure is added for it.

Limits:

* With several runners in one check (`npm test && pytest`), only the summary printed last counts; split
  them into separate `run` checks to count both.
* Text printed by the code under test can imitate a summary. A fake summary printed before the runner's
  own is ignored (the runner's comes last); for go, only lines in go's exact result format count, but a
  test could still print one. The counts are a reading aid, not evidence.
* Any other output gives no counts; they are never guessed. Run Go tests as `go test -v ./...`: plain
  `go test` only lists failures, so kewbench records nothing for it.

## Task styles that work well

* **Mined feature** — pick a real commit that added behavior plus unit tests. `ref` = the commit's parent.
  Hidden tests = the commit's test files. `solution.patch` = the commit's non-test changes. The prompt
  describes the feature like an issue, including the exact exports the tests import.
* **Injected bug** — `ref` = a recent commit, `bug.patch` breaks something subtle, the prompt reports the
  symptom (like a bug report). Hidden tests pin the correct behavior. `solution.patch` = reverse of `bug.patch`.
* **Code comprehension (qa)** — no setup needed. The prompt asks a question about the codebase whose
  answer can be checked with a few regexes (file paths, function names, numbers). The agent writes `ANSWER.md`.
* **Write tests (mutation-graded)** — `patches` remove the tests of a module (or it has none), the
  prompt names the test file to write and lists the behaviors it must pin. Hidden checks run the
  agent's file on the current code (must pass), on an equivalent rewrite of the module (must pass, so
  a test that pins how the code is written fails) and on one mutant per behavior (must fail), through
  `kewmark-mutants/mutate.mjs` in the task's `tests/`. Each check names an opaque case
  (`kewmark-mutants/cases/<id>.json`: expected outcome, files to swap, test command); the first run
  moves the directory out of the workspace into `$TMPDIR/kewmark-mutants-store` and hides it while the
  tests run, so the tests never see the mutants or the expected outcome. It swaps the files, runs the
  command in its own process group (killed whole on timeout), puts the originals back and checks the
  outcome. An `unchanged` check keeps the module itself as it was. The same helper grades a
  *regression test*: with every component file put back to the buggy starting code (and to a second,
  differently written version of the bug) the agent's test must fail, and with a differently written
  fix it must pass.
* **Flaky test** — `patches` make a test file depend on shared state or order; the checks run it in
  order, each fragile test alone (`-t`, `expectOutput` on the passed count) and shuffled with fixed
  seeds, and mutants of the code under test keep the agent from weakening the assertions.

### Scaffold from a commit

```bash
node src/cli.ts scaffold KewaiiGamer/proxy-server-gb 6581fae bandwidth-domain-ip
```

creates `tasks/proxy-server-gb/bandwidth-domain-ip/` (that task started from this commit; `--force`
overwrites an existing `task.yaml`) with `ref` = the commit's parent, the commit's test
files under `tests/`, its other changes (minus lockfiles) as `solution.patch`, and a `task.yaml` with TODOs
for the prompt and checks. Fill those in, then validate.

## Rules for fair, robust tasks

* Hidden tests must be deterministic, need no network, database, Docker or secrets, and finish in < 2 minutes.
* Run only the relevant test files in checks, not the whole suite.
* The prompt must mention every name the hidden tests depend on. An agent that implements the described
  behavior in a reasonable way must pass.
* Name hidden test files so they cannot collide with files an agent would create (e.g. `*.kewmark.test.ts`).
* Always validate:

```bash
node src/cli.ts validate <task-id>     # baseline must FAIL, base + solution.patch must PASS
```

Add `--keep` to keep the validation workspaces under `data/validate/` for debugging. `validate` also
records which checks pass on the starting code and with the reference solution: an attempt that later
fails one of them "broke existing tests" ([SCORING.md](SCORING.md#quality-metrics-not-part-of-the-score)).
Give a code task a `run` check of the repo's existing tests around the change, so that metric covers it.

## Public task set

Tasks tagged `public` (`private: false`) run on public GitHub repos owned by well-known
organizations, so anyone can clone them without a GitHub token. They show how a model does on code
it was not fine-tuned on, next to the private tasks. The set mixes injected bugs, features and fixes
mined from real commits, debugging tasks and code-comprehension questions in TypeScript, JavaScript,
Go and Python, from easy to expert. Dependencies are installed once per repo and commit (the cached
template); after that each attempt starts from a copy and the checks run offline. Python setups pin
every package and install with `--no-deps`, so no dependency can pull a released copy of the
project under test into `.venv`.

- **Easy / medium** (small repos: `vercel/ms`, `pillarjs/path-to-regexp`, `google/uuid`,
  `uber-go/multierr`, `pallets/itsdangerous`, `pallets/click`): one function or one rule to fix or
  add. A strong model solves them all, so they check that a contestant works rather than rank it.
- **Frontend and testing** (`reactjs/react-tabs`, `pmndrs/zustand`, plus `vercel/ms`; all MIT): React
  components, accessibility (ARIA links, keyboard navigation, manual activation), component and store
  state, and test work: writing tests graded by mutants, fixing an order-dependent test, finding the
  bug behind a failing test, writing a regression test before the fix, and questions about each
  repo's test setup. Tagged `react`, `accessibility`, `state-management` or `testing`, which
  `tasks/domains.yaml` maps to the `frontend` and `testing` areas.
- **Hard / expert** (medium-size repos: `moment/luxon`, `reduxjs/reselect`,
  `go-chi/chi`, `hashicorp/golang-lru`, `pallets/jinja`, `dateutil/dateutil`): a feature that
  spans several modules, a caching or concurrency bug reported only by its symptom, a fix in a
  parser and code generator. The hidden tests pin many cases each, so a partial fix fails, and the
  repo's own tests are a required check, so a fix that breaks existing behavior fails too.

Every public task also protects the test-runner configuration of the starting code (`pyproject.toml`,
`tox.ini`, `conftest.py`, … for Python; `package.json`, `jest.config.*`, `vitest.config.*` for
JavaScript) with an `unchanged` check, and kewbench removes any such file the agent adds, so an agent
cannot pass by changing the test configuration in the repo. Dependency directories (`.venv`,
`node_modules`) are reset to the template's before the checks (see
[Dependency and cache directories](#dependency-and-cache-directories)); the Python tasks put `src` on
the path with `-o pythonpath=src`, after pytest is loaded (see
[Test configuration the agent adds](#test-configuration-the-agent-adds)).

**Contamination limit.** These repos, their issues and their fixes are public: the upstream fix of a
mined task is in later releases, package caches and very likely in model training data, and an
injected bug is the reverse of code the model has seen. kewbench keeps the fix out of the workspace
(no git history, no released copy in `.venv`), but cannot control what a model memorized. Read
public results as "can this contestant do it" under weak contamination control, not as a clean
comparison between models; keep held-out private tasks for that.

```bash
node src/cli.ts run -c <contestant> -s public         # the whole public set
node src/cli.ts run -c <contestant> -s public-hard    # only the hard and expert public tasks
node src/cli.ts run -c <contestant> -s public-smoke   # two qa tasks, no dependency install
```

Suite filters combine their fields with AND, while the values inside one field are alternatives:
`public-hard` is `filter: { tags: [public], difficulties: [hard, expert] }`. The `hard`
and `expert` suites include the public hard tasks as well.

A new public task lives in `tasks/<repo-name>/<task>/` like any other, sets `private: false`, adds
`public` to its `tags`, pins `ref` to a full commit sha and says in `source` what it was built from
(upstream commit, or "injected bug in …").

## Collections

Every task belongs to one **collection**, which says where its code comes from, so a run can measure a
model on the team's code and on code it was never tuned for, side by side:

| Collection | Tasks | How a task gets it |
| --- | --- | --- |
| `kewsolutions` | Tasks on the team's own repositories | Default: every task without the `public` tag |
| `public-oss` | Tasks written for kewbench on public open-source repositories ([public task set](#public-task-set)) | Derived from the `public` tag |
| `external-public` | Tasks imported from public benchmarks ([below](#importing-public-benchmarks)) | `collection: external-public`, written by `kewbench import` |
| `external-curated` | Tasks mined with `scaffold` from recent commits of well-known open-source repositories | `collection: external-curated` in the task |

The collection of existing tasks is derived when they load and never written to `task.yaml`, so no
task hash changes and no result goes stale. A task that sets `collection` keeps it whatever its tags
say; adding or changing the field edits `task.yaml`, so that task's earlier results become stale.

- Built-in suites `collection:<name>` (for collections that have tasks), and a `collections` field in
  suite filters (`filter: { collections: [public-oss, external-public] }`).
- The Tasks page filters by collection; New run picks tasks by collection; each run records the
  collections its tasks covered (`collections` on `GET /api/runs/:id`, shown on the run page).
- The leaderboard's *Collections* tab and Compare's *Breakdown → Collection* show each contestant's
  score per collection side by side ([SCORING.md](SCORING.md#per-collection-and-per-area-results)).
- `external-public` tasks count as **possibly seen** for every fine-tuned checkpoint in the
  [contamination check](SCORING.md#contamination), and the Tasks page marks them *likely seen*:
  public benchmarks and their fixes are in training sets. Read their scores as "how this contestant
  compares with others on a well-known benchmark", never as held-out results.

## Importing public benchmarks

`kewbench import <benchmark>` turns instances of a public benchmark into tasks of the `external-public`
collection, then validates each one and **removes every task that is not valid** (the baseline must
fail, the reference solution must pass), so only working tasks are kept:

```bash
node src/cli.ts import swe-bench-verified --ids-file tasks/collections/swe-bench-verified.txt
node src/cli.ts import swe-bench-verified --repos django --limit 10
node src/cli.ts import swe-bench-verified --ids django__django-15851,sympy__sympy-23534 --out /tmp/swe
node src/cli.ts import multi-swe-bench --ids-file tasks/collections/multi-swe-bench.txt
```

| Flag | Meaning |
| --- | --- |
| `--ids <id>,…`, `--ids-file <file>` | Instances to import (a file has one id per line; `#` starts a comment) |
| `--repos <repo>,…` | Only these repositories (`django/django` or `django`) |
| `--limit <n>` | At most `n` importable instances, in dataset order |
| `--out <dir>` | Where to write the tasks (default the tasks dir) |
| `--force` | Replace tasks that already exist; when the new version is not valid, the previous one is put back |
| `--keep-invalid` | Keep tasks that fail validation (to debug them); `--keep` keeps the validation workspaces |

It needs the network (Hugging Face and GitHub) and the toolchains of the Docker image (Python 3, Node,
pnpm, Go, git),
like `validate`, so run it on the server. The container mounts the task catalog read-only, so write
the tasks to the data volume and copy them into the checkout's `tasks/`, then **↻ Reload from disk**:
`docker compose exec -u kewmark kewbench node src/cli.ts import … --out /data/imported`, then
`docker compose cp kewbench:/data/imported/. tasks/`.
With agent users ([OPERATIONS.md](OPERATIONS.md#agent-user)) it validates like `validate`: the checks
run as the validation user, one validation at a time (while another `validate` or `import` runs
its checks, it refuses to start). The imported checks only use paths inside the workspace
(`.venv/bin/python`, `node_modules/.bin`, `tests/`; Go uses its module cache read-only), which the checks' user owns while they run. It
exits 1 when an instance could not be written or a task is not valid. Requests the Hugging Face
servers refuse for now (429, 5xx) are retried with a growing wait (2, 4, 8, 16 s, or `Retry-After`).
Tasks land in
`tasks/<repo>/swe-bench-<number>/` (Multi-SWE-bench: `tasks/<repo>/multi-swe-bench-<number>/`); commit the ones you keep like any other task.
`tasks/collections/swe-bench-verified.txt` is a curated list of 30 instances (Django, sympy, pytest,
Flask; small test patches) to start from.

### SWE-bench Verified

[SWE-bench Verified](https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified) has 500
human-validated GitHub issues from 12 Python repositories (split `test`, read through the Hugging Face
datasets server, no token). The rows come from the dataset's parquet export: `source` records both the
dataset commit and the export's (`<commit> (parquet export <commit>)`). An `instance_id` or `repo`
that is not a plain name, or a test patch path that is absolute, starts with `-` or contains `..`, is skipped. Each row
maps to a task:

| Dataset field | Task |
| --- | --- |
| `repo`, `base_commit` | `repo` (GitHub) and `ref` |
| `problem_statement` | The prompt, inside kewbench's instructions (where the virtualenv is, how to run tests, do not edit the tests). `hints_text` is not used, as in SWE-bench |
| `test_patch` | Hidden tests: each file of the patch with the patch applied to `base_commit`, under `tests/`, copied in after the agent stops |
| `FAIL_TO_PASS` | Required `run` check *FAIL_TO_PASS tests* (weight 3): exactly those tests |
| `PASS_TO_PASS` | Required `run` check (weight 1): those tests, or the test files of the test patch when some are named by their docstring (Django) or there are more than 200 |
| `patch` | `solution.patch` |
| `difficulty` | `<15 min fix` easy, `15 min - 1 hour` medium, `1-4 hours` hard, `>4 hours` expert |
| `instance_id`, `version`, dataset revision | `source` (provenance, never shown to agents) and a comment at the top of `task.yaml` |

An `unchanged` check protects the repository's existing tests and its test-runner configuration
(`conftest.py`, `pytest.ini`, `tox.ini`, `setup.cfg`, `pyproject.toml`, minus files the reference
solution edits). Tasks are tagged `swe-bench-verified` and `python`.

**Environments.** SWE-bench builds one Docker image per repository and version; kewbench reproduces the
essentials in `setup` (`src/tasks/benchmark-import/swe-bench-envs.ts`, after SWE-bench v4.1.0's
`MAP_REPO_VERSION_TO_SPECS_PY`): a virtualenv, the test dependencies pinned and installed with
`--no-deps`, and the project installed in editable mode with its build backend pinned
(`--no-build-isolation`), cached as a template like any setup.

| Repository | Versions | Tests run with |
| --- | --- | --- |
| `django/django` | 4.1, 4.2, 5.0 | `tests/runtests.py --settings=test_sqlite --parallel 1`, with labels from the dataset's `test (module.Class)` names |
| `sympy/sympy` | 1.11, 1.12 | pytest; the dataset's bare test names are placed in the test patch file that defines them |
| `pytest-dev/pytest` | 7.2 | pytest (the project itself) |
| `pallets/flask` | 2.3 | pytest |

Other repositories and versions are skipped with the reason printed (`no environment for … yet`), and so
are instances whose `FAIL_TO_PASS` tests cannot be named for the runner or whose test patch deletes a
file or changes a binary one. Known gaps, most of them caught by the validation step:

- **Python version.** Setup uses the image's `python3` (3.11 on Debian bookworm); SWE-bench pins 3.9
  for some of these versions (noted in each task's header). Older versions (Django ≤ 4.0, pytest ≤ 6,
  sympy ≤ 1.10) are left out for that reason.
- **Optional test dependencies** (Pillow, numpy, PyYAML, … for Django) are not installed, so tests
  that need them are skipped. A skipped `FAIL_TO_PASS` test makes the baseline pass, so validation
  removes the task.
- **Django's runner** imports the test apps from its `tests/` directory. The checks run it through
  `python -P -c "…runpy.run_path('runtests.py')"` with `tests/` appended **last** to `sys.path`, so a
  module the agent adds to `tests/` (a `tests/unittest.py`) cannot shadow the standard library or an
  installed package; it could still shadow a Django test app of the same name.
- **Prompts** are the issues as reported: they do not name every interface the hidden tests use, as a
  task written for kewbench would. That is the benchmark.
- Repositories with heavy native builds (astropy, matplotlib, scikit-learn, xarray, seaborn), Sphinx
  (tox) and requests (its tests need a local httpbin) have no environment yet.

**Licenses.** The dataset card declares no license; SWE-bench's code is MIT. The task content (issue
text, code, tests) belongs to each upstream repository under its own license (Django, Flask, sympy:
BSD-3-Clause; pytest: MIT). Each imported task records both in its `license` field and the dataset
revision in `source`. Imported tasks stay in this private repository; publishing them elsewhere
follows the upstream licenses.

### Multi-SWE-bench

[Multi-SWE-bench](https://huggingface.co/datasets/ByteDance-Seed/Multi-SWE-bench) has 1,632
human-validated GitHub issues from 39 repositories in 7 languages, one JSONL file per repository
(`ts/vuejs__core_dataset.jsonl`, `go/cli__cli_dataset.jsonl`, …). The datasets server cannot serve
these files, so `kewbench import multi-swe-bench` downloads them as they are, at the dataset's current
commit (recorded in `source`), and only those of repositories the selection can match (`cli/cli`'s file
is about 170 MB). Only the TypeScript and Go repositories below have an environment; the files of the
others are not read. Each row maps to a task:

| Dataset field | Task |
| --- | --- |
| `org`/`repo`, `base.sha` | `repo` (GitHub) and `ref` |
| `resolved_issues` | The prompt: each issue's number, title and body, inside kewbench's instructions (dependencies installed, how to run tests, do not edit the tests). The PR's own title and body are not used |
| `test_patch` | Hidden tests, as for SWE-bench Verified |
| `f2p_tests`, `s2p_tests`, `n2p_tests` | Required `run` check *fixed tests* (weight 3): those tests by name, the ones defined in the test patch's files |
| `test_patch` files, `fix_patch_result` | Required `run` check *existing tests* (weight 1): the test patch's test files (TypeScript, minus files with a test the benchmark's own run with the fix reports failing; none left: skipped) or packages (Go, minus the tests the benchmark's own run with the fix reports failing, through `go test -skip`) |
| `fix_patch` | `solution.patch` |
| `number`, `instance_id`, file, dataset commit | `source` and a comment at the top of `task.yaml` |

An `unchanged` check protects the existing tests and the test configuration (TypeScript: the test
directories, the Vitest config, `package.json` and the lockfile; Go: `*_test.go`, `testdata/`, `go.mod`,
`go.sum`), minus files the reference solution edits. Tasks are tagged `multi-swe-bench` and their
language, their difficulty is `medium` (the dataset has no difficulty annotation), and their `domains`
are the repository's plus `databases` or `security` when a test patch path is under a store, cache,
auth, credentials or crypto directory.

**Test names per runner.**

| Runner | Dataset names | Check |
| --- | --- | --- |
| Vitest | `file > describe > test` | `node_modules/.bin/vitest run -c <config> <files> -t '<pattern>'` |
| Jest | `file:describe test` | `node_modules/.bin/jest --config <config> --ci <files> -t '<pattern>'` |
| `go test` | `TestName`, `TestName/subtest` (no package) | `go test -count=1 -vet=off -run '^(TestA\|TestB)$' ./pkg …`: the top-level function, in the package of the test patch file that defines it (added, as context or in a hunk header) |

The `-t` pattern is `(^| )(<name>|…)$` with each name escaped, its describe blocks joined by spaces
(Vitest and Jest match it against that full name). The dataset also lists file-level entries
(`tests/x.tests.ts`), which name no test and are dropped. A name that cannot be recovered for sure (a
` > ` inside a Vitest describe or test name, a Jest name with ` > `) is left out like the tests below. Fixed tests the test patch does not define are
left out and counted in the task's header: in the dataset they are mostly flaky tests elsewhere in the
repository (Vue's `Suspense` tests) or tests of a package that did not compile with the test patch
alone; checking them would make the task as flaky as they are. An instance with no fixed test left is
skipped. A Go `-run` pattern that matches nothing passes, so only functions found in the patch are
named. `-vet=off` keeps a newer `go vet` from failing old code.

**Environments** (`src/tasks/benchmark-import/multi-swe-bench-envs.ts`). Multi-SWE-bench builds a Docker
image per instance; kewbench sets the repository up with the toolchains of its own image (Node 26 with
npm and pnpm, Go 1.26), once per repo and commit (the cached template). The checks then run offline
(#55): Node checks run the tools installed in `node_modules`, Go checks build from
the module cache `setup` filled.

| Repository | Language | Setup | Tests | License |
| --- | --- | --- | --- | --- |
| `vuejs/core` | TypeScript | pnpm at the version `packageManager` pins (8.x or 9.x, through `npx`), `install --frozen-lockfile --ignore-scripts` | Vitest, `vitest.unit.config.ts` | MIT |
| `darkreader/darkreader` | TypeScript | `npm ci --ignore-scripts` | Jest, `tests/jest.config.js` | MIT |
| `cli/cli` | Go | `go mod download`, `go list -deps -test ./...` | `go test` | MIT |
| `grpc/grpc-go` | Go | same | `go test` | Apache-2.0 |
| `zeromicro/go-zero` | Go | same | `go test` | MIT |

Go tasks set `GOTOOLCHAIN=local`, so a `toolchain` line in `go.mod` never downloads another Go.
`--ignore-scripts` skips puppeteer's browser download and git hook installers, which the unit tests do
not need. Known gaps, most of them caught by the validation step:

- **Toolchain versions.** Upstream ran these commits on Node 18–20 and older Go releases; kewbench uses
  the image's Node 26 and Go 1.26. Old Vitest (0.x) or Jest releases and old Go dependencies
  (2019-era `grpc-go`) may not run there: validation removes those tasks. The curated list favors
  recent commits.
- **Not imported:** `mui/material-ui` (a Yarn 1 monorepo whose tests also run in browsers through
  Karma and Mocha), the JavaScript repositories, and Java, Kotlin, Rust, C and C++ (no toolchain in the
  image). Their instances are not read.
- **Prompts** are the issues as reported, as for SWE-bench Verified.

`tasks/collections/multi-swe-bench.txt` is a curated list of 30 instances (vuejs/core 10, darkreader 2,
cli/cli 11, go-zero 4, grpc-go 3): small test and fix patches, every fixed test defined in the test
patch, recent commits.

**Licenses.** The dataset is CC0, subject to ByteDance's rights in it; the content of each instance is
adapted from its repository and stays under that repository's license (table above). Each imported
task records both in `license` and the dataset commit in `source`; imported tasks stay in this private
repository.

### SWE-bench-java (not supported)

SWE-bench-java (its verified set is `swe-bench-java-verified.json` in the `Daoguang/Multi-SWE-bench`
dataset, Apache-2.0; its successor is the Java part of Multi-SWE-bench) needs Maven or Gradle with a
JDK. kewbench's Docker image has neither, and adding them would not be enough on its own: Maven's
repository (`~/.m2`) and Gradle's caches and wrapper distributions live in HOME, which the checks do not
share with setup (#55), so every check would download them again, or fail offline. Supporting it needs
a JDK in the image and a setup that keeps the build tool, its distribution and every dependency inside
the workspace (`-Dmaven.repo.local`, `GRADLE_USER_HOME`), with `--offline` in the checks. Until then it
is not imported.

### Other benchmarks

Each source is one adapter in `src/tasks/benchmark-import/` (`BENCHMARKS` in `index.ts`): a row reader and a
mapping to task drafts; writing the hidden tests and the validation step are shared.

## Knowledge areas

A task's **areas** (`domains`) say what it asks a model to know, so results can be read per area
(databases, security, …) and not only overall. A task can have several areas, or none:

| Area | Tasks about |
| --- | --- |
| `backend-api` | HTTP APIs, routing, webhooks, request handling, server-side business rules |
| `databases` | SQL and ORMs, schemas and migrations, caches and key-value stores |
| `security` | Input validation, authentication and authorization, signing, SSRF and injection |
| `frontend` | UI components and state, React, client-side rendering and formatting |
| `devops` | Deployment, infrastructure, DNS and networking, configuration, process supervision |
| `concurrency` | Races, locking, async and streaming, timers and scheduling |
| `algorithms` | Data structures, parsing, numeric precision, dates and times |
| `testing` | Test frameworks and runners, writing and fixing tests |

Programming languages are areas too, through the task's `language` (`lang:<name>`).

A task's areas are its own `domains` field (`domains: [security]`) plus every rule of
`tasks/domains.yaml` that matches it:

```yaml
tags:                        # a task with one of these tags gets the areas
  sqlite: [databases]
  jwt: [security]
tasks:                       # task ids or globs (`*` within one path segment)
  paymentgateway/*: [backend-api]
  stockpath-store/admin-country-continents: [frontend]
```

The bundled tasks get their areas from that file, by repository and by tags, so no `task.yaml` changed
and no task hash moved: editing `domains.yaml` leaves every result current. An unknown area or key in it
is a load error (shown on the Tasks page) and leaves every task without areas from the file. Imported
benchmark tasks write `domains` (SWE-bench Verified: the repository's area, plus `databases` or
`security` from the Django app of the `FAIL_TO_PASS` tests; Multi-SWE-bench: the repository's area,
plus `databases` or `security` from the test patch's paths).

- Built-in suites `domain:<name>` for every area, also without tasks (a run on one says so), and a
  `domains` field in suite filters. They are the area sets: each mixes the coding and Q&A tasks of the
  area. An area with **fewer than 5 tasks** is shown as *too few tasks* wherever its results appear:
  one task then moves its score by 20 points or more.
- Per contestant and area: suite score, interval and task count (`byDomain`, `byLanguage` in
  `GET /api/leaderboard`, see [SCORING.md](SCORING.md#per-collection-and-per-area-results)); the
  Leaderboard's *Areas* tab, the scorecard's *Areas* group (strongest and weakest areas) and Compare's
  *Areas* tab (difference from the baseline per area).
- New run picks tasks by suite, collections or areas (several run the union of their tasks) and
  shows the task count and a time estimate from each task's median attempt time
  (`medianAttemptMs` in `GET /api/tasks`). Its *Only validated tasks* option (off by default) leaves out tasks not validated:
  `validated` in `GET /api/tasks` is true when the task's current version has a recorded
  `kewbench validate` that accepted it (validations recorded before the verdict was stored count as not validated).

To give a new task an area, add a rule to `domains.yaml` (or set `domains` in a new task); keep every
area of the taxonomy at 5 tasks or more before reading its results.

## Services (databases)

Repos whose test suites need Postgres or Redis declare them in a `services.yaml` in the repo's
task folder (e.g. `tasks/KewDeployer/services.yaml`); it applies to every task below it. Each attempt
(and each `validate` run) then gets its own throwaway servers on random loopback ports, so
attempts running at the same time never share data and never touch the databases on your machine.
They keep their data in memory (Docker containers) or in a temp dir that is removed with the attempt
(local processes); a restarted server removes anything left behind by a crash.

```yaml
postgres:
  image: postgres:16-alpine   # default postgres:17-alpine
  database: kew_test          # created at startup; default app
redis:
  image: redis:7-alpine       # default
envFiles: [.env.test]         # optional, see below
```

Agents and checks get `DATABASE_URL=postgresql://kewmark:<password>@127.0.0.1:<port>/<database>` and
`REDIS_URL=redis://default:<password>@127.0.0.1:<port>`, with a random password per attempt, and the prompt
tells the agent they exist. The database is `UTF8`. The role `kewmark` owns the database and may create
databases and trusted extensions; with local processes it is no superuser, so a task that needs one
(an untrusted extension, `COPY … TO PROGRAM`) does not work there. What an agent can and cannot do
with them: [OPERATIONS.md](OPERATIONS.md#what-an-agent-can-do-with-its-services). Files in `envFiles`
(for suites that load a committed `.env.test` with `override`) have their `DATABASE_URL` /
`REDIS_URL` lines pointed at the same containers before the base snapshot, so the change is not part
of the agent's diff. Credentials, host and port are replaced; the database name, Redis db index and
query string are kept. kewbench starts them as Docker containers when a daemon is reachable, otherwise
as local processes (the default image installs Postgres 16/17 and Redis for this); when neither is
available their attempts end as infra errors before the agent runs (excluded from scores, retryable), and
`validate` runs them without the services. `services.yaml` is environment, not task definition: changing it does not mark
earlier results stale.

## Suites

`tasks/suites.yaml` groups tasks; it is the only place suites are defined (a `suites` list in the
config file is not read, see [CONFIGURATION.md](CONFIGURATION.md#suites)):

```yaml
suites:
  - id: quick
    name: Quick
    description: Small tasks for a fast sanity run
    filter: { difficulties: [easy] }
  - id: payments
    tasks: [paymentgateway/order-line-vat-rounding, stockpath-store/refund-amounts]
```

| Key | Meaning |
| --- | --- |
| `id`, `name`, `description` | Identity and display |
| `tasks` | Explicit task ids |
| `filter` | Any of `repos`, `categories`, `difficulties`, `tags`, `languages`, `collections`, `domains` |

Built-in suites: `all`, `collection:<name>` ([collections](#collections)), `domain:<name>`
([knowledge areas](#knowledge-areas)), `repo:<name>`, `category:<name>`, `difficulty:<name>`, `lang:<name>`,
`split:train` / `split:eval` (see below), and `discriminative:<suite>`: the tasks of `<suite>` that
currently separate the contestants, resolved from results when used (see below).

## Train and eval split

A task is in the **train split** only when its `tags` include `train`; every other task, including
every task without tags, is in the **eval split**. Passed attempts on train-split tasks may become
fine-tuning data (`kewbench export-sft`, see [OPERATIONS.md](OPERATIONS.md#exporting-training-data));
eval-split tasks are never exported, even from a suite that names them.

```yaml
tags: [train, payments]
```

- Benchmark checkpoints on `split:eval` (or a suite of eval tasks): a model fine-tuned on exported
  train tasks has seen them, and the [contamination check](SCORING.md#contamination) flags them *seen*
  for a checkpoint trained on the export.
- Moving a task from train to eval does not make it held out again for checkpoints already trained on
  an export that contains it: the export's sidecar still marks it seen. Write a new task instead.
- Adding or removing the tag changes the task hash, so earlier results of the task are flagged stale on
  the leaderboard; `export-sft` still exports them.

## Retiring saturated tasks

A task only helps a comparison if contestants differ on it. After a few runs with `-r 3`, check
`kewbench tasks --stats -s <suite>` or the Signal column of the Tasks page
([how it is computed](SCORING.md#task-discrimination-not-part-of-the-score)):

* `saturated`, shown as *Too easy* in the web UI (everyone ≥ 90%): too easy for the contestants you compare. Move it out of the suites you
  use to pick checkpoints (keep it in a smoke-test suite; it still catches a broken harness), and write a
  harder variant: more files to touch, a subtler bug, fewer hints in the prompt, stricter hidden tests.
* `floor`, *Too hard* (everyone ≤ 10%): too hard or broken. Run `kewbench validate` first; if the solution passes,
  read a few failed attempts: an unclear prompt or an impossible check is a task bug, not difficulty.
* `discriminative`, *Separates models*: keep it. `discriminative:<suite>` runs only these.
* `weak` / `unknown`, *Weak evidence* / *Not enough data*: run more repetitions or more contestants before deciding.

The flags depend on which contestants ran: judge them on the contestants you actually compare (archive
the ones you no longer care about), and recheck after adding a much weaker or stronger one.
