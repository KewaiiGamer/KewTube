# Web UI

The web UI (`npm start`, port 7420) is a benchmark lab: a sidebar with the pages, a context bar with the
choices that apply everywhere, and pages split into tabs instead of long stacks of cards. Pages
scroll only vertically: wide tables leave out low-value columns or turn into blocks (see
[Tables](#tables)), and the task matrix scrolls in its own box. It works at laptop width and,
read-only, on a phone, in light and dark, with reduced motion.

## Layout

| Area | What it holds |
| --- | --- |
| Sidebar | The pages below, **Docs** (the documentation site at `/docs/`, in a new tab), the live "N running" indicator (links to Runs) and **New run**, always visible. Up to tablet width (1024 px) it is a drawer: a top bar with a menu button opens it over the page (Refresh and New run stay in the top bar as icon buttons), and a link, the backdrop or Escape closes it |
| Context bar | **Suite** and **Baseline**, shared by all pages and kept in the URL; **Refresh** fetches everything on screen again |
| Page | Its title, its own options and tabs; the attempt panel slides in from the right |
| New run | Dialog from the sidebar, a scorecard, a task or a run (Run again): contestants, then the tasks, repetitions and parallel attempts. Tasks come from one of four modes, each explained under its switch: **Suite**; **Collection** and **Areas** (knowledge areas and languages), several at once, each with its task count, how many are not validated and *too few tasks* under 5, plus a check-all per list; **Pick tasks**, with search, filters by repository, area, difficulty and category, and select all / clear on what the filters show. Tasks not validated (no passing `kewbench validate` of their current version) are marked and counted; *Only validated tasks* (off by default; *Hide tasks not validated* in Pick tasks) leaves them out, except tasks picked by hand. Without a GitHub token (`GET /api/meta` `githubToken: false`) private tasks on GitHub are marked *needs GITHUB_TOKEN* and left out of a suite, collection or area, with a note and their count (a custom selection); when one is picked by hand, Start is disabled with that reason. A task counts as validated when `kewbench validate` accepted its current version. A whole suite, or one whole collection or area, runs under its id; a selection with tasks left out or several groups runs as a custom selection of task ids, and the summary says so. Task folders that failed to load are listed with their error. Under the modes a live summary says what will run: tasks × repetitions × contestants = attempts, a time estimate from each task's median attempt time (tasks never run count as the median task), task counts per difficulty and area, and the chosen tasks in an expandable list where any can be removed (which switches to Pick tasks with the rest). The footer repeats the counts |
| Attempt panel | Opens from any attempt, matrix cell or task result, the same everywhere: tabs Overview (numbers with the attempt's [Quality score](SCORING.md#quality-score-not-part-of-the-score) and its components on hover, error, tool use, quality: broke existing tests, diff vs the reference, static errors and answer completeness, behavior: false success claim, tests the agent ran, failed and destructive commands, protected files, checks with test counts, the agent's final message), Judge (Claude's grade per criterion as bars with the rationale, issues found, summary, model and cost; or why there is none and where to grade), Agent log (streams live while the attempt runs), Diff, Checks (`verify.log`), Prompt, Setup (`prepare.log`); **Prev / Next** (or `k` / `j`, also `[` / `]`) walk through the attempts of the view that opened it |

## Pages

| Page | URL | Tabs and options |
| --- | --- | --- |
| Overview | `#/overview` (home) | KPI tiles of the best contestant on the suite (suite score with its interval, pass rate, tests passed, tool error rate, output tokens/s, coverage), signals (runs in progress or blocked, too few repetitions, saturated suite, contamination, infra and agent errors, runs not comparable), latest runs and what is running now |
| Leaderboard | `#/leaderboard` | Tabs: Ranking (ordered by score as in [SCORING.md](SCORING.md#aggregation), said above the table; the rank beside each name, in the sticky first column (`#1`, or `=2` when it is shared: 1 + the ranked contestants above whose 95% suite-score interval lies entirely above its own, explained in the header's help); sorting by another column reorders within each group and *Back to rank order* restores it; one column per question: **Correctness** (score, suite score bar with its 95% interval, *based on N tasks* under 20 tasks), **Quality** ([Quality score](SCORING.md#quality-score-not-part-of-the-score), no judge needed; hover for its components), **Reliability** (pass^k, errors to check), **Efficiency** (median solve, tokens/s, cost per attempt), **Coverage** (tasks run); under each name a muted one-line verdict from the numbers (how much it solves, strongest and weakest area, solution quality, sample size, errors); contestants under 90% coverage are listed apart under *Not ranked yet*, with a provisional score and how many more tasks to run; a legend under the table; hover the correctness for all metrics; option Claude judge grade, shown under Quality as an optional opinion), Areas (heatmap contestants × [knowledge areas](TASKS.md#knowledge-areas) and languages, with every area listed so gaps show), Collections (heatmap contestants × [collections](TASKS.md#collections) of the suite; a row label makes its collection the suite). In both, a **Leader** column names who leads each group (the best score and anyone whose interval overlaps it; *no clear leader* when every contestant overlaps it; none with fewer than 5 tasks) and the leaders' cells are ringed; a cell reads *62% · 3/31* (score · tasks run of the group's tasks) colored by the score, or *not run* (none of its tasks ran, never shown as 0%); hover or focus it for the interval, pass rate, Quality score, solved / failed / not run counts and attempts; click it for the tasks behind it (a solved or failed one opens its latest attempt); dashed cells have fewer than 5 tasks and the legend says why, Task matrix (sticky task column and header, the discrimination flag and spread per task beside the task, heat cells; a cell opens its latest attempt), Score vs cost / time (with agent time, tokens and tokens/s per contestant), Training runs. Options: include stale results, include archived contestants, clean tasks only ([contamination](SCORING.md#contamination)); Export CSV |
| Compare | `#/compare` | Up to 6 contestants (the baseline first). Tabs: Summary (comparability warnings naming only the options that differ, head to head), Tasks (only where results differ, or all), Regressions (against the baseline), Areas (score per knowledge area and difference from the baseline), Breakdown (by category, repository, difficulty or collection). Option: clean tasks only |
| Checkpoints | `#/checkpoints` | Score vs training step (with reliability and efficiency per step), lineage and contamination per checkpoint, and the commands that evaluate and gate a checkpoint |
| Runs | `#/runs`, `#/runs/<id>` | Every run with progress, Cancel while it runs and a row menu (Open run, Retry infra errors & cancelled, Run again, Delete run). Cancel and Delete ask in a dialog first; Cancel says how many queued attempts are dropped, how many running ones are stopped (they end `cancelled`, not failed) and how many finished ones keep their results. While a run action is sent its button shows a spinner and the run's actions are disabled; a cancelled run shows `cancelling…` until its last attempt stops, then `cancelled`, updating live; a run's attempts (filter by task or status; Quality of each solved attempt), the collections it covered and provenance; on the run page **Export logs** opens a dialog (attempts: all, only infra errors or only failed, each with its count; preselected *Only infra errors* when the run has some) whose **Download .tar.gz** saves the run's log archive ([OPERATIONS.md](OPERATIONS.md#exporting-a-runs-logs)) |
| Tasks | `#/tasks`, `#/tasks/<repo>/<task>` | Tasks of the suite with filters (search, collection, repository, category, difficulty, signal; public benchmark tasks are marked *likely seen*; private tasks on GitHub are marked *needs GITHUB_TOKEN* when no GitHub token is configured), a legend and counts per signal, and each task's [signal](SCORING.md#task-discrimination-not-part-of-the-score) in plain words (*Separates models*, *Too easy*, *Too hard*, *Weak evidence*, *Not enough data*; hover for each contestant's pass rate and repetitions and what to do; dashed = low confidence, 1 repetition or 2 contestants); a task's page shows its prompt, hidden checks, setup, every contestant's result (opening the attempt panel) and its signal |
| Contestants | `#/contestants` | Contestants with their harness, model and options; New contestant, Edit (Duplicate for derived ones), Run, and New checkpoint, Duplicate, Create variants, Archive / Delete in the row menu ([Contestant options and variants](#contestant-options-and-variants)) |
| Scorecard | `#/contestants/<id>` | One contestant on the suite: verdict against the baseline, score with interval, quality (Quality score with its interval and attempts covered, tests passed, broke existing tests, diff size vs the reference, files outside it, introduced static errors, answer completeness), reliability (interval width and the tasks it covers, with a hint when it is wide, solved every time / at least once with their k), efficiency (tokens, agent time and cost per solve), behavior (false success claims as "N of M claims", or "not measurable" for harnesses without a finish signal, ran tests, recovery, failed, repeated and destructive commands, protected files), tool use, Claude judge (mean grade, per criterion, agreement with the tests, refusals), areas (strongest and weakest knowledge areas, areas with too few tasks), lineage with its step trend, and its tasks |
| Settings | `#/settings` | **Export** (downloads the setup as YAML, without keys) and **Import** (pick an export file, see what is added, changed or unchanged, confirm; never deletes), see [Export and import](CONFIGURATION.md#export-and-import); OpenAI-compatible and Anthropic account providers (add, edit, delete; a typed API key or account token is never shown again; an account provider shows its **Sign-in** state and a **Test** button, see [Provider keys](CONFIGURATION.md#provider-keys)), the server (version, auth, concurrency, judge model, harnesses), Runner (parallel attempts, keep workspaces, agent and setup timeouts, repetitions of a new run, each with its source; **Edit settings** opens a dialog, saved on the server and applied at once, Reset to default; runs keep the values they were created with) and Judge: a compact card with the state (off / not ready / ready), whether Claude grading is on and whether that is saved here or the default (off), the chosen credential and whether it can sign in (never the credential), model · effort, auto · budget ("subscription: no per-call cost" on the subscription), Test connection, **Edit settings** (on/off, model, effort, auto, budget; saved in the database, the judge's only source, and applied at once; Reset to defaults turns Claude off and keeps a judge-check provider or price copied from the config file) and **How to connect** (a warning with the cause and this button when the chosen credential cannot sign in): a chooser *Claude subscription* (recommended, the default) / *Account provider* / *API key* with each one's steps and Copy buttons (`docker compose exec -u kewmark kewbench claude` then `/login`; pick an Anthropic account provider; the `ANTHROPIC_API_KEY=` line in `.env`, then `docker compose up -d`), whether the server has it, **Test connection** on the choice before saving (one short judge check on the subscription), **Use this credential** (`PUT /api/judge/settings`) |

## Contestant options and variants

- **Options form.** New contestant, Edit and Duplicate open one form with typed fields for the
  harness (temperature, max turns, max output tokens, reasoning effort, thinking budget, timeout,
  max parallel attempts, request params, prices, …), each with its hint. Values are checked against
  the same limits as [`contestants` in the config](CONFIGURATION.md#contestant-options) before
  saving, and the error names the field. Options the form has no field for (`requestExtra`,
  `contextChars`, `agent`, …) are kept as they are.
- **Duplicate.** Copies a contestant into a new one (id `<id>-copy`, editable) with all its settings;
  the original and its results stay as they are. Contestants once defined in `kewmark.config.yaml`
  are ordinary dashboard entries since #93 ([CONFIGURATION.md](CONFIGURATION.md#upgrading-from-kewmarkconfigyaml)).
- <a id="new-checkpoint"></a>**New checkpoint.** When the model server serves a new checkpoint, *New
  checkpoint…* in the row menu creates a contestant with the same harness, provider and options and
  the new model id (suggested from the provider's models), with an id suggested as
  `<harness>-<model>[-step<N>]`, an optional training step and run (lineage for Score vs training
  step; the base's manifest and training data are not copied), and optionally archives the base
  contestant. Each checkpoint keeps its own results. *Create and run* opens New run with it.
- **Variants.** *Create variants…* picks one option (those the harness applies: temperature or
  `params.temperature`, `params.top_p` or any other request param, max turns, max output tokens,
  reasoning effort, thinking budget, timeout; the current value shows under it) and a list of values,
  up to 12, previews the names it will create, and creates one UI contestant per value with every other setting copied: named `<name> · temp 0.7`, id
  `<id>-temp-0.7`. Nothing is created when a value is invalid or an id already exists. *Create and
  run* opens New run with the variants selected (one run per variant). API:
  `POST /api/contestants/<id>/variants` with `{ "option": "temperature", "values": ["0", "0.2", "0.7"] }`.
- **Telling variants apart.** Where contestants share harness, provider and model, the leaderboard's
  Ranking and the Runs list show the option values that differ between them under the name
  (`temperature 0.7`, `params.top_p 0.95`; `default` when one does not set it). Runs show the options
  recorded with the run (its contestant snapshot), so a later edit never relabels past results.
  Variants differ in sampling on purpose, so Compare keeps showing its
  [comparability](SCORING.md#comparability) warning for them.

## State in the URL

A URL reproduces what is on screen, so it can be shared and the browser's back button restores it:

| Query key | Meaning | Pages |
| --- | --- | --- |
| `suite` | Suite id (falls back to the last one used in this browser, then `all`) | All |
| `base` | Baseline contestant id | All (used by Compare, Checkpoints and the scorecards) |
| `tab` | Selected tab (an unknown value shows the first tab) | Leaderboard, Compare |
| `stale`, `archived`, `clean`, `judge` | Leaderboard options (`1` = on; `judge`: Claude judge grade under Quality) | Leaderboard (`clean` also Compare, `archived` also Contestants) |
| `x` | X axis of Score vs cost / time: `cost` (default) or `time` | Leaderboard |
| `c` | Contestants picked in Compare, comma separated (see below) | Compare |
| `by` | Breakdown grouping: `byCategory` (default), `byRepo`, `byDifficulty` or `byCollection` | Compare |
| `all` | Tasks tab: `1` lists all tasks, not only those where results differ | Compare |
| `q`, `collection`, `repo`, `category`, `difficulty`, `signal` | Filters (`signal`: a flag id such as `saturated`) | Tasks |

Compare's `c`: absent, the top 3 by suite score; `-`, none; a single id (`c=<id>`, as the
checkpoint and training-run links send it), that contestant plus the top 3; a list, exactly those
(`c=<id>,` is exactly one). The baseline is always shown first. Older Compare links put the
baseline in `b`; it is moved to `base` on load.

Links between pages keep `suite` and `base`. Changing the context updates the current page in place:
the previous numbers stay on screen while the new ones load (a thin bar under the context bar shows
that data is being fetched); if the new suite or baseline fails to load, the page shows the error
with Retry, never the previous numbers. Live server events update the open view without reloading
it.

## Metrics

Every metric has one name, unit, color and explanation, used on all pages (`web/src/metrics.ts`):
hover or focus a column header, a KPI label or a "?" for what it measures and what it does not. The
hover card on a suite score (Ranking) or on a chart dot lists the score and its 95% interval, pass
rate, tests passed, median solve time, average agent time, output tokens/s, tokens in / out per
attempt, tasks, attempts and issues. Only one hover card shows at a time.

## Tables

Runs, a run's attempts, Tasks, Contestants and the task matrix share one table: sticky header,
sortable columns (click again to reverse; empty values sort last), column filters where they help
(status, suite, contestant, harness, source), pages of 50 rows, new rows fading in during live updates
and the attempt open in the panel marked in its row. Sort, page and filters are kept when you leave the
page and come back. On a narrower table, low-value columns step aside first (Tasks: checks and source
date under about 1240 px of table width, contestants under 1100 px; a run's attempts: turns and
tokens under 1100 px). Under about 760 px each row becomes a labelled block, with every column. A
table that still does not fit (unusually long values) scrolls sideways inside its card rather than
being cut off.

Tables with one column per contestant (Areas, Collections, Task matrix, and Compare's Summary, Tasks,
Regressions and Areas) use the same table with the first column sticky. A contestant column header is
the contestant's color dot followed by its short name: the name parts every column shares (usually
the harness, *Claude Code - …*) are left out and shown once above the table, and the rest takes two
lines (model, then variant or effort), wrapping after a hyphen only when the column is too narrow.
The full name is in the header's tooltip and its accessible name. These tables fill their card: the
row label column takes about a quarter of it (within bounds; task ids a little more), other fixed
columns (Leader, Signal, Change) their own width, and the contestant columns share the rest equally,
left-aligned so values sit right under their header. Below about 140 px per contestant column the
table scrolls sideways inside its card, its first column sticky; the Ranking does the same, with the
rank and contestant column sticky. A cell without a result is a muted dash (*not run* on hover and
for screen readers).

## Controls

Each page lives in its area folder (`web/src/pages/<area>/`, e.g. `pages/leaderboard/Leaderboard.tsx`)
next to its parts. Controls and colors come from the design system — the shared components and the
tokens — described in [DESIGN.md](DESIGN.md).

## Motion and keyboard

- Pages slide in from the right going forward and from the left going back; tabs and new rows fade
  in; numbers cross-fade. Coming back to a page restores its scroll position. With
  `prefers-reduced-motion: reduce` nothing moves.
- Every dropdown, menu, dialog and panel closes on Escape and on a click outside. Tabs and dropdowns
  take the arrow keys, Home and End; Tab in an open dropdown or menu closes it and returns to its
  button.
- A dialog or panel keeps the keyboard inside it: the page behind is inert until it closes, and
  focus then returns to what opened it.
