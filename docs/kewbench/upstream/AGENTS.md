# AGENTS.md — rules for AI assistants (Claude, Codex, ChatGPT and others) and contributors

kewbench benchmarks AI coding agents and models on real repositories: our own private code,
open-source repositories and public benchmark collections. A **contestant** (a harness plus a model)
works on a task in an isolated workspace, and tests it never saw grade the result. We use it mainly to
measure the models we fine-tune and serve on our own vLLM server. This file says how an assistant works
in this repository. Write code, docs, commits, issues and PRs in American English; answer the person you
are working with in their language.

## 1. Rule precedence

1. **Team decisions recorded on GitHub**: a decision comment on an issue (who decided, when, what) and
   Miguel's validation comments. A request that contradicts one is pointed out before acting, with the
   link.
2. **[`docs/DEFINITION-OF-DONE.md`](docs/DEFINITION-OF-DONE.md) and the skills**: `kewbench-workflow`
   (issues, board, PRs, releases) and `kewbench-code` (code rules, naming). They apply to every change and
   every review.
3. **Benchmark integrity** ([`docs/SCORING.md`](docs/SCORING.md)): anything the agent controls never
   counts as infra; retries never turn a score into best-of-N; hidden tests stay hidden until the agent
   stops; nothing the agent does may change how the checks run or what later attempts start from.
4. **Reference docs** in [`docs/`](docs/README.md), then `README.md`, issue templates and comments. When
   they disagree with 1–3, fix them; never the other way round.

When unsure about a rule, search `docs/` and `.claude/skills/` before answering. Do not invent rules or
"best practices" these sources do not ask for.

## 2. Where things live

| Path | What | Rules |
| --- | --- | --- |
| `src/` | Backend: CLI, API, runner, harnesses, LLM client, store, domain folders (`tasks/`, `scoring/`, `quality/`, `contestants/`, `settings/`, `export/`, `judge/`) | Layering, domain `index.ts` rule and size signals in `kewbench-code`; map in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#repository-map) |
| `web/` | Web UI (React + Vite) | Shared components and tokens only: never a native control or a color of its own; design rules in [`DESIGN.md`](docs/DESIGN.md), pages in [`WEB-UI.md`](docs/WEB-UI.md) |
| `tasks/` | Benchmark tasks (`<repo>/<task>/`) and `suites.yaml` | A task changes only with `validate` passing; content from private repos is never published |
| `test/` | `node:test` suites against a mock LLM server: `unit/` (mirrors `src/`, starts no process) and `integration/` | Every behavior change has a test that fails without it |
| `docs/` | Reference documentation, one topic per file | Part of every change (section 5) |
| `.claude/skills/` | `kewbench-workflow`, `kewbench-code` | Read by every assistant (below) |
| `.github/` | CI workflow, issue and PR templates | PRs follow the template |
| `Dockerfile`, `docker-compose.yml`, `docker/`, `.env.example` | Deployment | Every value comes from `.env` with a safe default |
| `CHANGELOG.md` | One line per change under **Unreleased** | Section 3 |
| `data/`, `.env` (and an old `kewmark.config.yaml`, no longer read since #97) | Local state and secrets | Never committed |

### Skills (for every assistant)

Claude Code loads the skills in `.claude/skills/` automatically. **Other assistants (Codex, ChatGPT and
others) read `.claude/skills/kewbench-workflow/SKILL.md` before handling any request about issues, the
board, pull requests, reviews or releases, and `.claude/skills/kewbench-code/SKILL.md` before writing,
changing or reviewing code.** Open the reference a skill points to for the step at hand.

### Code rules (override any other implementation habit)

Summary of `kewbench-code`: KISS > SOLID > YAGNI; one file, one responsibility; no abstraction before
the second real duplication; fail loud (no `catch` that swallows an error); no hard-coded identities
(configuration in one place, `.env` for deployments); dependencies point inward (CLI and routes →
domain modules → store; a route calls one domain function); SQL only in `src/db*` (`Store` in
`src/db.ts`, repositories in `src/db/`), processes only through `src/util/exec.ts`; size signals (~300 lines per module, ~200 per component).

## 3. Names, versions and the changelog

- Files: `kebab-case.ts` modules, `PascalCase.tsx` components, `UPPERCASE.md` docs; tasks are
  `tasks/<repo>/<kebab-task>/`. Branches `<type>/<issue>-<short-desc>` (`feature`, `fix`, `chore`, `docs`).
- Commits: Conventional Commits (`feat(runner): …`, `fix: …`, `docs: …`), one commit per issue, ending
  with `Related to #N`. Every commit an AI assistant writes ends with a `Model:` trailer naming the model
  that produced it and an `Effort:` trailer with the reasoning effort it ran at (`Model: claude-fable-5-2`,
  `Effort: low`); the assistant copies both from its own session context (the model id from the harness,
  the effort from `CLAUDE_EFFORT`), it never guesses either. The same two facts go on the PR itself: a
  `model::<id>` and an `effort::<level>` label and the same lines in its body (workflow skill, *Labels*).
  Pull requests say `Closes #N` for every issue they resolve: merging the PR closes them. Miguel
  validates merged work on the closed issue and reopens it with what is missing when it is not OK.
- Versions follow SemVer (`MAJOR.MINOR.PATCH`, never a `-hotfix`-style suffix: that marks a pre-release).
  Versioning happens on `dev`; a **release** merges a stable `dev` into `main` and is tagged `vX.Y.Z` there;
  an urgent production fix goes through a `hotfix/X.Y.Z` branch from `main` (workflow skill, *Releases*).
  Changes collect under `## [Unreleased]` and a release is cut only when they are worth deploying or
  production needs a fix: small follow-ups wait. **No release unless the team asks for one.**
- Every PR adds its line to `CHANGELOG.md` under Unreleased. A change to scoring, pass/fail, error
  classification or task definitions starts with **Results:** and says which past results are stale.

## 4. Facts

- Repository: `github.com/KewSolutions/kewbench` (private). Branches: `dev` receives every PR;
  `main` is protected, holds only released versions and is what gets deployed. Until #57 it lived on
  `gitlab.kewaii.com/kewaii/kewmark` (kept as it was); issues #1–#56 kept their numbers and `!N` in
  older history refers to GitLab merge requests. The project was called kewmark until #101; the names
  kept from then are listed in [`docs/OPERATIONS.md`](docs/OPERATIONS.md#upgrading-from-kewmark).
- Team (GitHub logins): Miguel `KewaiiGamer` (lead: ranks projects, validates merged work), Joel
  `Jozkah` and Samuel `samusafe` (develop and review each other).
- Boards: the *kewbench* Project (#1, https://github.com/orgs/KewSolutions/projects/1) (Status Backlog → Todo → Doing → Review → Validation → Done, mirroring the
  `status::*` labels, which stay the source of truth) and the org *Portfolio* (one card per project,
  Now / Next / Later, plus work waiting for validation).
- Stack: Node ≥ 24 running TypeScript directly (type stripping), Hono, `node:sqlite`, `node:test`;
  React + Vite UI; Docker image with Node 26, pnpm, Go and Python.
- Tasks: private repos of the team (need a GitHub token) and the public set (`-s public`,
  `-s public-hard`) on open-source repos, and public benchmarks imported with `kewbench import`
  (collection `external-public`, see `docs/TASKS.md#collections`).
- Model server: our vLLM endpoint. Benchmark runs cost GPU time and change the shared results: start one
  only when the team asks for it.

## 5. Keep references up to date

When a change adds, renames, moves or removes a command, flag, config key, env var, route, path, check
kind, scoring rule, task, design-system component or token, or deployment step, update in the same PR:

1. the doc that describes it in `docs/` and, for a new doc, the index in `docs/README.md`;
2. `README.md` when it lists it (features, commands, requirements, variables, troubleshooting);
3. `.env.example` and `docs/CONFIGURATION.md` for variables and config keys;
4. `CHANGELOG.md` (section 3);
5. this file and the skills when a fact or rule here changes;
6. the matching page of the documentation site in `site/content/` (sidebar: `site/content/nav.yaml`),
   when the change alters what a user sees or does (a UI name, a step, a command, a variable); name the
   pages in the PR. The guide pages follow the UI (Settings, Contestants, New run, Runs, Leaderboard,
   Compare, Tasks); reference stays in `docs/`, which the site renders as is and links to instead of
   copying. `npm run docs:check` fails on a broken link or heading anchor.

Before handing work over, check that every link you touched opens and every name you changed has no
old spelling left (`grep`).

## 6. Git, checks and tools

- Work on a branch from `dev` and open the PR against `dev`; never push to `dev` or `main` directly, and never
  delete either of them (not even `dev` after a release PR `dev` → `main`: GitHub offers *Delete branch* there)
  (`main` changes only through a release PR from `dev`), never force-push a branch someone else reviews,
  never rewrite shared history. Merge with a merge commit, so one commit per issue survives.
- Run the checks before asking for review: `npm run typecheck`, `npm run lint:deps`, `npm run lint:unused`,
  `npm test` (= `test:unit` + `test:integration`), `npm run build`, and
  `node src/cli.ts validate <repo>/<task>` for any task change. CI (GitHub Actions) repeats them on every
  PR, and its `docker` job builds the image and checks its agent users; a PR merges only when CI is
  green **on its head commit**.
- On Windows run only `npm run test:unit` locally: integration tests spawn processes that open dozens
  of console windows. Leave `test:integration` to CI or Docker and say so in the PR.
- Local Node must be ≥ 24 (Node 22 does not work); on machines without it, run the checks in Docker
  (`node:26-bookworm`) or rely on CI and say so.
- Use `gh` (or the REST/GraphQL fallbacks in the workflow skill) for GitHub. Tokens come from the
  environment or a file in the user's home; never print, log or commit them.

## 7. Never without an explicit request

- Start a benchmark run or send traffic to the model server.
- Cut a release, create a tag, or change org, repository or branch-protection settings.
- Merge a PR, close an issue, delete a branch other than the one just merged, or post on behalf of
  someone else.
- Change scoring or pass/fail semantics, or a task that already has results, without a decision on the
  issue.
- Publish anything outside the repository (artifacts, gists, external services) that contains task
  content, results or code from private repositories.

## 8. No noise

The git history keeps every change, so:

- **One file per artifact.** Edit the existing file; do not create copies, `-v2`, `-final`, `-old`,
  `backup/` or `history/`. Recover old content with `git log` / `git show`.
- **No status documents.** Plans, progress reports, hand-overs, validation notes, manifests and
  verification screenshots are not committed unless someone asks for them. The state of the work lives
  in the issue, its PR and the board.
- **No "update of DD/MM" layers.** When something changes, replace the old text.
- **Text for the final reader.** A doc says what is true; it does not talk about the conversation with
  an assistant, describe what the assistant did, or warn about what it is not.
- **Comments that move the work.** An issue or PR comment records an act (delivery, review, decision,
  validation) with its evidence. No progress comments that only repeat the state; no rewriting an
  issue description in layers.
- **Commit messages** say what changed: a title and a short list. They do not narrate the session.
- Before finishing, reread what you wrote and cut what does not help a teammate a month from now.

## 9. Implementing a code task

- **One issue at a time.** Read its goal, acceptance criteria and decision comments; group with related
  issues only as the workflow skill says. No features or refactors outside the task.
- **Start from what exists.** Find the closest existing feature and follow its shape; read the docs
  for the part you touch (`ARCHITECTURE.md`, `SCORING.md`, `TASKS.md`, `HARNESSES.md`).
- **Explain the path before a large change**: a short plan in plain words (the request, the rules, the
  data and the files), using the names that appear in the code. Put it in the conversation or the PR
  description, not in a new file.
- **Respect the layers.** Routes adapt requests and call one domain function; domain modules hold the
  rules; the store reads and writes; the runner orchestrates attempts; harnesses only drive their CLI.
- **Names you can search for.** Use the vocabulary of the docs and the code (contestant, attempt, run,
  suite, check, harness) and one name per concept; no invented abbreviations.
- **Comment the why**, not each line.
- **Justify complexity.** New dependencies, interfaces or layers only for a concrete need of the task.
- **Test the behavior**, including the integrity cases: what the agent could do to pass without solving
  the task, failures that must count against the agent, and infra failures that must not.
- **Confirm with executable checks** (section 6) and keep apart what you ran from what is still to
  verify (for example a task you could not validate without Docker).
- **Deliver** with a PR from the template: what changed, how it was verified, effect on benchmark
  results, and the changelog line.
