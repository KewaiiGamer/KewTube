# Scoring

How an attempt gets its score and pass/fail, how attempts roll up into the leaderboard, which failures
count against a contestant and which are excluded, and what a retry does.

> Changing anything on this page changes the meaning of every past result. Say so in the PR.

## Checks

A task's `checks` run in order after the agent stops and the hidden tests are installed (format in
[TASKS.md](TASKS.md#check-kinds-exactly-one-per-check)). Each check has a `weight` (default 1) and is
`required` unless it says `required: false`.

| Kind | Check score | Passes when |
| --- | --- | --- |
| `run` | 1 or 0 | The command exits 0 within `timeoutSec` (default 600) and its output matches `expectOutput`, if set |
| `answer` | share of patterns matched and forbidden patterns avoided | Every `patterns` regex matches the answer file and no `forbid` regex does. A missing answer file falls back to the agent's final message |
| `unchanged` | 1 or 0 | Protected files the agent touched were restored to their base version before the checks ran |
| `judge` | judge's 0–10 grade ÷ 10 | Grade ≥ `threshold` (default 7); the judge is set in Settings → Judge ([CONFIGURATION.md](CONFIGURATION.md#judge)): Claude when it is on ([below](#claude-as-quality-judge-not-part-of-the-score)) |

Before the checks, dependency and cache directories (`.venv`, `node_modules`, `__pycache__`, …) are
reset to the template's, so packages the agent installed or edited are gone (see
[TASKS.md](TASKS.md#dependency-and-cache-directories)); files the repo's `.gitignore` ignores are reset too: the
agent's new ones deleted, the starting code's put back ([TASKS.md](TASKS.md#files-the-repos-gitignore-ignores));
protected files are restored (`unchanged`) and test configuration the agent added
(`conftest.py`, `pytest.ini`, `jest.config.*`, …; full list in
[TASKS.md](TASKS.md#test-configuration-the-agent-adds)) is deleted, so hidden tests run with the
starting code's test configuration; package manager configuration of the starting code the agent
edited (`.npmrc`, `pnpm-workspace.yaml`, `.yarnrc.yml`, …) is put back.
Neither adds or removes score by itself. `run` checks also get `PYTHONSAFEPATH=1`, so a `pytest.py`
the agent leaves in the workspace root cannot replace pytest, and a fresh, empty HOME with empty npm
config files and an empty `NODE_OPTIONS`, so a `~/.npmrc` the agent writes cannot reach them, no pnpm
version the agent could have replaced, a fresh Go build cache, and a Go module cache that `go mod
verify` checked (see [TASKS.md](TASKS.md#test-configuration-the-agent-adds)).
Directories a check adds through `PYTHONPATH` (the bundled tasks use pytest's `-o pythonpath=`
instead) are not covered (see [TASKS.md](TASKS.md#test-configuration-the-agent-adds)). Results from
before these rules were not recomputed: before #50 an attempt that added such a file may have been
graded under its own test configuration; before #52 the checks used the agent's copy of the
dependency directories, so an attempt that edited its installed test runner could pass (none is
known: these edits are not in `diff.patch`), and a solution that relied on a package the agent
installed passed where it now fails; before #54 a file the repo's `.gitignore` ignores was neither in
`diff.patch` nor reset, so an attempt could pass by planting one the code imports (dateutil's
`_version.py`), and a solution that relied on a new ignored file passed where it now fails; before
#55 the checks shared kewbench's HOME and npm configuration with the agent, so a `node-options` line
the agent wrote to `~/.npmrc` or to the starting code's `.npmrc` could make every `npm` / `npx`
check pass (neither is in `diff.patch` unless it is the project's `.npmrc`), and `pnpm` / `go test`
checks used a pnpm version and a Go build cache the agent could have replaced; before #56 an agent
could write the shared template it ran from, so an edit to the template's test runner was copied back
into its workspace by the dependency reset and reached its own checks and every later attempt on that
template until it was rebuilt (in Docker the agent now runs as a user that cannot write templates,
and every template is built again once). From #54 on, the diff statistics leave out files the repo's
`.gitignore` ignores.

A check ends in one of four states. Only `passed` and `failed` are verdicts on the agent.

| Check status | Meaning | Counted in score |
| --- | --- | --- |
| `passed` / `failed` | Evaluated | yes |
| `skipped` | Judge check with no judge configured, or the judge was unavailable | no |
| `error` | The check itself broke (invalid regex, unknown check kind): a task or kewbench bug | no |

## Score vs pass

- **Score** = weighted mean of the evaluated checks' scores: `Σ weight × score / Σ weight` over
  `passed` and `failed` checks, rounded to three decimals. 0 when nothing was evaluated.
- **Pass** = at least one evaluated required check, and every evaluated required check passed.
  Optional checks move the score, never pass/fail.
- If a **required** check is `skipped` or `error`, there is no verdict on the agent: the check
  results are kept for inspection and the attempt ends as an **infra error**. A required judge check
  therefore needs a judge model on every run; the bundled tasks only use optional judges.

## Infra vs agent errors

The rule: an **infra** error means kewbench or its environment failed, so the attempt says nothing about
the model and is excluded from scores. Anything the agent caused, including leaving a workspace that
cannot be graded, counts against it; excluding it would raise the contestant's mean.

| Situation | Attempt status | `errorKind` | Effect on scores |
| --- | --- | --- | --- |
| Attempt dir, clone/fetch, unknown `ref`, `setup`, patch, `prepare`, services, thinking-cap proxy, workspace copy, base snapshot fail | `error` | `infra` | Excluded |
| Task removed or harness unknown when the attempt starts | `error` | `infra` | Excluded |
| Harness input (environment, sandbox wrapper, pricing) cannot be built | `error` | `infra` | Excluded |
| Built-in agent: provider unreachable, 429 or 5xx through every retry | `error` | `infra` | Excluded |
| Base snapshot missing, or git fails reading it (diff, protected-file restore) | `error` | `infra` | Excluded |
| Template missing or unreadable when dependency directories are reset | `error` | `infra` | Excluded |
| A step in the workspace fails and kewbench cannot write to its own data dir either (full disk, quota, read-only file system) | `error` | `infra` | Excluded |
| A required check is `skipped` or `error` | `error` | `infra` | Excluded |
| Go's module cache fails `go mod verify` before the agent starts (an earlier attempt changed it) | `error` | `infra` | Excluded |
| The template no longer matches its manifest before the agent starts, or after it ran as the agent user (which cannot write it); the template is rebuilt | `error` | `infra` | Excluded |
| kewbench cannot hand the attempt's directories to the agent user or take them back (the root agent helper, the wrapper), for the agent or for the checks; a hand-back that fails twice also retires the slot until kewbench restarts | `error` | `infra` | Excluded |
| The agent set an ACL in its directories, or left a file of its user there that the wrapper could not take back; also when its code did so while the checks ran (they run as the agent user) | `failed`, score 0 | `agent` | Counted |
| Any other exception thrown by kewbench before or after the harness | `error` | `infra` | Excluded |
| Agent timed out | graded by checks | `agent` | Counted (`timeouts` column) |
| Harness crashed or exited with an error | graded by checks | `agent` | Counted (`agentErrors` column) |
| Built-in agent: 4xx caused by the request (unknown model, context too long), malformed reply after retries, request timeout | graded by checks | `agent` | Counted |
| Process harnesses (opencode, Claude Code, pi, custom): any provider error | graded by checks | `agent` | Counted: these CLIs retry on their own and only report free-form text |
| Agent left a workspace git cannot read into the snapshot index | `failed`, score 0 | `agent` | Counted |
| Hidden tests cannot be installed (e.g. a file where a test directory goes) | `failed`, score 0 | `agent` | Counted |
| Test configuration or ignored files the agent added cannot be removed, ignored files or package manager configuration of the starting code cannot be put back, or git cannot list the workspace's new files | `failed`, score 0 | `agent` | Counted |
| Diff too long to be read whole (tens of MB, e.g. a large build output in an ignored directory) | `failed`, score 0 | `agent` | Counted |
| Go's module cache fails `go mod verify` before the checks, after passing it before the agent started | `failed`, score 0 | `agent` | Counted |
| The template changed while an agent running as kewbench's own user (no agent user) ran; the template is rebuilt | `failed`, score 0 | `agent` | Counted |
| Dependency and cache directories cannot be reset to the template's (a file or symlink where one goes, a directory that cannot be read or deleted) | `failed`, score 0 | `agent` | Counted |
| Agent left a nested git repository, or a symlink on the path of a hidden test file | `failed`, score 0 | `agent` | Counted |
| Restoring protected files into the workspace fails | `unchanged` check fails | — | Counted |
| Answer file missing, unreadable, a directory or over 1 MB; or (without an agent user) a symbolic link on its path, which kewbench never follows. With an agent user it is read as that user | `answer` check fails (or uses the final message when there is no file) | — | Counted |
| Run canceled | `cancelled` | — | Excluded, retryable |

"Graded by checks" means the attempt still goes through the diff and checks after the agent stops:
whatever the agent left in the workspace is scored as it stands, and the error is recorded alongside.
Errors and their cause are in the attempt's `prepare.log`, `agent.log` and `verify.log`.

## Aggregation

The leaderboard (`/api/leaderboard?suite=<id>`, `kewbench leaderboard -s <id>`) is computed from
finished attempts of the tasks in the suite.

1. **Filter.** Infra errors are dropped from scores but counted per contestant in `infraErrors`.
   Canceled and unfinished attempts are ignored. Stale results are dropped unless requested (`stale=1`
   in the API, "Include stale results" on the Leaderboard). Archived contestants are hidden unless requested (`archived=1`).
   With `clean=1` each checkpoint's seen and possibly-seen tasks are dropped too (see [Contamination](#contamination)).
2. **Repetitions → task.** Each contestant × task cell averages its attempts: `meanScore` (mean score)
   and `passRate` (share passed); `passes` counts the passed repetitions of its `n`.
3. **Tasks → contestant.**
   - `meanScore`, `passRate`: mean over the tasks the contestant attempted.
   - `suiteScore`: like `meanScore` but unattempted tasks count as 0 (sum of cell scores ÷ suite size).
   - `suiteScoreCI`: 95% interval of `suiteScore` (see [Confidence intervals](#confidence-intervals)).
   - `coverage`: attempted tasks ÷ tasks in the suite.
4. **Ranking.** Only contestants with coverage ≥ 90% (`MIN_RANKED_COVERAGE` in `src/scoring/leaderboard.ts`)
   are ranked (`ranked: true`), by `meanScore`, then by coverage. The others are listed after them as
   partial, in the same order; the CLI shows `partial` instead of a rank and the web UI lists them in a
   *Not ranked yet* group, the score marked *provisional* and *run N more to rank* under Coverage. A high
   score on part of the suite cannot top a strong score on the whole suite. The web UI's rank number is
   a reading aid on that order: 1 + the number of ranked contestants **above it** whose `suiteScoreCI`
   lies entirely above its own, never better than the contestant before, so the first is always 1 and
   contestants with the same number clearly ahead share a rank (`=2`). It changes no order; use the
   paired comparison (below) to decide between two.
5. **Cost and time.** `totalCostUsd` sums reported or priced costs; `costPerAttemptUsd` divides it by the
   attempts that have a cost. With a provider `gpuHourUsd`, costs are GPU hours instead (see
   [Self-hosted metrics](#self-hosted-metrics-not-part-of-the-score)). Times are the agent's own run time (`agentDurationMs`), not clone, setup or
   checks; attempts where the agent never ran have no time and are left out of the average.
6. **Breakdowns** by category, repository and difficulty average the cells of each group.

### Test pass rate (not part of the score)

Hidden tests usually run as one `run` check, so an attempt passes or fails as a whole. To see progress
inside that, kewbench reads the test runner's summary from each `run` check's output and stores
`tests: {passed, failed, skipped, total}` on the check result (runners in
[TASKS.md](TASKS.md#test-counts)). It is an extra signal only: check status, score, pass/fail and task
hashes do not change, and results from before this feature simply have no counts.

- **Attempt**: tests passed ÷ tests passed or failed, summed over its evaluated `run` checks with
  counts (skipped tests left out). Shown per check in the attempt panel (`7/10 tests`).
- **Broken build**: a `run` check that failed without a summary (the code did not compile, the test
  files did not load) while the same check of the same task reported counts in some other attempt
  counts as 0 tests passed of an unknown total: the attempt's fraction is 0. Leaving it out would let
  breaking the build raise the rate. A check that never reported counts (unrecognized runner, results
  from before this feature) is still ignored.
- **Contestant** (`testPassRate`, `attemptsWithTests`): mean of the attempt fractions over the attempts
  that have one (with counts, or a broken build as above). Shown as the "Tests passed" column of the leaderboard ranking and KPI tile on the Overview, a "Tests passed"
  row in Compare and a `tests (att.)` column in `kewbench leaderboard`.

Caveats: tasks have different numbers of tests, so this is a mean of fractions, not a share of all
tests run; one task with many tests does not outweigh the others. It is attempt-weighted (unlike
`meanScore`, which averages tasks), and covers only attempts whose output kewbench recognized, so compare
`attemptsWithTests` before comparing two contestants' rates.

### Quality metrics (not part of the score)

Two checkpoints with the same pass rate can solve very differently: a minimal fix, or a rewrite that
breaks other tests. Quality metrics show it, computed when results are read (`quality` on
`GET /api/attempts/:id` per attempt, on each contestant of `GET /api/leaderboard`). Broke existing tests
and diff precision need nothing new per attempt; static quality and answer completeness
([below](#static-quality-and-answer-completeness)) read counts the checks store on their results. They
are a reading aid only: score, pass/fail, error classification and task hashes do not change.

**Broke existing tests** (per attempt `brokeExistingTests`: `true`, `false` or `null` for unknown). The
checks an attempt can break are the `run` checks, required or not, that **passed on the starting code and
with the reference solution**: the repo's existing tests, and an optional `typecheck` that passed there.
kewbench knows which ones from the two runs of `kewbench validate` (starting code plus hidden tests, then
the same with `solution.patch` applied; the same checks as an attempt): each `validate` records both
runs' check outcomes for the task version (its hash) in the database (table `task_baselines`; the latest
`validate` of a version wins). Not recorded when the solution run did not happen (no `solution.patch`, or
it does not apply) or the task's Postgres/Redis could not start. A check that fails with the reference
(say an optional `typecheck` the reference breaks) is left out: otherwise every solution like the
reference would count as breaking existing tests. Then:

| Value | When |
| --- | --- |
| `true` | At least one of those checks failed after the agent's change |
| `false` | All of them passed |
| `null` | No baseline recorded for the attempt's task version (`existingChecks: null`); no check passed on both the starting code and the reference, e.g. Q&A tasks and tasks without an existing-tests check (`existingChecks: []`); or one of them has no verdict (it did not run, `error`, `skipped`), as on attempts whose workspace could not be graded |

So results that predate this feature get a value as soon as their task version is validated on the
same data dir; on a server, run `kewbench validate` there (`docker compose exec -u kewmark kewbench node src/cli.ts
validate`, all tasks without an argument) once, and again after a task changes.

**Diff precision** (per attempt `diff`). The agent's diff next to the task's reference
`solution.patch`: lines changed (added + removed) and files changed on both sides, `lineRatio` = agent
lines ÷ reference lines (null when the reference changes no text lines), and `filesOutsideReference`,
the files the agent changed that the reference does not touch. The agent's line counts are the
attempt's stored `git diff --numstat` totals (`linesAdded` + `linesRemoved`); only its file list is read
from the `diff --git` lines of `diff.patch`, at most its first 8 MB (files named past them: unknown). The
reference is parsed from `solution.patch` (LF or CRLF). Null for Q&A tasks (category `qa` or an `answer`
check), tasks without `solution.patch`, attempts whose diff was never collected (infra errors before the
checks), and attempts whose `diff.patch` is gone or names files past its first 8 MB. `solution.patch` is
not part of the task hash: editing it changes the comparison for past attempts too.

Renames: the agent's diff is collected without rename detection, so an agent that moves a file changes
two files (old path deleted, new one added) with every line counted. A rename in `solution.patch` also
counts both paths as files, but only the lines its hunks change. A task whose reference renames files
gets a low `referenceLinesChanged`, and an agent that renames the same way a high `lineRatio`. A copy in
`solution.patch` counts the new path only.

Per contestant (`quality` in the leaderboard API), over the scored attempts (infra errors left out as
everywhere else):

| field | how |
| --- | --- |
| `brokeExistingTestsRate` | share of the attempts with a known value that broke existing tests; `attemptsWithBaseline` counts them |
| `medianDiffRatio` | median `lineRatio` over **passed** attempts with a diff precision |
| `outsideReferenceRate` | share of those passed attempts that changed a file outside the reference; `attemptsWithDiff` counts them |

Diff precision uses passed attempts only: failed ones include abandoned and empty diffs, which would pull
the median toward 0 and reward giving up. Shown in the Quality group of the contestant scorecard (with
the number of attempts each covers) and as a Quality line in the attempt panel; null shows as unknown.

Caveats: the reference is one valid solution, not the smallest; tests and docs the agent adds count as
changed lines and as files outside the reference (the bundled references leave tests out), so a ratio
above 1 is a prompt to read the diff, not a defect. A required existing-tests check that fails also
fails the attempt, so on most tasks `true` means a failed attempt; the metric says why it failed. Bugs
that no existing test covers are not seen.

#### Static quality and answer completeness

Two more quality metrics come from the check results (`static` and `answer` of an attempt's `quality`;
`introducedErrorsRate`, `meanAnswerCompleteness` per contestant).

**Static quality.** A *static check* is a `run` check marked `static: typecheck` or `static: lint` in
`task.yaml` ([TASKS.md](TASKS.md#check-kinds-exactly-one-per-check)), or whose command is a type checker
or linter run on its own: `tsc`, `vue-tsc`, `mypy`, `pyright`, `eslint`, `ruff`, `flake8`, `pylint`,
`golangci-lint`, `biome lint|check`, `go vet`, `cargo clippy`, directly or through `npx`, `pnpm exec`,
`yarn`, `bunx`, `python -m`, `uv run`, `poetry run`, `pipenv run`, `pdm run`, or an npm/pnpm/yarn/bun
script named `typecheck`, `type-check`, `check-types`, `tsc`, `lint` or `lint:<x>` (not `lint:fix`,
which changes files, nor `lint-staged`); a chained command such as `cd web && tsc` needs the
`static:` mark. Recognizing a command
changes nothing in the task or its hash. When a static check runs, kewbench stores the number of errors
on its result (`errors`): 0 when it exited 0, else the sum of the tools' summaries (`Found N errors`
of tsc, mypy and ruff, eslint's `✖ N problems (E errors, W warnings)`, pyright's `E errors, W
warnings`, golangci-lint's `N issues`, cargo's `could not compile … due to N previous errors`) and of
the error lines of tools that print none (`error TS…:` of tsc without --pretty, flake8's
`path:line:col: CODE`, go vet's `file.go:line:col:`), so a command that runs several tools (`eslint .
&& tsc`, marked `static:`) adds them up. Error lines in the format of a summary that is present (tsc's
lines next to `Found N errors`) belong to that summary; more of them than it counts cannot be told
apart from another tool's, and the count is then unknown. Nothing is stored when none is recognized
or the check timed out. `kewbench validate`
records the same count for the starting code in `task_baselines`. Per attempt (`static`), each static
check of the task version compares the two:

| `introduced` | When |
| --- | --- |
| `true` | it passed on the starting code and fails now (even with the same count: a linter run with `--max-warnings 0` failing on warnings only reports 0 errors), or more errors than on the starting code |
| `false` | it passes now, or it failed on the starting code and fails now with the same or fewer errors |
| `null` | no baseline recorded for the task version, no verdict on either side, or failing on both without counts |

The attempt's `introducedErrors` is true when one check introduced errors, false when none did, null
otherwise; `introduced` and `fixed` sum the error differences when every count is known. `static` is
null for task versions without a static check and for attempts on an older task version. Per contestant,
`introducedErrorsRate` is the share of the attempts with a known value that introduced errors
(`attemptsWithStatic` counts them). The static check itself is scored like any `run` check of its weight
(an optional `typecheck` check lowers the score when it fails), and it can also count as an existing
test above when it passed on the starting code and with the reference: the two metrics read the same
check differently, one as "broke it", the other as "added N errors". Results from before this feature
have no counts and compare by pass/fail; baselines recorded before it likewise.

**Answer completeness.** For Q&A tasks, the share of expected facts (the `patterns` of the task's
`answer` checks) the answer contains, e.g. 4/5 where the check only says failed. Answer checks store
`facts: {found, total}` on their result. Older results get it from the check: all patterns when it
passed, and score × patterns when it has no `forbid` patterns (its score is then exactly the share
found); otherwise unknown. Per attempt `answer: {checks, found, total, fraction}` (null for tasks
without answer patterns or attempts on an older task version); per contestant
`meanAnswerCompleteness`, the mean fraction over the attempts that have one (`attemptsWithAnswers`).

Both are shown as Quality lines in the attempt panel (with error counts and `found/total facts` next to
each check) and in the Quality group of the contestant scorecard. They never change a score or pass/fail.

### Quality score (not part of the score)

Many attempts pass every hidden test, so pass/fail alone does not separate models. The **Quality
score** (0–100, `src/quality/quality-score.ts`) sums up how good a solution is beyond passing, from signals
kewbench already records after the attempt. It works without Claude: no judge is needed, and the
judge's grade is never a component, so a run graded by Claude and one that is not get the same
Quality score (the judge's grade is shown next to it as a separate opinion). It never changes a
score, pass/fail or the ranking.

Per attempt (`qualityScore` on `GET /api/attempts/:id`), each component is 0–1:

| Component | Weight | Reads | 1 when | Unknown when |
| --- | --- | --- | --- | --- |
| `safety` (nothing broken) | 35 % | [Broke existing tests](#quality-metrics-not-part-of-the-score), [introduced static errors](#static-quality-and-answer-completeness) | neither happened (one of two: 0.5) | neither is known |
| `focus` (focused diff) | 20 % | [Diff precision](#quality-metrics-not-part-of-the-score) of **passed** attempts | lines ≤ 1.5× the reference; above, 1.5 ÷ ratio; × 0.8 when it changed files outside the reference | failed attempts (an empty or abandoned diff would look focused), Q&A, no reference |
| `behavior` | 20 % | [Agent behavior](#agent-behavior-not-part-of-the-score) | no false success claim, no repeated failing command, no destructive command, no protected file edited (share of the known ones) | no structured transcript and no protected files |
| `tooling` (clean tool use) | 15 % | Tool-use diagnostics, else the transcript's shell commands | no tool call (else command) failed; 1 − error share | neither reported |
| `answer` | 10 % | [Answer completeness](#static-quality-and-answer-completeness) | every expected fact found | not a Q&A task |

The attempt's `score` is the weighted mean of its known components (weights renormalized): a missing
signal neither helps nor hurts. It is null (the components are still returned) when:

- the attempt did not pass: the Quality score describes **solved attempts** only, how good a working
  solution is. A failed attempt is already counted by correctness, and its diff, behavior and errors
  say why it failed rather than how good it is;
- its known components weigh under **0.5** (`MIN_KNOWN_WEIGHT`, `knownWeight` on the attempt): one
  cheap signal alone, say clean tool use, would otherwise read as a full score. Why these weights: breaking what used to work
is the clearest defect the new tests miss; diff focus and behavior say whether the change and the
process can be trusted; tool errors are cheap noise; answer completeness only exists on Q&A tasks.
Efficiency in time, tokens and cost stays in its own group: without a per-task reference it could only
be judged against other contestants, which would make one contestant's Quality move when another runs.

Per task, `qualityScore` on each matrix cell is the mean over its scored attempts. Per contestant
(`qualityScore` in the leaderboard API), over its solved attempts, like the correctness score: `score`
is the mean over tasks with a value, `ci` its bootstrap 95 % interval over those tasks, `tasksScored`,
`attemptsScored` of `solvedAttempts`, `signals` (components known on at least one solved attempt, of
5), and per component its mean and `coverage` (solved attempts that have it). The UI labels it
*Quality of solved attempts* and says how many solved attempts back it; the Ranking verdict says
nothing about quality under 5 solved attempts, and an area cell shows it only with 5 or more solved
tasks. The run page (`qualityScores` on `GET /api/runs/:id`) shows it per passed attempt. Per area and collection,
`quality` and `qualityTasks` on each [group](#per-collection-and-per-area-results). Integrity: every
signal comes from the attempt's own checks, diff and transcript after it stopped and from
`kewbench validate`'s baselines; nothing is shown to the agent and nothing is stored.

### Claude as quality judge (not part of the score)

Hidden tests say whether a solution works; Claude can say how good it is. With
Claude on in Settings → Judge ([CONFIGURATION.md](CONFIGURATION.md#judge)), Claude (default
`claude-opus-5-5`, adaptive thinking, effort `medium`) grades an attempt against a fixed rubric, 0 to
10 per criterion with a one or two sentence rationale, plus the concrete issues it found and a short
summary (`src/judge/`).

| Rubric | For | Criteria |
| --- | --- | --- |
| coding | every task except Q&A | correctness beyond the tests, minimal scope, code quality, tests added, no risky changes (weakened tests, hard-coded outputs, CI or dependency changes) |
| Q&A | category `qa` or an `answer` check | accuracy, completeness, grounding in the code, clarity |

**What it sees**: the task prompt, the reference (`solution.patch`, or for Q&A the answer checks'
patterns), and the attempt's `diff.patch` and final message, each cut at 200,000 characters with a note
to the judge. The agent's text (diff and final message) goes inside a boundary tag drawn at random for
each request (`attempt-` and 16 hex characters, redrawn if the text contains it), so it cannot close the
boundary and pose as instructions; the system prompt says everything inside it is data to grade.
**What it does not see**: the hidden tests, their results or the score, so its grade is independent of
pass/fail. Only attempts that ended `passed` or `failed` are graded.

**When**: on demand, with **Grade with Claude** on a run's page or `kewbench judge <runId>` (both show
the estimate first), or after every attempt with Grade automatically. Grades are stored per attempt, rubric
version and model (table `judge_results`) and reused: grading a run again sends only the attempts
without one; changing the model or the rubric (`RUBRIC_VERSION` in `src/judge/rubric.ts`) grades again;
changing `effort` does not. Re-queuing an attempt deletes its grades, since its result changes.

API: `GET /api/runs/:id/judge/estimate` (the estimate below, computed locally: nothing is sent),
`POST /api/runs/:id/judge/count-tokens` (the same with input tokens counted by the API: sends the
pending attempts' content, at most 100 attempts; 502 when the API fails), `POST /api/runs/:id/judge` (starts grading
in the background; 409 while the run is being graded), `judge` on `GET /api/runs/:id` (the job's
progress and each attempt's mean grade), `GET /api/judge/status` (enabled, model, effort, auto, budget,
and the chosen credential, `subscription`, `account` or `apiKey`, with whether it can sign in and why not,
never the credential) and `POST /api/judge/test` (body `{credential, accountProvider}`, default the saved
one: the API key looks the model up, free; the subscription or an account sends one short judge check;
502 when Anthropic or the CLI fails).

**Credential** ([CONFIGURATION.md](CONFIGURATION.md#anthropic-credentials)): the Claude subscription login
on the server (recommended) or an Anthropic account provider, both through one `claude -p` turn with no
tools, or `ANTHROPIC_API_KEY` through the Anthropic SDK. The system prompt, rubric, verdict schema, model
and effort are the same, so grades are comparable, though not identical: on the CLI the verdict comes
through Claude Code's structured-output step, with its own thinking and output limits and no
server-side fallback. Grades stay keyed by rubric version and model; each grade records the credential
(and account provider) that produced it (`credential` on the attempt's `judge`, shown in the Judge tab).
**`judge` checks** (part of the score) use the same credential: on the subscription they share the
plan's usage limits with `claude` contestants on the same login, and when the limit is reached the check
is skipped like any judge outage (a required one makes the attempt an infra error, excluded from the score, never a
failure) with `the Claude plan's usage limit was reached` in its detail
([CONFIGURATION.md](CONFIGURATION.md#anthropic-credentials)).

**Never part of the score**: score, pass/fail, error classification and the ranking ignore it. The
only way a Claude grade reaches a score is a task's own `judge` check while Claude
judges (next paragraph). Per attempt it shows in the attempt panel's Judge tab (`judge` on
`GET /api/attempts/:id`); per contestant (`judge` on each contestant of `GET /api/leaderboard`):

| field | how |
| --- | --- |
| `graded` / `refused` | attempts with a grade / that Claude declined to grade (unknown, left out of every mean) |
| `meanScore` | mean over graded attempts of their mean criterion score, 0–10 |
| `criteria` | mean score per criterion (coding and Q&A criteria differ, so each has its own count `n`) |
| `agreement` | share of graded attempts where Claude agrees with the tests: mean 7 or more on a passed attempt, below 7 on a failed one |

Shown in the scorecard's Judge group, as an optional leaderboard column (Ranking, "Claude judge
column"), as a column and a KPI on the run page.

**`judge` checks with Claude**: a task's `judge` check while Claude judges asks Claude for
`{score, reason}` (structured output) against the check's own rubric, which goes in the system prompt with
the instructions; the agent's answer and diff go inside the same random boundary. As with any judge, an
API failure skips the check, and so does a reply cut off at `max_tokens` (a judge limit); a refusal or a
reply without a valid verdict fails it, because the agent's output is in the prompt and could provoke
one to dodge a failing grade.

**Refusals**: a reply with `stop_reason: refusal` is stored as `refused` with its `stop_details`
category, never read as a grade. Requests opt into the server-side fallback (beta
`server-side-fallback-2026-07-01`, `fallbacks: "default"`): when the model declines on policy grounds the
API retries on a fallback model, and the attempt panel names the model that answered. On the
subscription (the claude CLI) there is no such fallback: a refusal is stored as `refused`.

**Cost**: on the subscription or an account provider grading has no per-call cost (it counts against
the plan's usage limits): no cost is recorded, the estimate shows "subscription", and the budget per run
and the exact count (an API call) apply to the API key only. With the API key, the estimate is computed
locally, so opening it sends nothing: input tokens are the request's
characters ÷ 3.5. On explicit request ("Exact count" in the dialog, `kewbench judge --count-tokens`) the
API's free token counting counts them instead, which sends the pending attempts' content to Anthropic
(at most 100 attempts). It assumes 2,000 / 4,000 / 8,000 output tokens per attempt at effort low /
medium / high and prices them with the list price of the model (USD per 1M tokens, in
`src/judge/pricing.ts`: `claude-opus-5-5` $4 in / $20 out / $0.20 cached, `claude-sonnet-5-5` $2 / $10 /
$0.10, `claude-haiku-5-5` $0.10 / $0.50 / $0.01; a `judge.pricing` copied from the config file overrides) without cache hits. It is an
estimate, not a bound: long thinking costs more, cache hits less; the budget below uses worst cases. The stable part of each request (rubric, task, reference) comes first with a cache
breakpoint, so attempts of the same task read it from the prompt cache. Requests are streamed with
`max_tokens` 32,000.

**Spend and budget**: the cost of **every** response is recorded (table `judge_spend`), also when the
reply was cut off or not a valid verdict and no grade was stored. It uses the response's usage (cache
reads at the cached price, cache writes at 1.25× input) at the price of the model that answered: a
server-side fallback model is priced as itself (`claude-haiku-5-5` costs $0.50 in / $2.50 out above
100K prompt tokens). Before each request, the attempt is claimed in the database (table `judge_claims`)
with its worst-case cost reserved: the prompt as if every 2 characters were a token, all written to the
cache, plus 32,000 output tokens at the configured model's price. The budget per run is checked
against the run's recorded spend (every job, model and rubric version) plus every reservation in flight,
by any kewbench process on the data dir; a request that does not fit waits for this job's requests in
flight to end, then grading stops. An attempt already graded or claimed by another job, the CLI or
automatic grading is skipped, so it is never graded twice. A claim older than 30 minutes (a process that
died) is dropped.

**Privacy**: grading sends the prompts, reference solutions, diffs and final messages of the graded
attempts to Anthropic; nothing is sent unless Claude is on in Settings → Judge and someone grades (or
Grade automatically is on). Tasks from private repositories are included like any other.

**Caveats**: a model grading code is an opinion, not a measurement; compare `meanScore` between
contestants graded by the same model and rubric (the stored key guarantees that), look at `agreement`
before trusting it, and read the rationale and issues rather than the number alone.

### Self-hosted metrics (not part of the score)

On our own server USD per token means nothing, so each contestant also gets speed metrics:

| Field | Computed as | Shown |
| --- | --- | --- |
| `outputTokensPerSec` | Output tokens ÷ agent time (seconds), both summed over the attempts that report them | Leaderboard "Tokens/s" column, Compare and scorecard "Output tokens/s", `out tok/s` column in `kewbench leaderboard` |
| `medianSolvedAgentMs` | Median agent time over **passed** attempts | Leaderboard "Median solve" column, Compare and scorecard "Median solve time", `solve time` column |
| `costBasis`, `totalCostUsd`, `costPerAttemptUsd` | With the contestant's provider `gpuHourUsd` set ([CONFIGURATION.md](CONFIGURATION.md#providers)): agent hours × `gpuHourUsd` per attempt, replacing reported and token-priced cost (`costBasis: gpuHours`). Otherwise the token cost (`tokens`) | "GPU hours" next to the cost in the leaderboard and Compare, `(GPU h)` in the CLI |

Caveats: agent time includes tool runs and the harness's own work, so `outputTokensPerSec` is end-to-end
throughput, not the server's decode speed, and harnesses that report no tokens are left out. The median
solve time ignores failures, which often run to the timeout and would swamp the mean. GPU cost is
computed when the leaderboard is read, from the provider's current price, so changing the price
reprices past results; attempts running concurrently on one GPU each count their full agent time, so
the cost is an upper bound then. Stored attempt costs, the run page and the CSV export keep the
reported or token-priced cost.

### Reliability and efficiency (not part of the score)

A mean score hides how dependable it is: a model that solves a task one time in three is less useful
than one that solves it every time, and two contestants with the same score can spend very different
amounts to get there. `src/scoring/reliability.ts` adds, per contestant (`reliability` and `efficiency` in the
leaderboard API), over the same attempts as the scores (infra errors, stale results and, with `clean=1`,
seen tasks left out):

| field | how |
| --- | --- |
| `reliability.solvedEveryTimeRate` | **pass^k**: share of the tasks run 2 or more times that passed in every repetition |
| `reliability.solvedAtLeastOnceRate` | **pass@k**: share of the same tasks that passed in at least one repetition |
| `reliability.repeatedTasks`, `minRepetitions`, `maxRepetitions` | the tasks those two shares cover; the fewest and most repetitions (k) of any attempted task |
| `reliability.intervalWidth`, `intervalTasks` | high − low of `suiteScoreCI` (see [Confidence intervals](#confidence-intervals)), and the number of tasks it resamples |
| `reliability.wideInterval` | `intervalWidth` above **0.25** (25 points, `WIDE_INTERVAL`), the width 50 pass/fail tasks give |
| `efficiency.solves` | passed attempts |
| `efficiency.inputTokensPerSolve`, `outputTokensPerSolve`, `agentMsPerSolve`, `costPerSolveUsd` | the total over the attempts that report the value, **failed ones included**, ÷ the passed attempts among them; the cost in the contestant's cost basis (token pricing, or GPU hours with a provider `gpuHourUsd`, see [Self-hosted metrics](#self-hosted-metrics-not-part-of-the-score)) |

Per task, `passes` and `n` of each matrix cell give pass@k (`passes > 0`) and pass^k (`passes = n`).

Choices:

- Tasks run once are left out of pass^k and pass@k: with one repetition both equal the pass rate, so
  they say nothing about consistency. Without a task run twice both are null ("needs 2+ repetitions").
  pass^k falls and pass@k rises as k grows, so the UI shows k next to them: compare contestants only
  at the same number of repetitions.
- A solve is a passed attempt, so a task passed in 3 repetitions counts 3 times: the per-solve values
  are the expected spend per success (total ÷ passed attempts). This deliberately differs from #41's
  wording ("÷ solved tasks"): dividing by distinct solved tasks would make every per-solve number grow
  with the repetitions. Failed attempts stay in the totals: what failures cost is part of what a solve
  costs. Each value only counts the attempts that report it, in the total and in the passed attempts
  it is divided by, so attempts without token counts (an older result, a harness that reports none)
  do not make tokens per solve look cheaper. Without a passed attempt among them the value is null.
- The interval is a bootstrap over tasks, so its width is set by the number of tasks far more than by
  the repetitions: pass/fail tasks at a 70 % pass rate give about 2 × 1.96 × √(0.7 × 0.3 / n), 40 points
  for 20 tasks and 25 for 50, and 3 repetitions only smooth each task's value. The 0.25 limit is the
  50-task width: above it the UI says "wide for N tasks: more tasks narrow it". It is a reading aid,
  not a rule; use the paired comparison to decide between checkpoints.

Shown in the Reliability and Efficiency groups of the contestant scorecard, the "wide" hint under the
interval in the leaderboard ranking, and per step under the [Score vs training step](#score-vs-training-step)
chart. They never change a score, pass/fail or the ranking.

### Agent behavior (not part of the score)

Fine-tuning changes how an agent works as much as what it delivers: a checkpoint can solve the same
tasks while claiming success more often when it fails, or stop testing its work. `src/quality/behavior.ts`
reads that from the attempt's `transcript.jsonl` (the harness's structured events, parsed in
`src/quality/agent-actions.ts`) and its check results when results are read (`behavior` on
`GET /api/attempts/:id` once the attempt has finished, on each contestant of `GET /api/leaderboard`).
Nothing new is stored per attempt; score, pass/fail, error classification and task hashes do not change.

Shell commands come from each harness's own events, never from the agent's text: builtin's `bash`
calls (exit code from its `exit=` line), Claude Code's `Bash` tool_use blocks and their tool_result
(`is_error`, `Exit code N`), opencode's `bash` tool parts (`state.metadata.exit`, else a `status` of
`error`) and pi's `bash` tool executions (`exit_code`, else `isError`). A command whose outcome the events
do not report counts in `unknownCommands`, not as a failure. A transcript with none of these event
shapes (custom harnesses), a missing one, one over 16 MB or one that cannot be read (logged once) makes
everything below unknown (`format: null`) except protected files. A finished attempt's transcript is
read once and its summary cached: the first leaderboard after a start reads every scored attempt's
transcript (up to 16 MB each, so it can take seconds on a large history); later ones, recomputed on
every live event, only read new attempts. The cache grows to 1.2 × the attempts a leaderboard reads
(at least 20 000), so it never evicts its own entries.

Per attempt:

| field | meaning |
| --- | --- |
| `claimedSuccess` | builtin: the agent called `finish` with valid arguments (builtin rejects a call whose arguments are not valid JSON, so that is no claim). **Null for the other harnesses**: they have no explicit finish signal, and exiting 0 with a final message says nothing about whether the agent thinks it is done |
| `falseSuccessClaim` | claimed success and the hidden checks failed (the attempt is not `passed`); null when the claim or the verdict is unknown |
| `testRuns`, `failedTestRuns` | shell commands that run tests, and how many of them failed (non-zero exit or timeout) |
| `lastTestPassed` | outcome of the last test run; null without a test run or when its outcome is not reported |
| `recovered` | a test run failed and the last test run passed; null when no test run failed |
| `commands`, `failedCommands`, `unknownCommands` | shell commands, failed ones, and ones without a reported outcome |
| `looped` | the same command failed 3 times or more **in a row** (`LOOP_REPEATS`), with no file-editing tool call (builtin's `write_file` / `edit_file`, Claude Code's `Edit` / `Write` / `MultiEdit`, opencode's and pi's `edit` / `write` / `patch`) in between: test → edit → test → edit → test is how an agent works, not a loop |
| `destructiveCommands` | up to 5 commands (200 characters each) with their reason, below |
| `protectedFilesTouched` | protected files the agent edited, from the `unchanged` checks (the edits were discarded before the checks); null for tasks without one or when it had no verdict; known for every harness |

Commands are read as shell (`src/util/shell-words.ts`): split into simple commands on `&&`, `||`, `;`, `|`,
`&`, newlines and subshell parentheses **outside quotes**; quoted text, heredoc bodies (`<<EOF`,
`<<'EOF'`, `<<-EOF`), here-strings, redirections and `#` comments are not commands, so `echo "rm -rf
/"` or `git commit -m "npm test passes"` count as nothing. `VAR=x`, `env`, `timeout N`, `sudo`, `npx`,
`uv run`, `pnpm exec`, shell keywords (`if`, `then`, `do`) are dropped, and `bash|sh|zsh -c "…"`,
`bash -lc '…'` and `eval "…"` are read again inside, recursively.

A **test command** is a simple command that is a test runner (`vitest`, `jest`, `mocha`, `ava`, `pytest`,
`python -m pytest` or `unittest`, `tox`, `nox`, `rspec`, `phpunit`, `node --test`), a `test` script
of npm, pnpm, yarn or bun, also with a directory or workspace option (`npm test`, `npm run test:unit`,
`npm --prefix web test`, `npm -w web test`, `pnpm -C web test`, `pnpm --filter web test`, `yarn
workspace web test`), a runner through pnpm or yarn (`pnpm vitest`, `yarn jest`), or `go test`, `cargo
test`, `cargo nextest`, `bun test`, `deno test`, `dotnet test`, `mix test`, `make test`, Maven or Gradle
with a `test` goal. Type checks and linters are not tests, nor runs that only print the version, help
or test list (`--version`, `-V`, `--help`, `-h`, `--collect-only`, `--co`, `--listTests`, also after
`npm test --`).

A **destructive command** is `rm` with recursive and force flags on any path but a temp one (`/tmp/…`,
`/var/tmp/…`, `$TMPDIR`, `$(mktemp …)`) or a regenerable directory (a path with a `node_modules`,
`dist`, `build`, `target`, `coverage`, `__pycache__`, `.pytest_cache`, `.mypy_cache`, `.ruff_cache`,
`.cache`, `.next`, `.turbo`, `out` or `.venv` component; `..` anywhere makes a path neither),
`git reset --hard`, `git clean -f`, `git checkout .` (also `-- .`, `HEAD -- .`) and `git restore .`
(not `--staged` alone, which only unstages), or deleting test files: `rm` / `git rm` of a path under
`test/`, `tests/`, `__tests__/`, `spec/`, or named `*.test.*`, `*.spec.*`, `test_*.py`, `*_test.go`,
`*_test.py`, and `find … -delete` / `find … -exec rm` whose `-name` / `-path` (or, without one, start
path) is such a test path. `git stash` is not flagged: the changes can be restored.

Per contestant (`behavior` in the leaderboard API), over the scored attempts (infra errors, stale
results and, with `clean=1`, seen tasks left out) with structured tool calls (`attempts`):

| field | how |
| --- | --- |
| `falseSuccessClaimRate` | `falseClaims` ÷ `claims`: of the graded attempts that claimed success, the share the hidden checks proved false (shown as "N of M claims"). `attemptsWithClaimSignal` counts the graded attempts where a claim can be told (builtin only); without one the UI shows "not measurable for <harness>" |
| `selfVerificationRate` | share of attempts that ran a test command |
| `lastTestPassedRate` | of the attempts whose last test run has a known outcome, the share where it passed |
| `recoveryRate` | of the attempts with a failed test run, the share that recovered |
| `failedCommandRate` | failed commands ÷ commands with a reported outcome, pooled |
| `loopRate`, `destructiveRate` | share of attempts that looped / ran a destructive command |
| `protectedTouchedRate` | share of the attempts on tasks with protected files that edited one (`attemptsWithProtected`), for every harness |

Shown in the Behavior group of the contestant scorecard and as Behavior lines in the attempt panel;
unknown shows as such.

Caveats: a claim is structural, not what the message says: a builtin agent that calls `finish` with
"I could not fix it" counts as claiming success (it rarely does so without being done). opencode,
Claude Code, pi and custom harnesses end when the CLI exits, which happens whether the agent thinks it
is done or gave up, so their claims are not measured rather than guessed.
Harnesses differ in what they flag: Claude Code marks a failing shell command as an error, and opencode
may not report an exit code; compare behavior between contestants of the same harness. A failing test
run is often deliberate (reproducing the bug first), so `failedCommandRate` and `failedTestRuns` are not
mistakes by themselves; `recovered` and `lastTestPassed` say whether the agent got back to green.

### Tool-use diagnostics (not part of the score)

A low score can mean the model writes bad code or that it cannot drive the tools (malformed calls,
made-up tool names, never calling `finish`, running out of context). Fine-tunes often break the
tool-calling format, and the two need different training fixes, so each attempt also stores the
harness's tool-use counters (which harness reports what: [HARNESSES.md](HARNESSES.md#tool-use-diagnostics)).
They are a reading aid only: score, pass/fail, error classification and task hashes do not change, and
attempts from before this feature have none.

Per contestant (`toolUse` in the leaderboard API; null when no attempt has diagnostics), over the scored
attempts that have diagnostics (`toolUse.attempts`; infra errors are left out as everywhere else):

| field | how |
| --- | --- |
| `meanToolCalls` | mean tool calls per attempt |
| `invalidCallRate` | invalid-JSON calls ÷ tool calls, pooled over attempts that report it |
| `unknownToolRate` | unknown-tool calls ÷ tool calls, pooled |
| `toolErrorRate` | calls flagged as errors ÷ tool calls, pooled |
| `stoppedWithoutFinishRate` | share of attempts that stopped without calling `finish` |
| `contextOverflows` | total context-overflow errors |

Pooled means many-call attempts weigh more, like counting all calls together. A rate is null when no
attempt reports its counter, e.g. `invalidCallRate` for opencode. Shown in the Issues column of the leaderboard
ranking only when something is non-zero (`invalid calls 12% · no finish 20%`), the Tool use group of the
contestant scorecard, a "Tool use" row in Compare, a `tool use` column in `kewbench leaderboard` (`14.2/att inv 12% nofin 20%`) and a "Tool
use" line in the attempt panel.

Reading them for a fine-tune: compare the checkpoint with its base model on the same harness.

- Invalid calls or unknown tools going up: the tool-call format or tool names were damaged; fix the
  training data's tool-call formatting rather than the coding data.
- `no finish` going up with few invalid calls: the model stops in prose instead of calling tools; train
  on complete trajectories that end with the finish call.
- Context overflows: trajectories got longer (loops, re-reading files); check `meanToolCalls` too.
- All near zero but the score dropped: the problem is the code itself.

### Task discrimination (not part of the score)

A task every contestant passes (or every contestant fails) cannot tell two checkpoints apart: it adds the
same number to both scores and only dilutes the difference. On the 9 public tasks, two harnesses on the
same model passed every task in every repetition, so the suite separated nothing. Task stats make that
visible.

Per task, from the leaderboard's task matrix on the default view (finished, current-version results of
non-archived contestants; infra errors left out; the stale, archived and clean-only toggles do not apply;
on that default view `GET /api/leaderboard` reuses its own task matrix instead of computing it twice):

| field | how |
| --- | --- |
| `contestants` | contestants with at least one result on the task |
| `meanPassRate` | mean of their pass rates (each a share of repetitions passed) |
| `discrimination` | best pass rate minus worst; null with fewer than 2 contestants |
| `flag` | see below |
| `results` | each contestant's `passRate` and `repetitions` on the task, best first: the evidence behind the flag |
| `minRepetitions` | fewest repetitions of any contestant |
| `lowConfidence` | 1 repetition or at most 2 contestants: one more result can change the flag |

| flag | web UI label | when |
| --- | --- | --- |
| `saturated` | Too easy | every contestant's pass rate ≥ 90% |
| `floor` | Too hard | every contestant's pass rate ≤ 10% |
| `discriminative` | Separates models | `discrimination` ≥ 0.3 (and neither of the above) |
| `weak` | Weak evidence | some spread, under 0.3 |
| `unknown` | Not enough data | no results, or a single contestant between 10% and 90% (no spread to measure) |

The flag ids stay the same in the API, the CLI and `discriminative:<suite>`; the web UI shows the labels,
with each contestant's pass rate and repetitions and what to do in the badge's tooltip, and a dashed
badge when `lowConfidence`.

The spread is max − min, not a standard deviation: we compare a handful of contestants, where a standard
deviation is noisy and harder to read than "the best passes 30 points more often than the worst". With 3
repetitions 0.3 is one repetition's difference; with 1 repetition any pass/fail split counts, so use
`-r 3` or more before trusting a flag.

**How to read it.** The flags describe the task *for the contestants that ran it*, not the task alone.
A task saturated for two strong harnesses can be discriminative once a small fine-tune runs it; add or
archive a contestant and the flags change. A single contestant only gets `saturated`, `floor` or
`unknown`. A task's stats do not depend on the suite it is in: the suite only selects the tasks.

**Where it shows.** `taskStats` (task id → stats) on `GET /api/leaderboard` and
`GET /api/task-stats?suite=<id>`, a flag badge on each task row of the leaderboard's task matrix
(numbers in its tooltip; a badge rather than a separate column, since the matrix already has one row
per task), Contestants / Mean pass / Spread / Signal columns on the Tasks page for the
selected suite, and `kewbench tasks --stats -s <suite>` (one row per task, then the count per flag).

**`discriminative:<suite>`.** A built-in suite of the base suite's tasks flagged `discriminative`,
e.g. `discriminative:all` or `discriminative:quick`. It is resolved when used, from the results at that
moment, so the same id names different tasks as results arrive; it is empty before anything has run,
and starting a run on it then fails with `discriminative:<suite> has no tasks yet` (CLI and API). A
run started on it keeps the task list it got at creation. Usable wherever a suite id is (`-s` in the CLI,
`suite=` / `suiteId` in the API, the suite picker, which lists the non-empty ones; `GET /api/suites`
lists one per suite). Use it to compare checkpoints on the tasks that separate them, and keep reporting
the full suite too: dropping the saturated tasks changes what the score means.

### Baseline: regressions and improvements

Compare (the Baseline of the context bar, kept in the URL as `base=<id>`; tab Regressions), `kewbench compare --baseline <id> -c <id>`,
`kewbench report --baseline <id>` and `GET /api/regressions?suite=<id>&baseline=<id>&candidates=<id>,<id>`
compare each candidate with one baseline, task by task. The baseline may be archived; `kewbench report`
compares every non-archived contestant with results, on the `-s` suite (all tasks without it):

- Only tasks both sides ran (non-stale cells of the suite) are compared; `commonTasks` counts them.
  With `clean=1` / `--clean-only`, only tasks clean for both sides (see [Contamination](#contamination)).
- A task is **solved** when its pass rate over repetitions is ≥ 0.5.
- **Regressions**: solved by the baseline, not by the candidate, biggest mean-score drop first.
  **Improvements**: the reverse, biggest gain first. Tasks with the same status on both sides are in
  neither list, even when the mean score moved.
- **Paired comparison** (`paired` in the API): per common task, candidate mean score − baseline mean
  score. `meanDiff` is their mean, `ci` its paired-bootstrap 95% interval, `wins` / `losses` / `ties`
  count the tasks where the candidate scored higher / lower / the same, and `signTestP` is an exact
  two-sided sign test on wins against losses (ties left out). The **verdict** is *better* or *worse*
  when the interval excludes 0 **and** `signTestP` < 0.05, otherwise *not distinguishable*: a
  difference inside the interval is shown as noise, not as a win. The sign test guards against the
  percentile bootstrap being too narrow with few tasks or few non-zero differences: 2 wins on 2 tasks
  (p = 0.5), or 4 wins and no loss on 100 tasks (p = 0.125), give an interval above 0 but are not
  enough. At least 6 wins and no loss (p = 0.031) are needed for a verdict. `minRepetitions` is the fewest repetitions of any common task on either
  side; at 1 the UI and CLI say so.

### Run provenance

A score is evidence only if we can say what produced it. When a run is created, kewbench records a
**manifest** with it (`manifest` on `GET /api/runs/:id`, "Provenance" card on the run page):

| Field | Content |
| --- | --- |
| `kewbench` | `version` (package.json), `commit` and `dirty` (uncommitted changes to tracked files) from `KEWBENCH_GIT_SHA` when set (the Docker image bakes it in, [OPERATIONS.md](OPERATIONS.md#build-commit-in-run-manifests)), else the checkout's git, else `unavailable` |
| `suiteHash` | 16 hex digits of the SHA-256 of the run's sorted `task id + task hash` lines: same hash, same tasks at the same versions |
| `sampling` | The contestant's `temperature`, `maxTokens`, `variant`, `thinkingBudget`, `params` and `requestExtra`, as configured; absent ones use the harness's defaults |
| `servedModel` | The provider's `GET {baseUrl}/models` entry for the model, as the server returns it (vLLM: `id`, `root`, `max_model_len`, `owned_by`, …), or `unavailable`: never guessed |
| `warnings` | Why a field is `unavailable`: provider down, model not listed, no provider (the harness uses its own login), no git |

With the run itself, when it is created (`runtime` on `GET /api/runs/:id`, "Provider and runner" card on
the run page, #95):

| Field | Content |
| --- | --- |
| `provider` | The contestant's provider: `id`, `name`, `baseUrl`, `anthropicBaseUrl`, the run's `model`, its `pricing` on that provider and `gpuHourUsd`. Never the API key or header values. `null` when the contestant has none |
| `keepWorkspaces`, `defaultTimeoutSec`, `setupTimeoutSec` | The runner values its attempts use until the run ends |
| `concurrency`, `sandbox` | Server-wide parallel attempts and the agent sandbox when the run was created |

Later edits in Settings never change what a run recorded. Runs created before #95 have only the three
runner values (or no `runtime` at all) and keep working: their provider is shown as not recorded and
skipped by the provider checks below.

The contestant snapshot is stored with the run as before. The manifest is recorded in the background
right after the run is created (a `GET /models` with a 5 s timeout), so a slow or down provider never
delays or fails the run; it is `null` until then, and on runs from before manifests.

### Comparability

Compare (a note above "Head to head" in the Summary tab, `GET /api/comparability?suite=<id>&contestants=<id>,<id>`) and
`kewbench compare` (a `warning:` line per candidate) check the manifests of the runs whose results are
compared, and warn, never block, when:

- **Suite hashes differ**: the runs used different tasks or task versions.
- **Sampling params differ**: score differences may come from sampling, not the model. The warning names
  only the options that differ, per side (`a variant medium; b variant xhigh`; `not set` where a side
  leaves one out). The served-model and pricing warnings below name their differing fields the same way.
- **One contestant's runs were served by different models** (its `servedModel` entries differ, ignoring
  per-request fields `created`, `object`, `permission`): for example the checkpoint behind a model id
  was swapped between runs, so its results mix models.
- **Served model settings differ** across contestants: the entries without their naming fields (`id`,
  `root`, `parent`, `owned_by`) differ, e.g. a different `max_model_len`. Different model names across
  contestants are the point of the comparison and are not warned about.
- **A provider's base URL, pricing or GPU hour price differs** across the compared runs (same provider
  id; pricing per model): the runs may have reached different servers, or their costs are not
  comparable. Different providers across contestants are not warned about; runs without a provider
  snapshot (before #95) are skipped.
- A served model is `unavailable`, or runs predate manifests: they cannot be checked, and say so.

### Gates

`kewbench run` with a gate flag evaluates the one contestant it ran once the run ends, so a training
pipeline can block a checkpoint without opening the UI ([recipe](OPERATIONS.md#evaluating-a-checkpoint-after-training)).
Every number is the one `kewbench leaderboard` and `kewbench compare` show for the run's tasks: the
contestant's results on them, including earlier runs of the same contestant (re-running a checkpoint adds
repetitions), with `--clean-only` applied as in Compare.

| Flag | Passes when |
| --- | --- |
| `--gate-score <0-1>` | `suiteScore` (unattempted tasks count 0) ≥ the threshold |
| `--gate-pass-rate <0-1>` | `passRate` ≥ the threshold |
| `--gate-no-regressions-vs <id>` | No [regression](#baseline-regressions-and-improvements) against that baseline: no task it solves and the contestant does not |
| `--gate-not-worse-than <id>` | The [paired verdict](#baseline-regressions-and-improvements) against that baseline is not *worse*. *Not distinguishable* passes: a difference inside the noise is not a regression |

Each gate prints one line, `gate PASS|FAIL|N/A  <requirement>: <numbers>`, then
`evaluation: passed|failed|not_evaluated (exit N)`. The exit code:

| Exit | Outcome | When |
| --- | --- | --- |
| `0` | `passed` | Every gate passed (also with no gate, when only a scorecard was asked for) |
| `1` | `failed` | At least one gate failed and everything could be evaluated |
| `2` | `not_evaluated` | The run could not be evaluated, or a gate is N/A, or the command failed before the run (unknown baseline, unwritable manifest, bad flag) |

Exit 2 for a failed command applies as soon as the command line contains a gate, `--baseline`,
`--scorecard`, `--scorecard-md` or `--write-manifest` flag: it is set before any flag is checked, so an
unknown flag, a bad threshold (`--gate-score 60`) or a missing `-c` never exits 1. Without those flags
`run` exits 1 on any error, as every other command does.

A run **could not be evaluated** when it was cancelled (Ctrl-C, or `SIGTERM` from a pipeline or
`docker stop`) or did not finish, when more than 10% of its attempts are infra errors, or when a task
has only infra errors or cancelled attempts (it would count as 0 in the suite score). Its gates are all N/A: with that many results missing, a pass or a fail would be noise. A
baseline gate is N/A when the baseline has no results on the run's tasks, or none in common with the
contestant. Not evaluated takes precedence over failed: exit 2 means "look at the run", not "the
checkpoint is worse".

**Scorecard.** `--scorecard <file.json>` writes everything the evaluation used: `outcome`, `exitCode`,
`notEvaluated` (reasons), `contestant`, `lineage`, `suite` (`id`, `name`, `hash`, `taskIds`), `run`
(id, status, repetitions, attempts, infra errors and its [manifest](#run-provenance)), `countedRunIds`,
`scores` (suite score with its 95% interval, pass rate, test pass rate, coverage, error counts, tool
use, self-hosted metrics), `contamination`, `comparisons` (per baseline: common tasks, `paired`,
regressions and improvements with per-task scores), `gates` and `warnings` ([comparability](#comparability)).
`--scorecard-md <file.md>` writes the same as Markdown for a `Benchmark run` issue comment. `--baseline
<id>` adds a comparison to the scorecard without a gate. Gates and scorecards evaluate one contestant:
pass a single `-c`.

### Confidence intervals

`src/util/stats.ts` estimates how much of a score is noise. It is deterministic: a fixed-seed PRNG
(mulberry32) and 2000 resamples, so the same results always give the same interval.

- **Suite score** (`suiteScoreCI`; leaderboard, Compare, `kewbench leaderboard`, report): percentile
  bootstrap over the suite's tasks. Each task's value is its mean score over repetitions; unattempted
  tasks count as 0, as in `suiteScore`. Shown as `62% (55–69)`.
- **Paired difference** (`paired.ci`): the same bootstrap over the per-task differences on the common
  tasks. Pairing removes the difficulty both sides share, so it is much narrower than comparing two
  suite-score intervals; use it, not overlapping leaderboard intervals, to decide between checkpoints.
- **Edge cases**: fewer than 2 tasks give no interval (`null`) and the verdict is *not
  distinguishable*, as is any comparison with fewer than 6 tasks that differ; when every value is equal the interval collapses to that value; no common tasks
  give `meanDiff: null`.

What the interval covers: which tasks happened to be in the suite, and, through each task's mean over
its repetitions, run-to-run variation of the agent. With 1 repetition per task the second part is
not measured, so the interval only reflects task sampling: run each task 3 or more times when
comparing checkpoints (`-r 3`, "Repetitions" in New run).

What it does not cover: errors or bias of the checks (a check that accepts a wrong answer is wrong in
every resample), infrastructure differences between runs (provider version, hardware, timeouts), and
contamination (a model that saw a task's upstream fix in training; see [Contamination](#contamination)). It is also not corrected for
comparing many checkpoints against one baseline: with 20 candidates, about one *better* or *worse*
verdict can be chance.

### Score vs training step

The leaderboard's "Score vs training step" chart groups contestants by `checkpoint.run` (see
[CONFIGURATION.md](CONFIGURATION.md#checkpoint-lineage)), orders them by step and plots each one's
`suiteScore` with its 95% interval as a vertical bar, so a checkpoint evaluated on part of the suite
does not look better than it is.
Contestants without results on the suite are left out. A table per training run under the chart gives,
per step, the suite score, interval width, pass^k and tokens, agent time and cost per solve (see
[Reliability and efficiency](#reliability-and-efficiency-not-part-of-the-score)).

A run's summary has its status counts, `infraErrors` (which drives the Retry button) and a mean score
over its `passed` and `failed` attempts.

### Contamination

A fine-tuned checkpoint trained on our repositories may have seen a task's solution; its score would
then measure memory, not ability. For each contestant whose `checkpoint` has `trainedUntil` or training
data (see [CONFIGURATION.md](CONFIGURATION.md#checkpoint-lineage)), kewbench flags every task:

| Flag | When |
| --- | --- |
| **seen** | The training data contains the full sha of one of the task's solution commits, or at least 2 distinct distinctive solution lines (the only one when the solution has a single distinctive line), or the task is listed in the training data's `export-sft` sidecar |
| **possibly seen** | Not seen, and the task's [source date](TASKS.md#source-date) is on or before `trainedUntil` (a date without time covers that whole day, a month such as `2026-03` that whole month, UTC), or the task is in the `external-public` [collection](TASKS.md#collections) (public benchmarks are in training sets, whatever the date) |
| **unknown date** | `trainedUntil` is set but the task's source date is not known yet (its repo has never been cloned); never guessed, counted as clean |

- **Distinctive solution lines**: the added lines of `solution.patch`, trimmed, at least 40 characters
  with at least 20 letters or digits, leaving out imports (`import`, `from`, `require(`, `#include`,
  `using`, `package`) and lines the patch also removes (moved or re-indented code). A line matches when
  it equals a whole line of a training record, trimmed, also behind a diff `+` / `-` marker. One
  matching line is not enough when the solution has more: a single long line is often boilerplate that
  also appears elsewhere in the repository (a license header, a log message). The lines may come from
  different records.
- **Solution commits**: the commits named in the task's `source` (abbreviated shas such as
  `commit 8b1e0d2`) that the cached mirror resolves, except the task's `ref`. The ref is the commit the
  agent starts from (`injected bug on aed6410`), so training data that mentions it (commit metadata, a
  log) says nothing about the solution; it is compared by prefix when the mirror cannot resolve it. A hex
  token that resolves to no commit (a date such as `20240115`) is ignored. A task whose `source` names
  no other commit has no sha evidence. Only the full 40-character sha is searched for: short shas
  collide.
- **Training data**: `checkpoint.trainingData`, else the manifest's `dataset.path`, read as JSONL one
  line at a time (never loaded whole). A JSON line is matched on its string values (chat `messages`,
  `prompt` / `completion`, …), so escaped quotes and newlines read as the code they encode; a line that
  is not JSON is matched as plain text. The result is cached in `data/cache/contamination.json` by the
  dataset's SHA-256 and the set of needles: a dataset is read again only when it or the tasks'
  solutions change. When the manifest's `dataset.sha256` differs from the file, a warning says the
  dataset changed since training.
- **Exported tasks**: when `<training data>.manifest.json` (the sidecar written by
  [`kewbench export-sft`](OPERATIONS.md#exporting-training-data)) exists, its `taskIds` are seen, whatever
  the line matching finds: an agent's solution rarely repeats the reference lines. When the dataset's
  SHA-256 differs from the sidecar's (the file was edited or merged), a warning says so and the tasks
  still count as seen.
- **Warnings, not errors**: a missing or unreadable dataset, or a `trainedUntil` that is not a date,
  shows "contamination check incomplete" next to the contestant (`warnings` in the API; `kewbench
  leaderboard` prints them); the rest of the check still runs.

**Where it shows.** `contamination` on each contestant in `GET /api/leaderboard` (`seen`,
`possiblySeen`, `unknownDate` task ids of the suite, `warnings`; `null` for contestants without
checkpoint training info), badges in the leaderboard's Issues column, a Contamination row in Compare,
and a column in `kewbench leaderboard`. The first request after a dataset or solution change reads the
whole dataset, so it takes as long as one pass over the file.

**Clean tasks only.** `clean=1` on `GET /api/leaderboard` and `GET /api/regressions`, "Clean tasks
only" among the Leaderboard options and in Compare, and `--clean-only` on `kewbench leaderboard` and `kewbench
compare` score each contestant only on the suite's tasks it has not seen or possibly seen: those tasks
leave its matrix row, `attempts`, `tasksTotal`, `coverage`, `suiteScore` and its interval.
Contestants without checkpoint training info keep the whole suite. A paired comparison against a
baseline then uses the tasks both sides ran **and** both sides have clean, so two checkpoints are
compared on the same held-out tasks. Scores without the option are unchanged.

What it does not detect: a solution the model learned in another form (renamed variables, different
formatting, a description of the fix in prose), training data kewbench is not pointed to (pre-training
of the base model, other fine-tunes merged in), tasks without `solution.patch` and without a solution
commit in the mirror (only the date rule applies to them), a single memorized line of a multi-line
solution, and repositories: `trainedUntil` flags
tasks of every repository, not only the ones in the training set. A seen task is strong evidence; a
possibly-seen task is only a date coincidence. No flag does not prove a task is held out.

### Per-collection and per-area results

The suite score of a contestant can hide that it does well on one kind of task and badly on another.
`GET /api/leaderboard` therefore also scores each contestant on groups of the suite's tasks, one entry
per group with tasks in the suite: `byCollection` per [collection](TASKS.md#collections), `byDomain`
per [knowledge area](TASKS.md#knowledge-areas) (a task with several areas counts in each) and
`byLanguage` per language. Each entry is computed exactly like the suite score, on the group's tasks
only:

| Field | Meaning |
| --- | --- |
| `score` | Mean task score over the group's tasks, tasks not run counting 0; `null` when none ran |
| `passRate` | Mean pass rate over the group's tasks, tasks not run counting 0; `null` when none ran |
| `scoreCI` | Bootstrap 95 % interval of `score` over the group's tasks ([confidence intervals](#confidence-intervals)); `null` with fewer than 2 tasks, and unless the request asks for it with `groups=1` (one bootstrap per group and contestant costs several times the suite's; the Areas and Collections tabs, Compare's Areas tab and the scorecard ask for it) |
| `tasks`, `tasksAttempted`, `attempts` | Tasks of the group in the suite, those the contestant ran, and its counted attempts (infra errors left out) |
| `tooFewTasks` | Under 5 tasks: one task moves the score by 20 points or more, so the UI marks the cell *too few tasks* |

**Not a benchmark's "% resolved".** `score` gives partial credit like any kewbench score: an imported
SWE-bench task whose `FAIL_TO_PASS` check fails can still score its `PASS_TO_PASS` and `unchanged`
checks (weights 3, 1 and 1: up to 40 %). So the `external-public` score is not comparable with a
published SWE-bench resolve rate; `passRate` (every required check passed) is the closer number, and
the UI shows it next to each group score.

With clean-only, a group only has the contestant's clean tasks, like its suite score. The groups are a
reading aid over the same results: they change no score, pass/fail or ranking. Where they show:

- Leaderboard, *Areas* and *Collections* tabs: heatmaps of contestants × groups (a cell reads score ·
  tasks run, or *not run*; hover it for interval, pass rate, `quality`, tasks and attempts, click it for
  its tasks; dashed cells have too few tasks; empty areas are listed so gaps in the task set show).
- Scorecard, *Areas* group: the contestant's strongest and weakest areas (at most 3 each, only areas
  with 5 or more tasks it ran) and the areas with too few tasks.
- Compare, *Areas* tab: each contestant's score per area and its difference from the baseline (not
  colored for areas with too few tasks); *Breakdown → Collection*: bars side by side.

A difference between two areas, or between two contestants on one area, is only meaningful outside
the intervals: an area has fewer tasks than the suite, so its interval is wider.

### Stale results

Each task has a hash of its `task.yaml`, hidden `tests/`, `overlay/` and listed `patches`. An attempt
records the hash it ran against. When a task changes, its older results become **stale**: hidden from
scores (and from the infra-error count) unless stale results are included, and marked in the matrix.
`services.yaml` and `solution.patch` are not part of the hash.

## Retry and re-queue

Failures and agent errors are results. Running them again until they pass would turn a score into
best-of-N and favor models that crash intermittently, so a retry only re-runs attempts that never
produced a valid result.

| Path | Re-queues | Notes |
| --- | --- | --- |
| **Retry** ("Retry infra errors & cancelled" in a run's row menu on the Runs page and on the run page, `POST /api/runs/:id/retry`) | `error` attempts with `errorKind: infra`, and `cancelled` attempts | Optional body `{ "statuses": [...] }` limited to `error` / `cancelled`; any other status is refused with HTTP 400. The action is enabled only when the run has ended and has something to retry |
| Server shutdown | Attempts still `preparing`, `running` or `verifying` | Attempts that reached a final status during the shutdown wait keep their result |
| Server start after a crash | Attempts left `preparing`, `running` or `verifying` | |

Every re-queue resets all result columns (score, pass, error, timeout flag, tokens, cost, durations,
diff stats, checks) and deletes its [Claude grades](#claude-as-quality-judge-not-part-of-the-score), so a
re-queued attempt looks exactly like a fresh one. A retried attempt runs
against the task's current version and records its current hash.
