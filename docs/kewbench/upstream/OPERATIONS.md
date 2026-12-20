# Operations

Running kewbench on a shared server, keeping its disk in check, upgrading it, and fixing common
problems.

## Running on a server with Docker

```bash
git -c core.autocrlf=false clone https://github.com/KewSolutions/kewbench.git && cd kewbench
cp .env.example .env                                 # the whole deployment is configured here
sed -i "s/^KEWBENCH_AUTH_TOKEN=.*/KEWBENCH_AUTH_TOKEN=$(openssl rand -hex 32)/" .env   # required in Docker
docker compose up -d --build
docker compose logs -f kewbench
```

Then open the UI and do the [first setup](#first-setup): the model server and the contestants are set
in the dashboard, not in a file.

The image (`Dockerfile`) contains Node 26, pnpm, Go 1.26, Python 3, build tools, git, ripgrep and, by
default, opencode and Claude Code. It runs as the unprivileged user `kewbench` and runs agents as
unprivileged agent users, one per running attempt (`kewmark-agent-0`, `kewmark-agent-1`, …,
[Agent user](#agent-user)), has a health check on
`/api/meta`, and builds with BuildKit cache mounts for apt and npm and one layer per agent CLI, so
changing one build variable rebuilds only that layer. The build context is an allow-list
(`.dockerignore`): `package*.json`, `bin/`, `src/`, `web/` and `tasks/`.

The container runs with `init: true` (reaps the processes agents leave behind), a 30 s stop grace
period (the runner re-queues running attempts within 15 s), and log rotation (3 × 10 MB).
kewbench runs on its own server: the model server is another machine, reached by URL and API key.

### First setup

A new server has no provider and no contestant. Either:

1. **In the UI.** Settings → **Add provider**: an id (e.g. `vllm`), the model server's
   OpenAI-compatible URL ending in `/v1` (as seen from this server), and **API key env var** set to
   the name of a variable that holds the key, e.g. `VLLM_API_KEY`. Put `VLLM_API_KEY=<key>` in `.env`
   and recreate the container (`docker compose up -d`): the key stays in `.env`, never in the database,
   and agents never get it. Then on the Contestants page **New contestant**: a harness (`builtin`,
   `opencode`, `claude`, …), the provider and the model id it serves (`curl <url>/models`).
2. **From YAML.** Import a setup file exported from another server, or written by hand in the same
   format: Settings → **Import**, or
   `docker compose exec -u kewmark kewbench node src/cli.ts config import /data/setup.yaml --dry-run`, then without
   `--dry-run` ([CONFIGURATION.md](CONFIGURATION.md#export-and-import)). Keys are never in the file:
   use `apiKeyEnv`.

```yaml
version: 1
providers:
  - id: vllm
    name: Self-hosted vLLM
    baseUrl: https://models.example.com/v1
    apiKeyEnv: VLLM_API_KEY
    models: [qwen3-8b-ft-1200]
contestants:
  - id: builtin-ft1200
    harness: builtin
    provider: vllm
    model: qwen3-8b-ft-1200
    options: { maxTurns: 80, temperature: 0.2, maxConcurrency: 1 }
```

### Environment file

`.env` is read by Compose for its own settings and passed into the container. It holds only boot
settings and secrets ([CONFIGURATION.md](CONFIGURATION.md#boot-settings)); providers, contestants, the
judge and runner settings are set in the dashboard. `.env.example` lists only what a deployment sets: the [required variables](../README.md#manual-setup-required-variables) and a few
optional ones. Every variable below has a safe default where it is used (`docker-compose.yml`, the
`Dockerfile` or kewbench itself); set one in `.env` only to change it. Rebuild after changing a build variable (`docker compose up -d --build`); recreate the
container after any other change (`docker compose up -d`).

| Variable | Default | Meaning |
| --- | --- | --- |
| `KEWBENCH_AUTH_TOKEN` | empty (no login) | Login token for the UI and API (`openssl rand -hex 32`). **Required in Docker**: kewbench does not start without it while agents run as agent users ([Auth token](#auth-token)) |
| `KEWBENCH_BIND` | `127.0.0.1` | Host interface the port is published on; `0.0.0.0` exposes it to the network |
| `KEWBENCH_PORT` | `7420` | Host port (inside the container kewbench always listens on 7420) |
| `KEWBENCH_ALLOWED_HOSTS` | none | Extra Host names a token-less loopback server accepts |
| `KEWBENCH_CONCURRENCY` | `2` | **Deprecated**: set Parallel attempts in Settings → Runner. Still read as the starting value |
| `KEWBENCH_KEEP_WORKSPACES` | `never` | **Deprecated**: set it in Settings → Runner. Still read as the starting value |
| `KEWBENCH_SANDBOX` | `none` | `bwrap` runs agents under bubblewrap; keep `none` in Docker |
| `KEWBENCH_AGENT_USER` | `kewmark-agent` (set by the image) | Agents run as `<user>-<n>`, one agent user per running attempt ([Agent user](#agent-user)); set it empty only to run agents as `kewbench` |
| `KEWBENCH_AGENT_SLOTS` | `4` | How many agent users the image has (build; the image also sets it for the runner). Parallel attempts may not be higher: the runner refuses to start |
| `KEWBENCH_TASKS` | `./tasks` | Host task catalog, mounted read-only |
| `KEWBENCH_DATA` | `kewmark-data` | Data: a volume name or a host path |
| `KEWBENCH_AGENT_HOME` | `agent-home` | Harness logins (copied into each attempt's HOME): a volume name or a host path. A host path must be a directory with mode `0700` owned by `KEWBENCH_UID`, so agent users cannot read the logins in it |
| `KEWBENCH_IMAGE` | `kewbench:latest` | Image name and tag that is built and run |
| `NODE_VERSION`, `GO_VERSION` | `26`, `1.26` | Base image versions (build) |
| `PNPM_VERSION` | `12.20.0` | pnpm version (build) |
| `INSTALL_OPENCODE`, `INSTALL_CLAUDE`, `INSTALL_PI` | `1`, `1`, `0` | Install opencode, Claude Code, pi (build) |
| `INSTALL_SERVICES` | `1` | Install the local Postgres 16/17 and Redis servers tasks with `services.yaml` fall back to when no Docker daemon is reachable (build) |
| `OPENCODE_PACKAGE` | `opencode-ai` | `opencode-ai` for opencode 1.x, `@opencode/cli` for 2.x (build) |
| `OPENCODE_VERSION` | `1.19.6` | opencode version installed in the image; pinned so builds are reproducible (build) |
| `KEWBENCH_UID`, `KEWBENCH_GID` | `10001` | UID and GID of the container user (build) |
| `KEWBENCH_AGENT_UID`, `KEWBENCH_AGENT_GID` | `10002` | UID and GID of `kewmark-agent-0`; `kewmark-agent-<n>` gets them + n. None may equal the two above (build) |
| `KEWBENCH_SERVICES_UID`, `KEWBENCH_SERVICES_GID` | `11002` | UID and GID of `kewbench-svc-0`, the services user of slot 0 ([Tasks with services](#tasks-with-services-postgres--redis)); `kewbench-svc-<n>` gets them + n. None may equal the ids above (build) |
| `KEWBENCH_GIT_SHA` | empty | Commit baked into the image for run manifests, `<sha>` or `<sha>-dirty` (build); see [below](#build-commit-in-run-manifests) |
| `COMPOSE_FILE`, `DOCKER_GID` | unset | Enable the services overlay, see [below](#tasks-with-services-postgres--redis) |
| `DOCKER_VERSION` | `29.10.1` | Docker CLI version the services overlay installs (build) |
| `KEWBENCH_CPUS`, `KEWBENCH_MEMORY` | `0` (no limit) | Container CPU and memory limit, e.g. `16` and `64g` |
| Provider keys, e.g. `VLLM_API_KEY` | none | Key of the model server, named by the provider's **API key env var** (`apiKeyEnv`) in Settings; any name works ([First setup](#first-setup)) |
| `KEWBENCH_SECRET_KEY` | unset | Encrypts provider keys typed in the dashboard at rest ([CONFIGURATION.md](CONFIGURATION.md#provider-keys)): a random value (`openssl rand -base64 32`), kept once set |
| `GITHUB_TOKEN` | none | Optional: clones private task repos; without it those tasks are left out of runs ([CONFIGURATION.md](CONFIGURATION.md#github)) |
| `ANTHROPIC_API_KEY` | none | The [Claude judge](#claude-judge)'s API-key credential (optional: the judge can use the subscription instead); also Claude Code without an interactive login while Claude does not judge |

Do not set `KEWBENCH_HOST`, `KEWBENCH_DATA_DIR` or `KEWBENCH_TASKS_DIR` in a Docker `.env`: the image and `docker-compose.yml` set the container side of these.

### Comparing checkpoints

Serve the checkpoint on vLLM, then on the Contestants page pick **New checkpoint…** in the row menu
of the contestant to compare ([WEB-UI.md](WEB-UI.md#new-checkpoint)): the same harness, provider and
options with the new model id, under a new id. A contestant id keeps its results, so each checkpoint
stays apart on the leaderboard; the earlier contestants stay listed with their results (or archived).
No `.env` change or restart.

### Evaluating a checkpoint after training

The training pipeline (qlora-8gb-pipeline) can evaluate each exported checkpoint and block its promotion
on the exit code ([gates](SCORING.md#gates)). After the export:

1. Serve the checkpoint on vLLM under a model id of its own (e.g. `qwen3-8b-ft-1200`).
2. Run it as a [derived contestant](CONFIGURATION.md#evaluating-a-checkpoint-derived-contestants) of
   the contestant that runs the base model, with gates and a scorecard:

```bash
node src/cli.ts run -c qwen-opencode --model qwen3-8b-ft-1200 --step 1200 \
  --manifest ../qlora-8gb-pipeline/runs/oct/run_manifest.json \
  -s quick -r 3 \
  --gate-score 0.5 --gate-no-regressions-vs qwen-opencode --gate-not-worse-than qwen-opencode \
  --scorecard out/ckpt-1200.json --scorecard-md out/ckpt-1200.md --write-manifest
status=$?   # 0 promote · 1 a gate failed: do not promote · 2 not evaluated: look at the run
```

3. Post the Markdown to the checkpoint's `Benchmark run` issue:

```bash
gh issue comment "$ISSUE" --repo KewSolutions/kewbench --body-file out/ckpt-1200.md   # $ISSUE: the issue number
```

- Compare against a baseline that already has results on the same suite at `-r 3` (the base contestant
  here); a baseline without results makes its gate N/A and the command exit 2.
- `--manifest` stores the manifest path on the derived contestant (lineage, contamination) and is what
  `--write-manifest` writes to: it fills the manifest's `evaluation` section with `status`
  (`passed`, `failed`, `not_evaluated`), `harness: "kewbench"`, `revision` (the kewbench commit of the run,
  `-dirty` when it had uncommitted changes) and `scorecard` (absolute path of the JSON scorecard), and
  keeps every other key. The file is rewritten through a temp file and a rename (2-space JSON). It needs
  `--scorecard`, and is refused before the run, with nothing written, when the contestant has no
  `checkpoint.manifest` or the file has no `schema_version`. A manifest with `NaN` or `Infinity`
  (Python's `json.dump` default) is not JSON and is refused too, with that reason: write it with
  `allow_nan=False` after replacing them with `null`.
- Only one runner may own a data dir: `run` refuses to start while `serve` uses it, so run the
  evaluation where no server uses the same data dir. Paths are read by the kewbench process: in a
  container they must be inside its mounts.

### Exporting training data

Passed attempts on [train-split tasks](TASKS.md#train-and-eval-split) are verified, test-passing
solutions on our code. Export them as supervised fine-tuning data for qlora-8gb-pipeline:

```bash
node src/cli.ts export-sft -c builtin-vllm,builtin-claude -s split:train --out out/kewbench-sft.jsonl
```

- **What is exported**: attempts that `passed`, of the given contestants, on the tasks of `-s` (default
  `split:train`) that are tagged `train`; `-t <task>` (repeatable) keeps only those tasks of the suite
  (a task outside the suite is an error). Eval-split tasks of the suite are refused (the command says how
  many). Attempts on an older version of the task are exported too: adding the `train` tag changes
  the task hash, so skipping stale results would drop every attempt made before the task was tagged.
  Each record is the prompt and solution of its own attempt, which passed the checks of its version;
  the sidecar keeps each attempt's `taskHash`.
- **Format**: one JSON object per line, `{"conversations": [{"role": "system" | "user" | "assistant",
  "content": "…"}, …]}`: the qlora-8gb-pipeline schema (its `data/README.md`). The system message is
  the builtin harness's prompt with the contestant's `instructions` (from the run's contestant
  snapshot), the first user message is the attempt's `prompt.md`, then each model reply in order. Tool
  use follows the Hermes / Qwen convention inside those roles: a reply's tool calls follow its text in the
  assistant turn as `<tool_call>\n{"name": …, "arguments": {…}}\n</tool_call>` blocks, and the next user
  turn holds all of that reply's results as `<tool_response>\n…\n</tool_response>` blocks, in call order.
  Turns the transcript does not store are re-created as the harness sent them: the "Continue working"
  nudge after a reply without tool calls (a user turn), `ok` for `finish`, and the error for arguments
  that were not valid JSON (tool responses). Empty turns are dropped, consecutive turns of one role are
  merged, and the trailing user turn (the result of the final `finish`) is dropped, so the conversation
  ends with the assistant. Tool outputs are the transcript's, cut at 4000 characters (the model saw up
  to 12000). Tool definitions are not part of the format.
- **Validated**: the pipeline aborts the whole training run on one invalid line, so every conversation
  is checked against its rules before it is written: each message exactly `{role, content}` with role
  `system`, `user` or `assistant` and non-empty content, exactly one system message and it comes first,
  then user and assistant strictly alternating, ending with the assistant. A conversation that fails is
  skipped and counted, never written.
- **Harnesses**: only the builtin harness is exported. opencode, Claude Code and pi transcripts are
  the CLIs' own event streams: they lack the system prompt and tool set the CLI sent, and their format
  changes with the CLI version, so a conversion would not be the conversation the model saw. Those
  attempts, builtin attempts whose transcript does not line up (a call without its recorded result) and
  conversations that fail the schema are skipped and counted in the summary. Nothing exportable is an
  error, and no file is written.
- **Secrets redacted**: agents run with the server's environment minus kewbench's own secrets, so a
  tool output can hold e.g. a `GITHUB_TOKEN`, `GITLAB_TOKEN`, `HF_TOKEN` or `AWS_SECRET_ACCESS_KEY` the agent printed.
  Every occurrence, in every message, of the value of an environment variable of the exporting process
  whose name contains `TOKEN`, `KEY`, `SECRET`, `PASS` or `CREDENTIAL` (any case), or that is a
  provider's `apiKeyEnv`, is replaced by `[redacted]`. Values shorter than 8 characters are left alone
  (too likely to be ordinary text). The count is printed and stored as `redactions` in the sidecar. Run
  the export with the same environment as the server (same `.env`), or the server's secrets are not
  known to it; values that are not in an environment variable are not detected.
- **Sidecar** `<out>.manifest.json`: `file`, `sha256` (of the JSONL), `createdAt`, sorted `taskIds`,
  `contestantIds` and `kewmarkCommits` (from the [run manifests](SCORING.md#run-provenance), with
  `-dirty`, or `unavailable`), per attempt `attemptId`, `runId`, `taskId`, `taskHash`,
  `contestantId`, `kewmarkCommit`, and `redactions`. It is written before the JSONL, so an interrupted
  export never leaves a dataset without its sidecar.
- **Contamination**: keep the sidecar next to the JSONL. When a checkpoint's training data
  (`checkpoint.trainingData` or the manifest's dataset) is that file, every task in the sidecar counts as
  *seen* ([contamination](SCORING.md#contamination)). If you merge the export into a larger dataset,
  copy the sidecar next to the merged file as `<merged>.manifest.json`; the SHA-256 mismatch is then a
  warning and the tasks still count as seen.

### Exporting a run's logs

To investigate a run's errors, or hand them to a teammate or an assistant, export its logs as one
archive instead of opening attempts one by one: **Export logs** on the run page (choose all attempts,
only infra errors, or only failed attempts, then **Download .tar.gz**), or

```bash
node src/cli.ts export-logs <runId> --errors-only -o run-errors.tar.gz   # or --failed-only; all attempts without a flag
curl -H "Authorization: Bearer $KEWBENCH_AUTH_TOKEN" -o logs.tar.gz "http://127.0.0.1:7420/api/runs/<runId>/logs?attempts=errors"  # all | errors | failed
```

The archive (`kewbench-logs-<runId>[-errors|-failed].tar.gz`, streamed as it is built; Windows, macOS
and Linux open it with `tar -xzf`) holds one folder with:

| File | What |
| --- | --- |
| `README.md` | What the run was, which attempts are included, what each file is |
| `run.json` | The run as stored: contestant (its `env` values redacted), suite and tasks, repetitions, concurrency, `manifest` (kewbench version and commit it ran on, sampling, served model), `runtime` (runner settings and provider recorded with it); `runner`: the exporting server's runner settings (concurrency, agent user and slots, sandbox, timeouts); attempt counts per status |
| `index.csv`, `index.json` | One row per included attempt: folder, attempt id, task, contestant, repetition, status, error kind and message, agent user and slot, agent exit code and timeout, score, timings, turns, tokens, cost, diff size |
| `errors.md` | The included attempts' errors grouped by cause (a one-line message, or a multi-line one's first line up to `: ` plus its last line, with attempt and run ids, agent user names, data dir paths, process ids and long hex ids replaced by placeholders), infra errors first, most frequent first: count, slots hit, tasks, attempts and one full message |
| `attempts/<n>-<status>-<task>-r<rep>/` | Per attempt: `attempt.json` (the attempt row with its agent user and slot, checks without their output), `prepare.log` (the Setup tab), `agent.log` (the Agent log tab: the harness's stdout and stderr with kewbench's `[kewbench]` lines), `transcript.jsonl`, `final.md`, `verify.log`, `checks.md` (each check's outcome and output, the Checks tab), `judge.json` (the Judge tab, when graded) and `diff-stat.txt` (lines added and removed per file). A file the attempt never wrote is missing |

- **Agent user and slot**: read from the runner's `the agent runs as <user>` line in `prepare.log`, or
  from the first `<KEWBENCH_AGENT_USER>-<n>` in the error or the log when the attempt failed before
  that line (e.g. while taking its directories back from the agent user); empty without agent users.
- **Secrets redacted, best effort**: in every file, kewbench replaces with `[redacted]` the values of
  the exporting process's environment variables named like a secret (`TOKEN`, `KEY`, `SECRET`, `PASS`,
  `CREDENTIAL`) or used as a provider's `apiKeyEnv` or a provider's or the contestant's `${VAR}` reference, the provider keys, tokens
  and auth headers typed in the dashboard, the GitHub and auth tokens, and the values of the run
  contestant's `env` option both as written and with their `${VAR}` references expanded (what the agent
  got), each when at least 8 characters long; then anything shaped like a credential (`sk-…`, `ghp_…`,
  `github_pat_…`, `glpat-…`, `hf_…`, `xox…-`, AWS key ids, `AIza…`, JWTs, PEM private keys,
  `Bearer …` / `Basic …` (any case after `Authorization:`), and `NAME=value`, `NAME: value` or `"NAME": "value"`, JSON-escaped too, where
  NAME ends with `TOKEN`, `KEY`, `SECRET`, `PASS`, `PASSWD`, `PASSWORD` or `CREDENTIALS` after `_` or `-`
  or in camelCase (optionally followed by `_BASE` or `_<digits>`), such as `OPENROUTER_KEY=`,
  `x-api-key:`, `apiKey:`, `SECRET_KEY_BASE=`, `API_KEY_2=`, ends with `PASSWORD`, `PASSWD` or `APIKEY`
  (`PGPASSWORD=`, `"apikey":`), or is `secret` or `credentials` alone; bare `key`, `pass` and `token` and words like `tokenizer` or Go's `--- PASS:`
  are left alone). Values shorter than 8 characters and
  URL-encoded, base64 or line-wrapped forms of a known value are not caught: read the archive before
  sharing it outside the team. The CLI prints how many it replaced and warns about a variable a
  provider or the contestant references that is not set in its environment, or a provider key it cannot
  decrypt (`KEWBENCH_SECRET_KEY`): their values are then only caught by their shape. As for
  [training data](#exporting-training-data), run the CLI with the server's environment (in Docker,
  `docker compose exec`).
- **Size**: a file over 2 MB keeps about its first 200 kB and its last 1.8 MB, with a note where the
  middle was cut; each cut moves to the nearest whitespace so a secret is never split in two (and so
  stays recognizable). Prompts, diffs and workspaces are not included (task content); a `diff.patch`
  over 5 MB gets the attempt's totals in `diff-stat.txt` instead of per-file lines.
- **Server log**: kewbench keeps no log file per run; the runner's lines for an attempt are in its
  `prepare.log` and `agent.log`. The server's console output (`docker compose logs kewbench`) is
  separate.

### Build commit in run manifests

Every run records the kewbench version and commit it ran with ([SCORING.md](SCORING.md#run-provenance)).
The image has no `.git`, so the commit comes from the `KEWBENCH_GIT_SHA` build arg; without it the
manifest says `unavailable`. Pass it from the shell when building (a value in `.env` goes stale with
the next `git pull`):

```bash
scripts/up.sh      # = KEWBENCH_GIT_SHA=$(git rev-parse HEAD)$(git diff --quiet HEAD || echo -dirty) docker compose up -d --build
```

Without it the server logs `kewbench commit unavailable: no git checkout and KEWBENCH_GIT_SHA not set`
once per run and the manifest's commit is `unavailable`.

A host install (`npm start`) reads the commit and uncommitted changes from its own checkout; the
variable, when set, wins there too.

### Server access

`KEWBENCH_BIND=127.0.0.1` (default) publishes the port on the server's loopback only: reach it through
an SSH tunnel (`ssh -L 7420:127.0.0.1:7420 <server>`) or a reverse proxy on the same host. On a trusted
LAN set `KEWBENCH_BIND=0.0.0.0` and a strong `KEWBENCH_AUTH_TOKEN`.

### Volumes

| `.env` variable | Default | Container path | Holds |
| --- | --- | --- | --- |
| `KEWBENCH_DATA` | `kewmark-data` (volume `kewmark_kewmark-data`, or `KEWBENCH_DATA_VOLUME`) | `/data` | Database, results, git mirrors, dependency templates, npm/pnpm/Go/pip caches |
| `KEWBENCH_AGENT_HOME` | `agent-home` (volume `kewmark_agent-home`, or `KEWBENCH_AGENT_HOME_VOLUME`) | `/home/kewmark` | kewbench's HOME: Claude Code, opencode and pi logins, copied into each attempt's HOME |
| `KEWBENCH_TASKS` | `./tasks` | `/app/tasks` (read-only) | Task catalog; edit tasks on the host without rebuilding, then **↻ Reload from disk** in the Tasks page (`POST /api/tasks/reload`) |

To keep data on a host path (backups, a bigger disk), create it for the container user first:

```bash
sudo mkdir -p /srv/kewbench/data && sudo chown "$(id -u):$(id -g)" /srv/kewbench/data
# in .env: KEWBENCH_DATA=/srv/kewbench/data, KEWBENCH_UID=<id -u>, KEWBENCH_GID=<id -g>
docker compose up -d --build
```

### Backups

Results, runs and the setup live in the data volume (`KEWBENCH_DATA`): back it up as a whole (stop the
container, or copy `kewmark.db` with `sqlite3 kewmark.db ".backup …"`). Provider keys typed in the
dashboard are encrypted with `KEWBENCH_SECRET_KEY` when set: keep `.env` with the backup, or the keys
cannot be read back.

For a readable copy of the setup alone (providers, contestants, judge and runner settings, no secrets),
and to recreate it on another server, use the export: Settings → **Export**, or
`docker compose exec -u kewmark kewbench node src/cli.ts config export -o /data/setup.yaml`. Import it with
Settings → **Import** or `kewbench config import <file> [--dry-run]`
([CONFIGURATION.md](CONFIGURATION.md#export-and-import)).

### Logins inside the container

```bash
docker compose exec -u kewmark kewbench claude                 # Claude Code: run /login once with your Claude subscription
docker compose exec -u kewmark kewbench opencode auth login    # only for opencode contestants without a kewbench provider
```

Keep `-u kewmark`: `docker compose exec` runs as root by default, and a login made as root lands in
`/root/.claude`, which kewbench never reads (the attempt's prep log then warns that there is no Claude
Code login). The login is kewbench's `/home/kewmark/.claude`, kept in the `agent-home` volume across
rebuilds. Claude Code contestants without a provider use it: that is the usual way to run them, on the
subscription. The [Claude judge](#claude-judge) can grade on it too (credential *Claude subscription*).
The other way is an [Anthropic account provider](CONFIGURATION.md#providers) with a
`claude setup-token` token, which needs no shell in the container.

Agents never use that HOME directly: each attempt gets a HOME of its own with copies of the login files
(see [Agent user](#agent-user)). A Claude login is a short-lived access token and a single-use refresh
token, so kewbench keeps the login in `/home/kewmark` alive itself: before an attempt whose timeout
would outlast the access token, it renews the login there with Claude Code (`claude auth login` from
the stored refresh token, one renewal at a time, under `.claude/.kewbench-renew.lock` so that `serve`
and `kewbench judge` never renew at once), and the attempt's copy holds the access token only.
An agent therefore cannot rotate the login. Only Claude Code attempts without a provider get that copy:
other harnesses, and Claude Code on an endpoint or Anthropic account provider, never see it. If the
renewal fails (the login was signed out or renewed elsewhere), the attempt fails as infra with `could
not renew the Claude Code login`. When Anthropic refused the refresh token (`invalid_grant`), the
attempts queued behind it fail at once: log in again; any other failure (network, timeout) is tried
again by the next attempt. The
prep log warns a few days before the refresh token itself expires. Other harnesses' logins (opencode,
pi) are copied as they are, and a token they refresh during an attempt is not written back; if one stops
working, log in again.

The renewal relies on Claude Code's `claude auth login` with `CLAUDE_CODE_OAUTH_REFRESH_TOKEN` (checked
with Claude Code 2.1.332 and 2.1.337; the image installs the latest `@anthropic-ai/claude-code`
unpinned, so an older pinned build may not have it). That command asks for a long-lived access token
(`expires_in` of a year): after the first renewal, check the lifetime it got,
`docker compose exec -u kewmark kewbench node -e 'console.log(new Date(require(process.env.HOME + "/.claude/.credentials.json").claudeAiOauth.expiresAt))'`.
If it is months away, renewals rarely happen, but each attempt's copy is a subscription token valid that
long, which an agent could read: run untrusted models on an Anthropic account provider instead, whose
token you can revoke.

Changing `KEWBENCH_UID` or `KEWBENCH_GID` later does not change the owner of an existing `agent-home` or
`kewmark-data` volume: `chown` it to the new ids (e.g.
`docker compose run --rm -u root kewbench chown -R <uid>:<gid> /home/kewmark /data`) or, for
`agent-home`, remove the volume and log in again. Changing `KEWBENCH_AGENT_UID` / `KEWBENCH_AGENT_GID`
or `KEWBENCH_AGENT_SLOTS` needs nothing but a rebuild: the agent users own files only while an attempt runs.

### Agent user

In the Docker image agents run as unprivileged agent users (#56), one per running attempt:
`kewmark-agent-0` … `kewmark-agent-<n-1>`, where n is `KEWBENCH_AGENT_SLOTS` (build variable, default 4).
The runner gives each attempt a free one and takes it back when the attempt ends, so no two running
attempts share a user: one agent cannot read or write another's workspace, and ending an attempt can
kill every process of its user. The attempt's hidden checks run as the same user once its agent has
stopped, because they run the agent's code (its solution and whatever the tests import). The image also
creates `kewmark-agent-<n>`, which no slot uses: `kewbench validate` runs its checks as that user, so a
validation never touches a running attempt. Only one `kewbench validate` runs at a time in a container
(a lock in `data/validate/agent-user.lock`; a second one refuses to start and names the first's pid).
`KEWBENCH_CONCURRENCY` may not be higher than `KEWBENCH_AGENT_SLOTS` (1 to 999); the runner refuses to
start otherwise. kewbench itself stays the unprivileged user `kewmark`, and the image has no `sudo`
(#164). The container starts as root for one program only, its entrypoint, the **agent helper**
(`/usr/local/sbin/kewbench-agent-helper`, from `docker/kewbench-agent-helper.py`). It:

1. creates `/run/kewbench` (`root:kewmark`, `0710`) and in it the socket `agent.sock` (`kewmark`, `0600`);
2. starts the container's command (`node src/cli.ts serve`) as `kewmark` through `setpriv`: kewmark's
   own groups (plus any `group_add` group, never root's), no capabilities and `no_new_privs`;
3. answers requests on the socket until that command exits, then exits with its status. It forwards
   `docker stop`'s signal to the command and reaps orphans, so it works as PID 1 too (the compose file
   still sets `init: true`).

A request is served only when the kernel reports its sender (`SO_PEERCRED`) as the user `kewmark`, on top
of the socket's mode: agent users cannot open the directory, let alone the socket. It names one of the
wrapper's commands `--check`, `claim`, `release`, `run`, `killall`, `services-reset` or `services-run`
(anything else, `kill` included, is refused) with its arguments, passes the client's stdin, stdout and
stderr (exactly three file descriptors, no directory), and for `run` and `services-run` the command's
environment (at most 1 MiB, never on a command line). The helper then runs only `/usr/local/bin/kewmark-as-agent` (root-owned, from
`docker/kewmark-as-agent.sh`) with those arguments, an empty environment and the caller's ids, in a
process group of its own, and sends back its exit code. kewbench talks to it through
`/usr/local/bin/kewbench-agent` (`docker/kewbench-agent.py`), which takes the wrapper's arguments and
exits like it: kewbench signalling that client (a timeout, a cancel) sends `SIGTERM` to the command's
process group, the client dying kills it, and what is left of an agent's group 2 s after its command
exited is killed as the agent user. That wrapper is the privilege boundary, a short POSIX shell script
that only:

| Command | What it does |
| --- | --- |
| `--check /data <agent user>…` | Exits 0 when it can switch to every agent user, the host has `fs.protected_hardlinks=1`, and no agent user can use the Docker socket (`/var/run/docker.sock` of an agent user's group, or writable by everyone, is refused). The runner and `kewbench validate` run it at startup and refuse to start when it fails |
| `claim <agent user> <dir>`, `release <agent user> <dir>` | Hands one attempt directory to the attempt's agent user (and makes it `0700`, so no other agent user can enter it, even knowing its path) before the agent's first process, and back to `kewbench` once the agent stopped, before the diff; then again for the checks, and back after them. `release` also drops group and world write bits, and exits 3 when the agent left a file it cannot take back or set an ACL (the attempt fails as the agent's doing) |
| `run <agent user> <workspace> -- <cmd> …` | Runs one agent (or check) process as the agent user in its workspace, with umask `077` and exactly the environment kewbench passes on file descriptor 3 (never on a command line, which every user could read in `/proc`) |
| `kill <agent user> <process group> <TERM or KILL>` | Signals a process group as the agent user. The helper's own: it kills what is left of a `run` after its command exited; kewbench cannot ask for it |
| `services-reset <agent user>`, `services-run <agent user> -- <cmd> …` | The same as `killall` and `run` for the slot's services user `kewbench-svc-<n>` ([Tasks with services](#tasks-with-services-postgres--redis)); `services-reset` then empties (or creates) its directory and prints it |
| `killall <agent user>` | Kills every process of the agent user (`kill(-1)` as that user), also those that left their process group (`setsid`, `nohup`), then deletes that user's files in `/tmp`, `/var/tmp`, `/dev/shm`, `/dev/mqueue` and `/run/lock` (as that user, never following a link) and its System V IPC objects (shared memory, message queues, semaphores): before the attempt's directories are handed back, and before they are handed to the checks or to a new attempt. A file it cannot delete, a temp dir it cannot fully check (any `find` error other than a file another slot deleted meanwhile), or a process still alive (not a zombie) after 10 s of `SIGKILL`, fails it with the path, the error or the processes (pid, state, wait channel, command). kewbench tries it three times, 1 s apart, before it fails the attempt: one try takes about 10–15 s when processes survive (the kill wait plus the temp dir walks), so a real failure takes about 45 s, and up to about 90 s when the hand-back after the agent calls it twice |

It accepts only users named `kewmark-agent-<n>` that exist, and only the directories
`/data/workspaces/<attempt>`, `/data/runs/<run>/<attempt>/tmp`, `.../agent` and `.../check`, and
`/data/validate/<task>/baseline`, `.../solution`, `.../tmp` and `.../check` (no `..`, no symbolic link
on the path). It changes the owner only of files that belong to the side
it takes them from, never following a link or crossing into another file system, directories after
what is in them. A hard link is the one thing a symbolic-link check cannot see, so `claim` never hands
over a file with more than one link, and `--check` requires `fs.protected_hardlinks=1` on the Docker
host (the default on most distributions; with it an agent cannot hard-link files it does not own). Set
it with `sudo sysctl -w fs.protected_hardlinks=1` and a file in `/etc/sysctl.d/` if the runner refuses
to start because of it. Commands run with `setpriv`: no supplementary groups, no capabilities (the
bounding set is cleared too when the container has `CAP_SETPCAP`) and `no_new_privs`, so no set-user-ID
program (`su`) works for the agent. Neither the helper nor the wrapper ever gains a privilege: they
only drop them, which is why `no-new-privileges` does not get in the way. So the agent can write
only:

- its workspace and the attempt's `tmp/` (its `TMPDIR`; point tools at it rather than `/tmp`, whose
  files of the agent user are deleted when the agent stops);
- `<attempt>/agent/`: its HOME (`agent/home`, deleted after the attempt) and the harness CLI's state
  (opencode's config dir and session database, pi's agent dir, the `custom` prompt, instructions and
  usage files), kept with the attempt's artifacts;
- while the checks run: the workspace, `tmp/` and `<attempt>/check/` (the checks' own HOME, [#55](TASKS.md)).

The hidden checks run as the attempt's agent user too, after kewbench took the workspace back and did
its own steps as `kewbench` (the diff, the `unchanged` checks, the dependency reset, restoring
protected files, removing added test configuration, copying in the hidden tests): kewbench then hands
the workspace, `tmp/` and `check/` to the agent user, runs each `run` check through the wrapper and
reads its exit code and output, reads the answer file of an `answer` or `judge` check as that user too
(so a link to one of kewbench's files, `/proc/self/environ` or a linked directory on its path, reaches
only what the agent user may read), and kills every process of the user and takes everything back
after the last check.
So the agent's code, run by the tests, can read neither kewbench's environment (`/proc/<pid>/environ`:
the auth token, GitHub and provider keys), the database, templates, mirrors nor other attempts, and
cannot reach the agent helper. The checks' caches (npm, pnpm, pip, Go) are in their own HOME, like the agent's;
Go modules come from kewbench's module cache through the same `file://` `GOPROXY`.

It cannot write the dependency templates, the git mirrors, `tasks/` (read-only anyway), the
database, kewbench's HOME, kewbench's caches in `/data/cache` or other attempts. Nor can it read most of
kewbench's data: at startup the runner makes the database (and its `-wal` / `-shm` files) `0600`, the
data dir, `runs/`, every run and attempt directory, `workspaces/`, `validate/` and `cache/` `0711` (an
agent reaches its own attempt's paths but cannot list other attempts), the git mirrors, templates and
snapshots `0700`, and the files in attempt directories `0600`. From then on kewbench creates everything
with umask `077` (logs, diffs, `verify.log`, workspaces before they are handed over), and an agent
user's directories are `0700`: knowing another attempt's paths (other users' command lines are visible
in `/proc`) does not let an agent read them. `setup` and `prepare` commands still run with umask `022`,
so Go's module cache stays readable for the agents' `GOPROXY`.

Its HOME starts with copies (never links) of the harness logins and settings from `/home/kewmark`:
`.claude.json`, `.claude/.credentials.json` (only for Claude Code without a provider, and without its
refresh token), `.claude/settings.json`, `.config/opencode/`,
`.local/share/opencode/auth.json`, `.pi/agent/` (without `sessions/` and `node_modules/`) and
`.gitconfig`. The agent can read those credentials, as before. npm, pnpm, pip and Go caches are in
that HOME too, so they start empty every attempt: the first install or Go build of an attempt is
slower. Go modules still come first from kewbench's module cache, read-only, through a `file://`
`GOPROXY`, so what `setup` downloaded needs no network.

The API is the other way out of the container's agents: kewbench listens on `0.0.0.0` inside the
container, which every agent can reach. So with agent users kewbench does not start without
`KEWBENCH_AUTH_TOKEN` of at least 16 characters ([Auth token](#auth-token)); the token is never in an
agent's environment.

Secrets go in `.env` only (`KEWBENCH_AUTH_TOKEN`, provider `apiKeyEnv` variables, `${VAR}` references in
contestant options and provider headers). A `kewmark.config.yaml` left in the repository root is no
longer read (#97) but may still hold secrets: with agent users the runner and `kewbench validate` refuse
to start while it is readable by others and holds a secret literally (`server.authToken`, an `apiKey`,
a provider header, `github.token`); delete it, or make it `chmod 600`.

When kewbench cannot take an attempt's directories back from its agent user (the hand-back fails twice,
after killing the user's processes again), the attempt ends as **infra**, the error is in its
`prepare.log`, and that slot is **retired** until kewbench restarts (the server log says `RETIRED`):
its user may still own the directories, so no other attempt gets it. At startup the runner takes back
whatever agent users still own under `workspaces/` and `runs/` (kewbench stopped mid-attempt) before any
attempt starts; a user it cannot clean stays retired. When every slot is retired, queued runs say so.

What the agent users do not cover:

- **Reading `tasks/`.** An agent user can still read what every user of the container can, `tasks/`
  (hidden tests, reference solutions) included. See [HARNESSES.md](HARNESSES.md#fairness-notes).
- **The network.** Agents can reach whatever the container can (model servers, the internet).
- **Command lines.** Every user of the container can read every process's command line in `/proc`
  (the image cannot mount `/proc` with `hidepid`). kewbench passes the agent's environment on a file
  descriptor, but a contestant's `command` or `extraArgs` with `{api_key}` or a `${VAR}` holding a
  secret puts it on a command line, where another slot's agent can read it: pass secrets through the
  environment ([HARNESSES.md](HARNESSES.md#environment-and-secrets)).
- **The checks rewriting the workspace.** The agent's code runs with the checks and can change the
  hidden test files and the restored dependencies in the workspace while they run, as it could before;
  it cannot reach anything outside the attempt.
- **Files with several hard links** in the workspace (a template copy keeps the hard links between
  its files, e.g. pnpm's in-project store) are never handed to the agent user: they stay `kewbench`'s
  and are read-only for the agent, which can still delete or replace them.
- **Other shared state.** Abstract Unix sockets an agent binds live only as long as its processes; any
  other state outside its directories, the shared temp directories and System V IPC is not cleaned up
  between the attempts of a slot.

Requirements: the container starts as root with the image's entrypoint (no `user:` or `--user`, no
other `entrypoint:`), and the host needs `fs.protected_hardlinks=1`. `security_opt:
[no-new-privileges:true]` is fine, and user-namespace remapping changes nothing inside the container. The root helper needs the capabilities
`CHOWN` (hand directories over and back), `DAC_OVERRIDE` (walk the agent users' `0700` directories),
`SETUID` and `SETGID` (`setpriv`) and `KILL` (signal an agent's process group); Docker's default set has
them, and so does `cap_drop: [ALL]` with `cap_add: [CHOWN, DAC_OVERRIDE, FOWNER, FSETID, SETGID, SETUID,
NET_BIND_SERVICE, KILL]`, KewDeployer's hardening, which CI runs the agent user tests under. No
`privileged`, no `CAP_SYS_ADMIN`, no `CAP_SETPCAP`. Each request is a process of the helper (64 at
most at once) on top of the agents' own processes: keep a `pids` limit well above what the agents start
(KewDeployer's default is 256 per container).

If the runner does not start and logs that `/usr/local/bin/kewbench-agent --check` failed, the message
says why: `/run/kewbench/agent.sock does not exist` (the container was started as another user or past
the entrypoint), the wrapper's own refusal, or `setpriv cannot switch` (a capability is missing).
Rebuild the image (`docker compose up -d --build`) and check those settings. Setting
`KEWBENCH_AGENT_USER=` (empty) in `.env` runs agents as `kewmark` again, with everything above writable
by them: only for debugging.

`docker compose exec` runs as root, not through the entrypoint: run kewbench commands with
`docker compose exec -u kewmark kewbench …` (logins too, so they land in `/home/kewmark`). With agent
users kewbench refuses to run as root, before it touches the data dir. `docker compose run` goes
through the entrypoint and needs no `-u`.

Upgrading an existing install needs a rebuild and a `KEWBENCH_AUTH_TOKEN`: the data volume stays
`kewbench`'s (the runner tightens its modes on start), `agent-home` stays where you log in (its files
are copied into each attempt), every template is built again once (template version 3,
[below](#upgrades)), and leftovers of an attempt that was running when the container stopped are taken
back from whichever agent user had them when the attempt is retried.

### Claude judge

With Claude on in Settings → Judge ([CONFIGURATION.md](CONFIGURATION.md#judge)) Claude grades attempts
against a rubric ([SCORING.md](SCORING.md#claude-as-quality-judge-not-part-of-the-score)). Settings → Judge →
**How to connect** chooses what it signs in with ([CONFIGURATION.md](CONFIGURATION.md#anthropic-credentials)):

- **Claude subscription** (recommended, the default): the Claude Code login on the server. Log in once
  with `docker compose exec -u kewmark kewbench claude`, then `/login` ([Logins](#logins-inside-the-container));
  kewbench renews it. Grading has no per-call cost and counts against the plan's usage limits.
- **Anthropic account provider**: a provider of kind Anthropic account (`claude setup-token`).
- **API key**: add `ANTHROPIC_API_KEY=<key>` to `.env` and run `docker compose up -d`; billed at API prices.

**Test connection** tries the chosen credential (the API key: a free model lookup; the subscription or an
account: one short judge check). The subscription and account credentials run the `claude` CLI with no
tools, with file mentions and attachments off, in an empty temp directory, as the server's user (never an
agent user). On the subscription, grading and tasks' `judge` checks share the plan's usage limits with
`claude` contestants on the same login; when it is exhausted the error says `usage limit was reached`
and `judge` checks are skipped (a required one makes the attempt an infra error). Grading:

```bash
kewbench judge <runId> --estimate       # attempts, tokens and cost, computed locally: sends nothing
kewbench judge <runId> --count-tokens   # the same with input tokens counted by the API (sends the content)
kewbench judge <runId>              # grade (exit 1 when an attempt failed to grade or the budget stopped it)
```

or **Grade with Claude** on the run page, which shows the same estimate first. Grades are stored per
attempt, rubric version and model and reused, each recording the credential that graded it;
re-queuing an attempt drops them. With the API key, set a budget per run before turning on Grade
automatically for large runs (the subscription has no per-call cost, so no budget and no exact token
count). If the subscription login is signed out, grading stops with `no Claude Code login` or the CLI's
`Not logged in`: log in again as kewmark. Agents never get the judge's key ([CONFIGURATION.md](CONFIGURATION.md#anthropic-credentials)): a `claude` contestant that used
`ANTHROPIC_API_KEY` from `.env` needs it in its `env` option once Claude judges. Errors of automatic grading go to the
server log (`[judge]`).

### Auth token

Set `KEWBENCH_AUTH_TOKEN` in `.env` (`openssl rand -hex 32`). In Docker it is required: with agent
users (the image's default) `kewbench serve` refuses to start without one, because the agents run in
the same container as the API. The UI shows a login screen; a successful login sets an HTTP-only
cookie valid for 30 days. Scripts send `Authorization: Bearer <token>`. Without a token (a host install
with `KEWBENCH_AGENT_USER` unset) the API is open to anyone who can reach the port, so any `KEWBENCH_BIND`
other than `127.0.0.1` requires one.

### Reverse proxy and HTTPS

On anything beyond a trusted LAN, publish kewbench through a reverse proxy with TLS (nginx, Caddy,
`tailscale serve`, …) on the same host and keep the default `KEWBENCH_BIND=127.0.0.1`.

- The proxy must pass `Host` or `X-Forwarded-Host`: write requests whose `Origin` matches neither are
  refused as cross-origin.
- `/api/events` and `/api/attempts/:id/stream` are server-sent event streams: disable response
  buffering for them and allow long-lived connections.
- The login cookie is marked `Secure` only when kewbench itself sees an `https` URL; behind a
  TLS-terminating proxy it is not, so do not expose the plain-HTTP port.

### Sandbox

In Docker the [agent user](#agent-user) keeps agents away from kewbench's data and the container keeps
them away from the host: unprivileged user namespaces are usually blocked there, so leave
`runner.sandbox: none`. On a Linux host install (no Docker), install bubblewrap and set
`runner.sandbox: bwrap` (or `KEWBENCH_SANDBOX=bwrap`): agents then see `tasks/`, the data dir and the git
mirrors as empty directories, while toolchains, logins and dependency caches keep working. A host
install has no agent user: agents run as your own user and can write everything it can, including
the templates (a changed template fails the attempt and is rebuilt, but an agent can also hide such a
change). For results others rely on, use Docker.

### Tasks with services (Postgres / Redis)

Tasks under a `services.yaml` (KewDeployer, paymentgateway, stockpath-store) get their own throwaway
Postgres and Redis per attempt on random loopback ports; the attempt connects to `127.0.0.1:<port>`.
Two backends start them:

- **Local processes**, used when no Docker daemon is reachable: the image installs Postgres 16/17 and
  Redis (build arg `INSTALL_SERVICES`, on by default) and kewbench runs `initdb` and the servers, one
  set per attempt whose data is removed when the attempt ends. A host install works the same with
  Postgres and Redis installed on the host.
- **Docker containers**, through the `docker` CLI: needs the Docker socket, so the overlay below.

When neither is available these attempts stop before the agent runs and end as **infra** errors,
excluded from scores (`prepare.log` says neither Docker nor local servers are available), and
`validate` runs the task without the services.

#### What an agent can do with its services

The agent and its checks get `DATABASE_URL` and `REDIS_URL` with a random password per attempt, so they
cannot log in to another attempt's servers on the same `127.0.0.1`. With the local backend (#184):

- **The servers never run as `kewmark`.** A Postgres superuser can run programs and read files as the
  server's OS user (`COPY … TO PROGRAM`, `pg_read_file`), and a Redis exploit could too. With agent
  users they run as the **services user** of the attempt's slot, `kewbench-svc-<n>` for
  `kewmark-agent-<n>` (`kewbench-svc-<KEWBENCH_AGENT_SLOTS>` for `kewbench validate`), created by the
  image (`KEWBENCH_SERVICES_UID` / `_GID`). It owns nothing but
  `/var/lib/kewbench-services/kewbench-svc-<n>` (mode `2750`, group `kewmark`: kewbench reaches the
  servers' Unix sockets there, agent users cannot enter it), so a server taken over reaches neither
  kewbench's files (logins, the data dir, tasks, the helper's socket) nor any agent's. Each server
  starts with a minimal environment (`PATH`, `HOME`, `LANG`), none of kewbench's. kewbench starts and
  stops them through the agent helper (`services-run`); `services-reset` kills every process of that
  user and empties its directory before the attempt's servers start and after they stop, so nothing
  outlives the attempt. The agent user's `killall` does not reach them: the checks use the same servers
  as the agent. kewbench keeps the servers' logs in `~/.cache/kewbench-services` (in its own HOME,
  mode `0700`, never in `/tmp`, where an agent user could create the directory first and plant links).
  Without agent users the servers run as kewbench's own user, which then is the agent's too, **except
  under `KEWBENCH_SANDBOX=bwrap`**: the agent runs inside bubblewrap with the data and task dirs hidden,
  but the servers run outside it, so a server exploit (e.g. a Redis Lua sandbox escape; `EVAL` stays
  open because tasks such as BullMQ need it) reaches what bubblewrap hides. Agent users are the
  supported isolation.
- **Postgres**: the role `kewmark` owns the task's database and may create databases (prisma's shadow
  database, `KEW_TEST_DB` variants) and trusted extensions, but is no superuser: `COPY … TO PROGRAM`,
  `pg_read_file`, server-side `lo_import` and untrusted languages are refused. The cluster's superuser
  `postgres` has a random password kewbench never hands out. The cluster is `UTF8` with locale
  `C.UTF-8`, like the official images (#185). It listens on `127.0.0.1` (SCRAM passwords) and on a Unix
  socket in the services user's directory.
- **Redis**: listens on `127.0.0.1` and that directory only, with a password; `CONFIG SET` of the
  protected settings (`dir`, `dbfilename` …, which would let it write files elsewhere), `DEBUG` and
  `MODULE` are refused. `SAVE` writes into the server's own directory. Clients must send the password:
  one built from `REDIS_URL`'s host and port alone gets `NOAUTH`. `CONFIG SET bind` / `protected-mode`
  still work, so an agent could open its own Redis (with its password) beyond loopback: only its own
  data. Local Redis servers must be Redis 7 or newer (the image's is Debian's 7.0).
- **One server per attempt, checked.** A server is ready only when it answers on its own Unix socket,
  which no other server can; one that exits because another process took its port meanwhile is started
  again on another port (#185).

With the Docker backend the role `kewmark` is the container's superuser, but the container is the
boundary: what such SQL reaches stays inside it. So a task that needs a superuser-only extension works
only with Docker.

What stays open: a server taken over (a Postgres or Redis vulnerability) keeps running as the services
user until `services-reset` after the checks, so it could answer the checks' queries with forged data
or take a port a check's app wants. It cannot touch any file, so this is about grading, not the
host. Rebuild the image regularly: the servers are Debian's and PGDG's packages, patched only by a
rebuild.

On a Linux server the overlay `docker/compose.services.yml` makes the Docker backend work (it needs Docker Compose
≥ 2.24 for `!reset`). It installs the Docker CLI
(build arg `INSTALL_DOCKER_CLI=1`), mounts `/var/run/docker.sock`, adds the socket's group and runs
kewbench on the host network, so the host's `127.0.0.1` ports are reachable. Enable it in `.env`, then
run `docker compose up -d --build`:

```bash
COMPOSE_FILE=docker-compose.yml:docker/compose.services.yml
DOCKER_GID=999        # getent group docker | cut -d: -f3
```

> [!WARNING]
> The Docker socket gives the container root-equivalent control of the host. Agents run as agent
> users without the socket's group, so they cannot use it, but kewbench can. Use the overlay
> only on a machine dedicated to kewbench.

`DOCKER_GID` is added to `kewbench` only. It must not be the group of an agent user
(`KEWBENCH_AGENT_GID` … `KEWBENCH_AGENT_GID + KEWBENCH_AGENT_SLOTS`), and the socket must not be writable
by every user: the wrapper's `--check` refuses both, and the runner does not start.

With the overlay kewbench listens on the host directly: `KEWBENCH_BIND` and `KEWBENCH_PORT` are its listen
address (the health check calls `127.0.0.1`, so use `127.0.0.1` or `0.0.0.0`). It does not work on
Docker Desktop (Windows, macOS), where host networking does not reach those ports. There, or when the
socket is not acceptable, run kewbench on the host or in a VM with Docker
([host install](#host-install-no-docker)).

### Host install (no Docker)

Node ≥ 24 plus the toolchains the tasks need; then `npm install && npm run build && npm start`. On a
Linux desktop, `scripts/launcher.sh install` adds a menu entry that starts the server in the background
and opens the UI (`scripts/launcher.sh [open|start|stop|restart|status|logs|uninstall]`); it logs to
`<data dir>/server.log`.

## Disk and garbage collection

What grows, all under the data dir:

| Path | Growth | Cleaned by |
| --- | --- | --- |
| `cache/templates/` | One `node_modules`-sized copy per repo × commit × setup | `kewbench gc` (unused for `--days`, default 14) |
| `workspaces/`, `snapshots/` | Only kept ones (`keepWorkspaces: failed / always`) or leftovers from crashes | `kewbench gc` (all not belonging to a live attempt) |
| `validate/` | `kewbench validate --keep` workspaces | `kewbench gc` |
| `runs/` | Logs, diffs, transcripts per attempt | Deleting the run in the UI |
| `cache/repos/`, `cache/npm`, … | Mirrors and package caches | Kept; delete by hand if needed |

`gc` takes the runner lock, so stop the server first:

```bash
node src/cli.ts gc --dry-run                        # what would be removed
node src/cli.ts gc --days 7

docker compose stop kewbench                         # Docker
docker compose run --rm kewbench node src/cli.ts gc --dry-run
docker compose start kewbench
```

## Upgrades

```bash
git pull
scripts/up.sh                                       # or: npm install && npm run build, restart
```

- On shutdown the runner aborts running attempts, waits up to 15 s and re-queues the ones still in
  progress; on start any interrupted attempt is re-queued. `docker-compose.yml` gives the container
  30 s to stop, so `docker compose up -d --build` during a run loses no attempt.
- There are no database migrations: tables are created if missing, and a column added later (so far
  `attempts.diagnostics` and `runs.manifest`) is added in place on start, empty on older rows. Back up the database before an
  upgrade that touches `src/db.ts`. With the stack stopped:
  `docker compose cp kewbench:/data/kewmark.db ./kewmark.db.bak` (host install: copy `data/kewmark.db`,
  plus `-wal` / `-shm` files if present).
- **`kewmark.config.yaml` is no longer read (#97).** See
  [Upgrading from kewmark.config.yaml](#upgrading-from-kewmarkconfigyaml) below: a server upgrading
  from 0.1.1 or earlier must let the new version see the file once.
- **Judge settings move to the database (#92).** The adopting start copies the `judge` block of
  `kewmark.config.yaml` into Settings → Judge once (log line `[judge] copied …`, marker
  `judgeFileMigrated` in the `settings` table) when nothing is saved there yet; from then on the block is
  ignored and **Reset to defaults** turns Claude off instead of going back to the file (a copied judge-check provider and price stay). Check
  Settings → Judge after the upgrade ([CONFIGURATION.md](CONFIGURATION.md#judge)).
- **Providers and contestants move to the dashboard (#93).** The adopting start adopts the file's
  `providers` and `contestants` as dashboard entries (log line `[config] adopted …`, marker
  `configEntriesAdopted`), with the same ids and results; `${VAR}` values are resolved at that moment.
  From then on they are edited in Settings and on the Contestants page. A provider key typed in the dashboard is stored in the database: set
  `KEWBENCH_SECRET_KEY` in `.env` to encrypt it, or treat the data volume as a secret
  ([CONFIGURATION.md](CONFIGURATION.md#provider-keys)). For a new checkpoint use New checkpoint
  instead of a new `VLLM_TAG`.
- **The services overlay moved to `docker/compose.services.yml` (#129).** A `.env` that still sets
  `COMPOSE_FILE=docker-compose.yml:docker-compose.docker.yml` fails with `open …/docker-compose.docker.yml:
  no such file or directory`: change it to `COMPOSE_FILE=docker-compose.yml:docker/compose.services.yml`.
  The overlay itself is unchanged.
- Task changes in an upgrade make older results of those tasks stale (see
  [SCORING.md](SCORING.md#stale-results)).
- Dependency templates are keyed by a template version as well as repo, commit and setup. An upgrade
  that bumps it builds every template again on first use, and `kewbench gc` removes the old ones once
  unused for `--days`. Version 2 (#49): before it, a Python workspace's virtualenv still pointed at
  the template, so an agent's `pip install` could write into the template; old templates may hold such
  packages and are never reused. Version 3 (#56): templates are sealed (no group or world write bit)
  and carry a manifest checked before every attempt; older ones were writable by every agent. To free
  the disk at once, delete `cache/templates/` with the server stopped.

### Upgrading from kewmark.config.yaml

Since #97 kewbench reads its setup only from the database; `docker-compose.yml` no longer mounts
`kewmark.config.yaml`. A server whose database already adopted the file (it ran a version with #92 and
#93 and logged `[config] adopted …`) only needs to delete the file and the `VLLM_*` variables (steps 5
and 6). A server upgrading directly from 0.1.1 or earlier must let the new version read the file once:

```bash
docker compose cp kewbench:/data/kewmark.db ./kewmark.db.bak      # 1. backup
git pull && docker compose build                                  # 2. new image
docker compose stop kewbench
# 3. one start of the new image with the old file mounted at its old place: adopts it once.
#    .env must still hold the variables the file references (VLLM_BASE_URL, VLLM_MODEL, VLLM_TAG, …).
docker compose run --rm --no-deps -v "$PWD/kewmark.config.yaml:/config/kewmark.config.yaml:ro" \
  kewbench node src/cli.ts config export -o /tmp/setup.yaml
docker compose up -d                                              # 4. start as usual
```

The `config export` in step 3 only boots the app once with the file visible (any command would do; the
export file itself is not needed). Step 3 logs `[judge] copied …`, `[config] adopted into the dashboard: providers …; contestants …`,
`[config] copied the runner settings …` (when the file set any) and a warning naming file keys that are
now boot settings (`server.*`, `runner.sandbox/agentUser/agentSlots`, `github.token`: set them in
`.env` as `KEWBENCH_*` / `GITHUB_TOKEN` if you need them). Check Settings and the Contestants page, then:

5. In `.env`, remove `VLLM_BASE_URL`, `VLLM_MODEL`, `VLLM_TAG`, `VLLM_NAME`, `KEWMARK_CONFIG_FILE` and
   `KEWMARK_CONFIG` (the last two only ever point the one-time adoption at the file; on a host install
   with a file elsewhere, keep them for the adopting start). Keep `VLLM_API_KEY` (or whatever variable a provider's
   **API key env var** names) and every variable a contestant's `options` or a provider header
   references as `${VAR}`: those are read when an agent starts or a request is made.
   `KEWBENCH_CONCURRENCY` and `KEWBENCH_KEEP_WORKSPACES` can go too once Settings → Runner shows the
   values you want. Recreate the container: `docker compose up -d`.
6. Move `kewmark.config.yaml` out of the checkout (keep it as a backup if you like). While it stays in
   the repository root every start logs ``kewmark.config.yaml is ignored; use `kewbench config import` ``.

If you skip step 3, nothing is adopted and no marker is written: the server starts with an empty
setup and logs at every start that this database comes from a version that read
`kewmark.config.yaml` and was not adopted; running step 3 later still adopts the file (a provider or contestant you created meanwhile
with the same id wins). On a host install, start the new version once with the file still in the
repository root, then do steps 5 and 6.

### Upgrading from kewmark

kewmark was renamed kewbench in #101. An existing server keeps its data and results; nothing in the
database or the data dir is migrated. Steps, from the old checkout folder:

1. Back up the database and stop the old stack under its old compose project `kewmark` (a server with
   running attempts re-queues them; nothing is lost):
   `docker compose -p kewmark cp kewmark:/data/kewmark.db ./kewmark.db.bak && docker compose -p kewmark down`.
   This removes the container `kewmark-kewmark-1`; the volumes stay. Works before or after `git pull`.
2. `git pull` (the remote may be updated to `github.com/KewSolutions/kewbench`:
   `git remote set-url origin git@github.com:KewSolutions/kewbench.git`; GitHub redirects the old URL).
3. Rename the variables in `.env`: `sed -E -i '/^(export +)?KEWMARK_CONFIG(_FILE)?=/! s/^(export +)?KEWMARK_/\1KEWBENCH_/' .env`. Required: since 0.2.3 neither
   compose nor the server reads the old `KEWMARK_*` names (0.2.0 to 0.2.2 still fell back to them), and
   `scripts/up.sh` stops with `.env still uses the old KEWMARK_* names, which are no longer read`, the
   list of them and this command. `KEWMARK_CONFIG` / `KEWMARK_CONFIG_FILE` are not renamed (they only
   locate `kewmark.config.yaml`, [below](#upgrading-from-kewmarkconfigyaml) and the table). The command keeps them
   and also renames `export KEWMARK_…` lines; it is for GNU sed (Linux), on macOS write `sed -E -i '' …`. Custom harness
   commands that read `KEWMARK_*` variables must use the `KEWBENCH_*` names too.
4. `scripts/up.sh` (a server that still has `kewmark.config.yaml`: do
   [Upgrading from kewmark.config.yaml](#upgrading-from-kewmarkconfigyaml) at this point instead, skipping
   its backup step). The compose project is now `kewbench` (`name:` in `docker-compose.yml`): the
   service is `kewbench` (`docker compose exec -u kewmark kewbench …`), the container `kewbench-kewbench-1`, the
   image `kewbench:latest` (`KEWBENCH_IMAGE`). The volumes keep their old names,
   `kewmark_kewmark-data` and `kewmark_agent-home`, so the database, results, caches and agent logins
   are found as they are. If the old folder was not called `kewmark`, its volumes are
   `<folder>_kewmark-data` and `<folder>_agent-home` (`docker volume ls`): set
   `KEWBENCH_DATA_VOLUME` and `KEWBENCH_AGENT_HOME_VOLUME` in `.env` to those names before step 4, or
   it starts empty (nothing is deleted: stop it, set them, start again). A bind-mounted `KEWBENCH_DATA`
   path needs nothing. Compose may warn that a volume "already exists but was not created for
   project kewbench": expected, harmless.
5. Old images (`kewmark:latest`) can be removed: `docker image rm kewmark:latest`.

Names kept from kewmark on purpose (renaming them would orphan data, rebuild every template or make
old results incomparable):

| Kept name | Why |
| --- | --- |
| `kewmark.db` in the data dir | The database file; renaming it would need a migration step for no gain |
| Unix user `kewmark`, `/home/kewmark` | The agent logins volume is mounted there |
| Agent users `kewmark-agent-<n>`, `/usr/local/bin/kewmark-as-agent`, `KEWMARK_AS_AGENT_*` (wrapper variables) | Baked into the image, the agent helper and the wrapper; `KEWBENCH_AGENT_USER` defaults to `kewmark-agent` |
| `.kewmark/` markers in dependency templates | A new name would rebuild every template |
| Service container labels `kewmark.*`, Postgres user `kewmark` | Leftover containers of an older server are still found and removed; checks may connect with the user |
| Hidden test names `*.kewmark.test.*`, `kewmark-mutants/`, task ids, `tasks/` contents | What agents and checks see; changing them would change tasks and make past results stale |
| The run manifest key `kewmark`, the SFT export fields `kewmarkCommit(s)`, the pi provider name `kewmark`, the `kewmark_token` cookie | Stored or exported data and what an agent sees; a rename would break reading older runs or log everyone out |
| `KEWMARK_CONFIG`, `KEWMARK_CONFIG_FILE`, `kewmark.config.yaml` | They only locate the pre-#97 file for its one-time adoption ([above](#upgrading-from-kewmarkconfigyaml)); read as they are, no deprecation warning |

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Image build stops in the opencode step: `this CPU has no SSE4.2` (or, before 0.2.5, `EBADPLATFORM … opencode-linux-x64-musl`) | The CPU the server shows has no SSE4.2, which opencode (built with Bun) needs; common on VMs with a generic CPU model (`grep -c sse4_2 /proc/cpuinfo` prints 0). Enable host CPU passthrough on the VM (e.g. `-cpu host` for QEMU/KVM) and build again, or set `INSTALL_OPENCODE=0` to build without opencode. CPUs with SSE4.2 but no AVX2 get opencode's baseline build automatically. If the CPU has SSE4.2 and the step still fails, clear the npm build cache with `docker builder prune -f --filter type=exec.cachemount` and check disk space. |
| Start fails or behaves oddly on Windows | The host's Node is likely 22; kewbench needs ≥ 24. Use Docker (or a `node:26` container) |
| `patch … does not apply`, validation fails only on a Windows checkout | Git converted line endings to CRLF. Re-clone with `git -c core.autocrlf=false clone …`, or `git config core.autocrlf false` and re-checkout |
| `git status` on Windows shows mode changes (`100755 → 100644`) | Windows does not track exec bits. `git config core.fileMode false` locally and never commit mode-only changes |
| Runner does not start: `/usr/local/bin/kewbench-agent --check` failed | The container cannot switch to the agent users. `agent.sock does not exist`: start it as root with the image's entrypoint (no `user:`, `--user` or `entrypoint:`); `setpriv cannot switch`: give it the capabilities in [Agent user](#agent-user); otherwise rebuild the image (with at least `KEWBENCH_AGENT_SLOTS` users). `no-new-privileges` is supported |
| `kewbench must not run as root with agent users` | `docker compose exec` runs as root: add `-u kewmark` ([Agent user](#agent-user)) |
| `--check` failed: `fs.protected_hardlinks is not 1` | Set it on the Docker host: `sudo sysctl -w fs.protected_hardlinks=1`, and add `fs.protected_hardlinks = 1` to a file in `/etc/sysctl.d/` to keep it ([Agent user](#agent-user)) |
| Server does not start: `KEWBENCH_AUTH_TOKEN is required` or `KEWBENCH_AUTH_TOKEN is … characters long` | Set `KEWBENCH_AUTH_TOKEN=$(openssl rand -hex 32)` in `.env` (at least 16 characters) and recreate the container ([Auth token](#auth-token)) |
| Server or `validate` does not start: `kewmark.config.yaml is readable by every user … secrets in it` | The file is no longer read: delete it, or `chmod 600` it ([Upgrading](#upgrading-from-kewmarkconfigyaml)) |
| `--check` failed: `… which owns /var/run/docker.sock` or `… is writable by every user` | `DOCKER_GID` must be the socket's group and no agent user's; remove the socket's world write bit ([Tasks with services](#tasks-with-services-postgres--redis)) |
| `KEWBENCH_AGENT_SLOTS must be a whole number from 1 to 999` | Fix the value in `.env` and rebuild the image |
| Server log: `RETIRED agent user kewmark-agent-<n>`; runs say every agent user is retired | kewbench could not take an attempt's directories back from that user (the cause is in the attempt's `prepare.log`). Restart kewbench: it takes them back at startup ([Agent user](#agent-user)) |
| Runner does not start: `Parallel attempts … only N agent users` | Lower Parallel attempts in Settings → Runner (or `KEWBENCH_CONCURRENCY`), or raise `KEWBENCH_AGENT_SLOTS` and rebuild |
| An attempt fails with `the agent left what it may not keep` | The agent set an ACL in its directories or left a file the wrapper could not take back: the agent's doing, scored as a failure ([Agent user](#agent-user)) |
| A Claude Code contestant without a provider fails with a login error, or the prep log says `no Claude Code login` | The login is missing from `/home/kewmark` (made as root without `-u kewmark`?) or was signed out: `docker compose exec -u kewmark kewbench claude`, then `/login` ([Logins](#logins-inside-the-container)) |
| `could not renew the Claude Code login` | Its refresh token no longer works (signed out, or renewed by an older kewbench's attempt): log in again as above |
| An opencode / pi contestant without a provider fails with a login error in Docker | Each attempt uses a copy of the logins in `agent-home`, and tokens those CLIs refresh are not kept: log in again ([Logins](#logins-inside-the-container)) |
| `unauthorized` in the UI or API | Log in with `KEWBENCH_AUTH_TOKEN`; after editing `.env`, recreate the container (`docker compose up -d`) |
| UI unreachable from another machine | The port is published on `127.0.0.1` by default: `KEWBENCH_BIND=0.0.0.0` (with a token), an SSH tunnel or a reverse proxy |
| Every attempt fails with connection refused to the model | The provider's base URL (Settings → Providers) must be the model server's address as seen from this server (its host name or IP and port, ending in `/v1`), and the server must listen on `0.0.0.0` (vLLM's default) and allow this host through its firewall |
| Start that adopts an old config file stops: `VLLM_BASE_URL is not set` | The file's provider takes its URL from that variable: keep it in `.env` for the adopting start ([Upgrading](#upgrading-from-kewmarkconfigyaml)) |
| Log: ``kewmark.config.yaml is ignored; use `kewbench config import` `` | The file was adopted before (or the markers are set): move it out of the checkout ([Upgrading](#upgrading-from-kewmarkconfigyaml)) |
| Log: `this database comes from a version that read kewmark.config.yaml, and the file was not adopted` | Do step 3 of [Upgrading](#upgrading-from-kewmarkconfigyaml) |
| `scripts/up.sh` stops: `.env still uses the old KEWMARK_* names, which are no longer read` | `sed -E -i '/^(export +)?KEWMARK_CONFIG(_FILE)?=/! s/^(export +)?KEWMARK_/\1KEWBENCH_/' .env`, then `scripts/up.sh` again |
| `Invalid environment (.env)` at start | A boot variable has a wrong value (named in the message): fix it in `.env` ([CONFIGURATION.md](CONFIGURATION.md#boot-settings)) |
| `permission denied` under `/data` with a host data dir | Rebuild with `KEWBENCH_UID` and `KEWBENCH_GID` set to the dir's owner, or `chown` the dir |
| `required variable DOCKER_GID is missing a value` | The services overlay is enabled: set `DOCKER_GID`, or remove `COMPOSE_FILE` |
| `permission denied` on `/var/run/docker.sock` | `DOCKER_GID` does not match the socket's group: `stat -c %g /var/run/docker.sock` |
| `host … not allowed` | Token-less loopback server reached under another host name: set `KEWBENCH_AUTH_TOKEN` or add the name to `KEWBENCH_ALLOWED_HOSTS` |
| `cross-origin request refused` behind a proxy | Forward `Host` or `X-Forwarded-Host` |
| Live logs never update behind a proxy | Disable buffering for the SSE endpoints |
| Run stays queued: "CLI not found … waiting until it is installed" | Install the harness CLI or set `KEWBENCH_<NAME>_BIN`; the run resumes on its own |
| Server is view-only: "another kewbench runner (pid …)" | Another process owns the data dir. Stop it, or use another `KEWBENCH_DATA_DIR`, then restart |
| `git clone … failed` | `GITHUB_TOKEN` missing or without read access to that repo |
| `setup command failed` | Read the template log in `cache/templates/<key>.log`; fix the task's `setup` or the toolchain |
| Many infra errors in one run | Provider down, disk full or setup broken: fix the cause, then **Retry infra errors & cancelled** |
| Disk full | `kewbench gc`, delete old runs, check `keepWorkspaces` |
