# kewbench documentation

User guides live in the documentation site, written in [`site/content/`](../site/content/): what kewbench
is, a quick start, task-oriented guides, concepts, troubleshooting and a glossary. Build it with
`npm run docs:build` (or preview it with `npm run docs:dev`); a running kewbench server serves it at
`/docs/`. This folder is the reference the site links to and renders under *Reference docs*, and the
team's development docs; each topic has one home here.

## Reference

| Doc | Read it for |
| --- | --- |
| [CONFIGURATION.md](CONFIGURATION.md) | Boot settings (`.env`), runner settings, providers, contestant options, export/import, every `KEWBENCH_*` variable, data dir layout |
| [OPERATIONS.md](OPERATIONS.md) | Running on a server with Docker, every deployment variable, logins, auth, reverse proxy, agent users, sandbox, disk and `gc`, upgrades, troubleshooting |
| [SCORING.md](SCORING.md) | Check kinds, score vs pass, leaderboard aggregation, intervals, quality, judge, gates, contamination, stale results, infra vs agent errors, retry semantics |
| [TASKS.md](TASKS.md) | Writing benchmark tasks: `task.yaml`, check kinds, task styles, scaffolding, validation, collections, knowledge areas, importing public benchmarks, services, suites |
| [HARNESSES.md](HARNESSES.md) | Each harness and its options, custom commands, thinking budget, secrets, fairness notes |
| [DESIGN.md](DESIGN.md) | The design system: tokens, the shared components, and the rule that a page never uses a native control or a color of its own |
| [WEB-UI.md](WEB-UI.md) | The web UI: sidebar pages, the suite and baseline context bar, tabs, what the URL keeps, keyboard and motion |

The CLI documents itself: `node src/cli.ts help`.

## Team

| Doc | Read it for |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Components (CLI, API + SSE, runner, harnesses, LLM client, tasks, Store, web UI), the layering rule, the life of an attempt step by step, repository map |
| [DEVELOPMENT.md](DEVELOPMENT.md) | npm scripts, tests and the mock LLM, running checks from Windows, extending kewbench, code rules and workflow |
| [DEFINITION-OF-DONE.md](DEFINITION-OF-DONE.md) | What must be true before review, before merge and before an issue is closed |

## By question

| I want to… | Go to |
| --- | --- |
| Run kewbench on our server | [Deploy on a Server](../site/content/deploy-on-a-server.md), details in [OPERATIONS.md](OPERATIONS.md#running-on-a-server-with-docker) |
| Add our new fine-tune as a contestant | [Contestants and Variants](../site/content/contestants-and-variants.md), options in [CONFIGURATION.md](CONFIGURATION.md#contestant-options) |
| Understand why an attempt is "infra" | [SCORING.md](SCORING.md#infra-vs-agent-errors) |
| Know whether two leaderboard numbers are comparable | [SCORING.md](SCORING.md#aggregation) |
| Evaluate a checkpoint from the training pipeline | [OPERATIONS.md](OPERATIONS.md#evaluating-a-checkpoint-after-training) |
| Add a task from a commit | [TASKS.md](TASKS.md#scaffold-from-a-commit) |
| Import SWE-bench Verified and Multi-SWE-bench tasks | [TASKS.md](TASKS.md#importing-public-benchmarks) |
| Change the code | [DEVELOPMENT.md](DEVELOPMENT.md) |
| Know when my PR is ready | [DEFINITION-OF-DONE.md](DEFINITION-OF-DONE.md) |
| Know which site page to update with my change | [AGENTS.md](../AGENTS.md#5-keep-references-up-to-date) |
