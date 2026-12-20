# Configuration

kewbench has one source of truth for what it benchmarks with: the **database**, edited in the web UI
(Settings, Contestants page) or through the API. Providers, contestants, the judge and the runner
settings live there. **`.env`** holds only what the server needs before it can open the database (boot
settings) and secrets. **YAML** comes in only when you ask for it, with Settings → Import or
`kewbench config import` ([Export and import](#export-and-import)). Tasks and suites stay files in
`tasks/` ([TASKS.md](TASKS.md)).

The CLI loads `.env` from the repository root (or `KEWBENCH_ENV_FILE`) without overriding variables
that are already set. `kewmark.config.yaml` is no longer read (#97): see
[Upgrading from kewmark.config.yaml](#upgrading-from-kewmarkconfigyaml).

- `${VAR}` and `${VAR:-default}` references in contestant `options` (`env`, `command`, `extraArgs`)
  are expanded when the agent starts, and those in provider `headers` (or an `apiKey` with a reference
  inside) at each request, so secrets never reach the database, the API or run snapshots; which
  variables each option can expand is in [HARNESSES.md](HARNESSES.md#environment-and-secrets).
- Deployment variables (`KEWBENCH_BIND`, `KEWBENCH_DATA`, build variables, …) are listed in
  [OPERATIONS.md](OPERATIONS.md#environment-file).

## Boot settings

Read from the environment at start through one schema (`BootEnvSchema` in `src/config.ts`); an invalid
value stops startup naming the variable. A variable set but empty counts as unset. Change them in
`.env`, then restart (`docker compose up -d` in Docker; `restart` does not re-read `.env`).

| Variable | Default | Meaning |
| --- | --- | --- |
| `KEWBENCH_HOST` | `127.0.0.1` (Docker: `0.0.0.0` inside the container) | Bind address. `0.0.0.0` exposes it: set `KEWBENCH_AUTH_TOKEN` |
| `KEWBENCH_PORT` | `7420` | HTTP port of UI + API (1–65535) |
| `KEWBENCH_AUTH_TOKEN` | unset | When set, the API requires it (`Authorization: Bearer <token>` or the login cookie). Required by `kewbench serve` with agent users (the Docker image), with at least 16 characters |
| `KEWBENCH_ALLOWED_HOSTS` | unset | Comma-separated extra Host names a token-less loopback server accepts |
| `KEWBENCH_SANDBOX` | `none` | `bwrap`: run agents under bubblewrap with `tasks/`, the data dir and git mirrors hidden. Linux hosts with unprivileged user namespaces only |
| `KEWBENCH_AGENT_USER` | unset (Docker image: `kewmark-agent`) | Run every agent process as an agent user `<agentUser>-<n>`, one per running attempt, through the image's root agent helper and `/usr/local/bin/kewmark-as-agent`: it can write only the attempt's workspace, `tmp/` and its own HOME. Needs the Docker image's agent users, agent helper (its entrypoint) and wrapper; the runner refuses to start when `/usr/local/bin/kewbench-agent --check` fails, and kewbench refuses to run as root, and `kewbench serve` without `KEWBENCH_AUTH_TOKEN`. Set but empty turns it off ([OPERATIONS.md](OPERATIONS.md#agent-user)) |
| `KEWBENCH_AGENT_SLOTS` | `4` (Docker image: its build variable) | How many agent users exist (`<agentUser>-0` …), a whole number from 1 to 999. With an agent user, parallel attempts may not be higher. `<agentUser>-<slots>` is the user `kewbench validate` runs its checks as |
| `KEWBENCH_DATA_DIR` | `./data` (Docker: `/data`) | Data dir (database, results, caches) |
| `KEWBENCH_TASKS_DIR` | `./tasks` (Docker: `/app/tasks`) | Task catalog |
| `GITHUB_TOKEN`, `GH_TOKEN` | unset | Token for cloning private task repos ([github](#github)) |
| `KEWBENCH_SECRET_KEY` | unset | Encrypts provider keys typed in the dashboard at rest ([Provider keys](#provider-keys)) |

kewbench's own secrets (`KEWBENCH_AUTH_TOKEN`, `KEWBENCH_SECRET_KEY`, the GitHub tokens) are never handed
to agents, and `${VAR}` references never expand them.

## Runner settings

Settings → Runner sets the number of parallel attempts (`concurrency`), `keepWorkspaces`,
`defaultTimeoutSec`, `setupTimeoutSec` and the repetitions a new run starts with from the web UI
(`GET`/`PUT`/`DELETE /api/settings/runtime`; with `KEWBENCH_AUTH_TOKEN` set, changes need the token).
They are saved in the database and applied at once until **Reset to default**; the card shows each
value and its source (default, env, set here). A run records the timeouts and `keepWorkspaces` when it
is created, so a change never alters a run already queued or running; `concurrency` is a server-wide
limit and applies at once (at most `KEWBENCH_AGENT_SLOTS` with agent users).

| Setting | Default | Meaning |
| --- | --- | --- |
| `concurrency` | `2` | Attempts running at once across all runs |
| `keepWorkspaces` | `never` | `never`, `failed` or `always`: keep the workspace and snapshot after the attempt (hundreds of MB each) |
| `defaultTimeoutSec` | `1800` | Agent wall clock when neither task nor contestant sets one |
| `setupTimeoutSec` | `1200` | Dependency install per repo@commit (cached) |
| `defaultRepeat` | `1` | Repetitions a new run starts with |

`KEWBENCH_CONCURRENCY` and `KEWBENCH_KEEP_WORKSPACES` are **deprecated**: still read as starting values
while nothing is saved in Settings → Runner, no longer in `.env.example`.

## github

The token for cloning private task repos is `GITHUB_TOKEN`, then `GH_TOKEN`, then `gh auth token`.

Optional: without a token only tasks from public repos run. Tasks with `private: true` whose `repo` is on
GitHub (`owner/name` or a github.com URL; a local or other-host repo needs no token) are then marked
*needs GITHUB_TOKEN* on the Tasks page and left out of new runs: the New run dialog leaves them out of a
suite, collection or area with a note and count (the run becomes a custom selection of task ids), and
`kewbench run` skips them with a warning. Asking for one by id (`-t`, Pick tasks) fails before any attempt
is queued, and *Retry* leaves their attempts as they are (with a warning). `GET /api/tasks` marks them
`needsGithubToken`; `GET /api/meta` reports `githubToken: true|false` (whether one is configured, resolved as
above; never the token). A token from `gh auth token` is kept for the process; when gh gives none it is
asked again after a minute.

## judge

The judge is set only in the web UI, Settings → Judge, and stored in the database (#92). It grades
`judge` checks (without one those checks are skipped, see [SCORING.md](SCORING.md)) and, when Claude is
on, grades attempts with Claude against a rubric
([Claude as quality judge](SCORING.md#claude-as-quality-judge-not-part-of-the-score)).

Settings → Judge → **Edit settings** (`PUT /api/judge/settings`; with `KEWBENCH_AUTH_TOKEN` set it needs
the token) sets:

| Setting | Default | Meaning |
| --- | --- | --- |
| Claude grades attempts | off | Claude grades attempts and `judge` checks, signed in with the credential chosen in **How to connect** ([below](#anthropic-credentials)) |
| Model | `claude-opus-5-5` | Judge model; `claude-sonnet-5-5` and `claude-haiku-5-5` cost less |
| Effort | `medium` | `low`, `medium` or `high` (`output_config.effort`; thinking is adaptive) |
| Grade automatically | off | Grade every attempt that ends passed or failed, in the background, right after its checks |
| Budget per run | none | Cap in USD on everything the judge spends on a run, failed replies included; grading stops before a request whose worst case could pass it ([SCORING.md](SCORING.md#claude-as-quality-judge-not-part-of-the-score)). API key only (the subscription has no per-call cost: saving a budget with it is refused) and needs a priced model: saving one for an unpriced model is refused |

Changes apply at once. **Reset to defaults** (`DELETE /api/judge/settings`) puts the form's values back
to the defaults above (Claude off); a `checks` provider and a `pricing` copied from an old config file
(below) stay. A saved row that is not valid (edited by hand) is ignored
with a warning and the defaults apply. While a run is being graded, a change of model or credential or
turning Claude off stops the grading (one run's grades stay from one model and sign-in); a lower budget
applies to the next request. The credential is chosen in **How to connect** (`credential` and
`accountProvider` in the same `PUT`); no secret is ever entered or shown in the UI.

**From an old config file, once.** When a server upgrades from a version that read
`kewmark.config.yaml` ([Upgrading](#upgrading-from-kewmarkconfigyaml)) and the file has a `judge` block
while the database has no judge settings, the block is copied into the database, the server logs
`[judge] copied the judge of the config file into the database`, and the marker `judgeFileMigrated` is
written to the `settings` table. The copy keeps what the form cannot set: a `judge.pricing` (the price
of the file's model, used whenever that model is the judge's) and a judge on an OpenAI-compatible
provider (`judge: { provider: vllm, model: … }`), which keeps grading `judge` checks while Claude is
off; saving the form and Reset keep both. The step never runs again. A `judge` block in an import file
works the same way for the form's settings.

### Anthropic credentials

The Claude judge signs in with one of three credentials, chosen in Settings → Judge → **How to connect**
(#196) and saved with the judge settings (`credential`: `subscription`, `account` or `apiKey`). The dialog
shows the steps for each, whether the server has it, and **Test connection** tries the chosen one before
it is saved; **Use this credential** saves it. With nothing saved the subscription is preselected;
settings saved before #196 (and a judge copied from an old config file) keep the API key.

| Credential | Signs in with | Through | Cost |
| --- | --- | --- | --- |
| **Claude subscription** (recommended) | The Claude Code login made once as kewmark on the server: `docker compose exec -u kewmark kewbench claude`, then `/login` ([OPERATIONS.md](OPERATIONS.md#logins-inside-the-container)) | the `claude` CLI | none per call: counts against the plan's usage limits |
| **Anthropic account provider** | The token of a provider of kind Anthropic account (`claude setup-token`, Settings → Providers) | the `claude` CLI | none per call: the token's plan |
| **API key** | `ANTHROPIC_API_KEY` in `.env` | the Anthropic SDK | API pricing; costs, the budget per run and the exact token count work only here |

**`judge` checks use the same credential.** A task's `judge` check (part of the score,
[SCORING.md](SCORING.md#checks)) is graded by Claude whenever Claude grading is on, so with the
subscription it runs through the CLI on the plan too. When the plan's usage limit is reached, the CLI's
answer ("You've hit your limit") is reported as `the Claude plan's usage limit was reached` (another 429 as `rate limited by Anthropic`),
and like any judge outage it skips the check: a required `judge` check then leaves the attempt without a
verdict (infra error, excluded from the score), never a failure. On large runs with `judge` checks, use the API key or an
account that contestants do not use.

**API key.** Add `ANTHROPIC_API_KEY=<key>` to `.env` with an editor (not `echo`, which leaves the key in
shell history) and run `docker compose up -d` (`restart` does not re-read `.env`). kewbench never stores
or shows the key; **Test connection** looks the model up with it, which costs nothing. Other Anthropic
SDK sources (an auth token, `ant` profiles, federation) are not used.

**Subscription and account provider (the claude CLI).** Each grading request runs as one turn of the
claude CLI the image installs (Claude Code 2.1.337; `src/llm/claude-cli.ts`):
`claude -p --output-format json --model <model> --effort <effort> --tools "" --max-turns 1
--strict-mcp-config --setting-sources "" --disable-slash-commands --no-session-persistence
--system-prompt-file <rubric> --json-schema <verdict schema>`, with the task and the attempt's work on
stdin (so neither the rubric nor the work shows in the process list).
So the CLI has no tools, no MCP servers, no settings files (no hooks) and no slash commands, saves no
session, and its answer is validated against the same verdict schema as an API reply (its
`structured_output`; refusals and cut-off or invalid replies are handled as with the API, and a CLI
error such as "Not logged in" stops grading with its message). It runs as the server's user (never an
agent user), in an empty temp directory that is also its HOME and its `TMPDIR` and is deleted
afterwards, with a minimal environment (`PATH`, locale, proxy and CA variables only: no kewbench secret,
no `ANTHROPIC_*`). The CLI expands `@path` file mentions in its prompt even in print mode (a live probe
read a file named on stdin), and the prompt holds the agent's text, so the environment also switches
off attachments and mentions (`CLAUDE_CODE_DISABLE_ATTACHMENTS=1`, `CLAUDE_CODE_DISABLE_FILE_MENTIONS=1`),
CLAUDE.md (`CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`) and claude.ai connectors (`ENABLE_CLAUDEAI_MCP_SERVERS=false`),
and every `@` that could start a mention in the prompt is broken with a zero-width space; the agent's work
stays inside its random boundary tag. With the subscription, kewbench first renews the login in the
server's HOME when it would expire during the call, in the same one-at-a-time queue as the process's
attempts and under a lock file shared by every kewbench process (`.claude/.kewbench-renew.lock`, so
`kewbench judge` next to `serve` never spends the single-use refresh token twice; a lock whose process
is gone is taken over) ([OPERATIONS.md](OPERATIONS.md#logins-inside-the-container)), and the CLI gets a
copy with the access token only, never the refresh token. With an account provider the CLI gets the
provider's token as `CLAUDE_CODE_OAUTH_TOKEN`. **Test connection** sends one short judge check at effort
`low` (one test at a time). Temperature cannot be set through the CLI (nor with adaptive thinking
through the API).

Grades from the CLI and the API are comparable, not identical: the system prompt, rubric, schema, model
and effort are the same, but on the CLI the verdict comes back through Claude Code's structured-output
step rather than the API's `output_config.format`, Claude Code chooses its own thinking and output
limits, and there is no server-side fallback model. Grades stay keyed by rubric version and model, and
each one records the credential that produced it (the attempt's Judge tab shows it).

The subscription login is the same one `claude` contestants without a provider use: each of their
attempts gets a copy with its access token ([HARNESSES.md](HARNESSES.md#claude-code)); a `claude`
contestant on an Anthropic account provider gets that provider's token. The judge adds no credential an
agent did not already have, and never hands any agent the login's refresh token. It does share the plan:
a judge on the same login or account as `claude` contestants uses the same usage limits, so grading (and
`judge` checks, below) during a run takes from what the agents can use.

Once Claude judges (turned on in Settings → Judge, or copied from an old config file with Claude on, at any time
since, even if turned off again), `ANTHROPIC_API_KEY` is removed from the agents' environment like
kewbench's other secrets, together with the other Anthropic credential variables the judge no longer
reads (`ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_IDENTITY_TOKEN`, `ANTHROPIC_IDENTITY_TOKEN_FILE`,
`ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID`, `ANTHROPIC_WORKSPACE_ID`). Each run decides this when its first attempt starts, so changing the judge
mid-run does not change what its agents get. A `claude` contestant without a provider that
authenticates with `ANTHROPIC_API_KEY` then needs its own key passed on purpose, preferably a separate
one from the judge's (`options.env: { ANTHROPIC_API_KEY: "${CONTESTANT_ANTHROPIC_KEY}" }`, expanded at
spawn time), or a `claude` login. In Docker the agents run as agent users
([OPERATIONS.md](OPERATIONS.md#agent-user)) with only the environment kewbench hands them, so they cannot
read the key from the `kewbench` process or `.env`. On a host install without agent users they can: use a
dedicated key you can revoke there, and set a budget per run.

## Upgrading from kewmark.config.yaml

Versions before #97 read `kewmark.config.yaml` at every start. It is no longer configuration; when a
server upgrades directly from such a version, the file is read **once** to adopt it:

- Where: the first that exists of `KEWMARK_CONFIG`, `KEWMARK_CONFIG_FILE` (the old variables, read for
  this lookup only; relative to the repository root), `kewmark.config.yaml` in the repository root, and
  `/config/kewmark.config.yaml` (where the old Docker setup mounted it). Only looked for when the data
  dir is the default (`KEWBENCH_DATA_DIR` unset, `<root>/data` or `/data`), so a second instance or a test
  with its own data dir never adopts the checkout's file.
- When: the file exists and the markers `configEntriesAdopted` and `judgeFileMigrated` are not both in
  the `settings` table. Without a file, a new database (no rows a version before #93 synced from a file,
  no runs) is marked as adopted at once; a database from an older version is left unmarked and every
  start warns that it comes from a version that read `kewmark.config.yaml` and was not adopted, so the
  file can still be adopted at a later start.
- What: its judge ([judge](#judge)), providers and contestants (below) and its runner values (copied to
  Settings → Runner when nothing is saved there). Its `server`, `runner.sandbox/agentUser/agentSlots`
  and `github.token` are boot settings: they are **not** copied; set the variables in `.env` (the log
  names those the file had). `suites` and `opencode` are ignored with a warning.
- Afterwards, and on a server that already adopted the file (both markers set), every start logs one
  warning: ``kewmark.config.yaml is ignored; use `kewbench config import` `` (this warning stays for a
  patch release or two). Delete the file. To bring in a setup from YAML later, use
  [Export and import](#export-and-import).

The steps for a Docker server are in [OPERATIONS.md](OPERATIONS.md#upgrading-from-kewmarkconfigyaml).

How the file's providers and contestants become dashboard entries (source `ui`, #93):

- Rows a previous version synced from the file (source `config`) keep their ids, so their runs and
  results stay theirs; rows no longer in the file are adopted as they are, archived ones stay archived.
  A dashboard entry with the same id as a file entry wins.
- Values the file took from the environment (`${VLLM_BASE_URL}`, `${VLLM_MODEL}`, `${VLLM_TAG}`, …) are
  stored as resolved at that moment, so those variables must still be in `.env` for that start (a
  provider `baseUrl` that references an unset variable stops startup with a message naming it).
  Contestant `options` keep their `${VAR}` references, expanded when the agent starts, so secrets never
  reach the database. Relative checkpoint `manifest` and `trainingData` paths become absolute (resolved
  against the file's directory).
- A provider `apiKey: ${VAR}` is stored as `apiKeyEnv: VAR`: the key stays in `.env`. Provider
  `headers` and an `apiKey` with a reference inside (`sk-${PART}`) keep their `${VAR}` references and
  are expanded at each request (never `KEWBENCH_AUTH_TOKEN`, `KEWBENCH_SECRET_KEY` or the GitHub tokens),
  so no resolved secret is stored; the variables they reference are kept from agents like `apiKeyEnv`.
  A `baseUrl` is stored resolved: do not put credentials in it.
- The server logs `[config] adopted into the dashboard: …` and writes the marker `configEntriesAdopted`
  (with the ids) to the `settings` table.

## Export and import

The setup kept in the database (providers, contestants, judge and runner settings) can be written to
one YAML file and read back, for backups and to recreate a setup on another server (#94). It is an
explicit action, never read at startup:

| Where | Export | Import |
| --- | --- | --- |
| Settings | **Export** downloads `kewbench-setup-<date>.yaml` | **Import**: pick the file, see what it adds or changes, confirm |
| CLI | `kewbench config export [-o <file>]` (stdout without `-o`) | `kewbench config import <file> [--dry-run]` |
| API | `GET /api/config/export` (YAML) | `POST /api/config/import` with `{ "yaml": "…", "dryRun": true }` |

The file has `version: 1`, `exportedAt`, `providers` and `contestants` (the same fields as above; an
archived contestant has `archived: true`), and `judge` and `runner` only when they are saved in Settings.
Derived contestants (`<base>@<model>`, created again by `kewbench run --model`)
are not exported. With `KEWBENCH_AUTH_TOKEN` set both routes need it.

- **No secrets.** A provider key, account token or header value typed in the dashboard, and a literal value of a
  contestant `options.env` variable named like a secret (`*KEY*`, `*TOKEN*`, `*SECRET*`, `*PASSWORD*`),
  is left out, listed in a comment
  at the top of the file: set the provider's `apiKeyEnv` (or a `${VAR}` reference) on the other server,
  or type the key or token again after importing. `apiKeyEnv` names and `${VAR}` references are exported as they
  are. An import with a literal secret (an `apiKey`, `token` or `authToken`, a header value or a
  secret-named `options.env` value that is not only a `${VAR}` reference) is refused.
- **Upsert by id, never deletes.** Each entry is added or replaces the one with its id; entries the file
  does not list, and a judge or runner block it leaves out, stay as they are. A key or header the file
  leaves out is kept from the existing provider while its URL is the same, so headers accumulate (an
  import never removes one; do that in Settings); a token is never exported, so an account provider is
  kept from the stored token, and a server that never saw it refuses the import. A file that gives the provider another `apiKeyEnv`
  drops the stored key, so the variable is used. `archived: true` or `false` sets the state; without it
  the stored state stays. Ids of derived contestants on the server are refused.
  The request body is limited to 1 MB.
- **Checked first, applied in one transaction.** The file is validated with the same schemas as the
  forms (a contestant's provider must exist in the file or on the server, an Anthropic account provider
  only with the `claude` harness, a provider's kind unchanged, ids appear once, concurrency within the agent users); any error refuses the whole import. The dry run (`--dry-run`, `dryRun`)
  returns `added`, `changed` (with the fields) or `unchanged` per entry and writes nothing. Importing an
  export into the server it came from changes nothing.

## providers

Any OpenAI-compatible endpoint (vLLM, llama.cpp, SGLang, LiteLLM, OpenRouter, OpenAI, …), added and
edited in Settings (`POST /api/providers`). A second kind, `kind: anthropic-account` (#167), is a Claude
subscription for the `claude` harness: a `claude setup-token` token instead of a base URL and key, and
only the `claude` harness is offered it.

| Key | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Letters, digits, `_ . - @` (`@` marks [derived contestants](#evaluating-a-checkpoint-derived-contestants)) |
| `name` | no | Display name |
| `kind` | no | `endpoint` (default) or `anthropic-account`; fixed at creation |
| `baseUrl` | yes, unless `kind: anthropic-account` | OpenAI-compatible base URL, e.g. `https://host/v1`; an account provider has none |
| `apiKeyEnv` | no | Name of the env var holding the key (recommended: the key stays in `.env`) |
| `apiKey` | no | Key typed in Settings, see [Provider keys](#provider-keys) |
| `token` | `anthropic-account` only | Long-lived `claude setup-token` token, stored and encrypted like a typed API key; the API never returns it |
| `headers` | no | Extra request headers |
| `models` | no | Known model ids; when empty the UI fetches `GET {baseUrl}/models` |
| `pricing` | no | Per model: `{ input, output, cachedInput }` in USD per 1M tokens, used when a harness reports no cost |
| `gpuHourUsd` | no | USD per GPU hour of a self-hosted server. When set, leaderboard and Compare cost its contestants at agent hours × this price instead of token pricing ([SCORING.md](SCORING.md#self-hosted-metrics-not-part-of-the-score)) |
| `anthropicBaseUrl` | no | Anthropic-compatible URL when the provider backs the `claude` harness; defaults to `baseUrl` without a trailing `/v1` |

### Provider keys

Prefer `apiKeyEnv`: the key stays in `.env`, never in the database, and agents never get it. A key typed
in Settings → provider is stored in the database — the `token` of an Anthropic account provider follows
the same path — encrypted at rest (AES-256-GCM) when
`KEWBENCH_SECRET_KEY` is set in `.env`, and as it is otherwise, which makes the
database file (`data/kewmark.db`, mode 600) as sensitive as the key: protect and back it up like a
secret. Setting `KEWBENCH_SECRET_KEY` later encrypts the keys already stored on the next start (log line
`[providers] encrypted …`). `KEWBENCH_SECRET_KEY` must be a high-entropy random value, e.g.
`openssl rand -base64 32` (it is hashed into the AES key, not stretched like a password); never a
word or a reused password.

Keep the variable. If it is missing or changed, kewbench still starts: each provider whose key cannot
be decrypted is logged once (`[providers] … cannot be decrypted`), shows *cannot be decrypted* in
Settings, and a run or model list using it fails with that reason; other providers work. To recover,
set the `KEWBENCH_SECRET_KEY` the key was saved with and restart, or Edit the provider and enter the
key again (it is then encrypted with the current variable). To change the variable, enter the typed
keys again after the change (keys in `apiKeyEnv` are not affected). The API never returns a key, a token or a header value
(`hasApiKey`, `hasToken`, `***`); an edit that leaves the key or token empty keeps the stored one, unless the URL changed (an account provider has no URL, so its token is always kept).

## contestants

A contestant is a harness plus a model, added and edited on the Contestants page (`POST /api/contestants`).
For a newly served checkpoint use **New checkpoint** there ([WEB-UI.md](WEB-UI.md#new-checkpoint)).

| Key | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Letters, digits, `_ . -` |
| `name` | no | Display name |
| `harness` | yes | `builtin`, `opencode`, `claude`, `pi` or `custom` |
| `provider` | `builtin` only | Provider id. Optional for `opencode`, `claude`, `pi` (their own login) and `custom` |
| `model` | no | Model id. For opencode without a provider, `provider/model` as opencode knows it |
| `options` | no | See below |
| `checkpoint` | no | Lineage of a fine-tuned checkpoint, see [Checkpoint lineage](#checkpoint-lineage) |

### Contestant options

| Option | Harnesses | Meaning |
| --- | --- | --- |
| `command` | custom (required) | Shell command template, see [HARNESSES.md](HARNESSES.md#custom-command) |
| `extraArgs` | opencode, claude, pi | Extra CLI arguments; `${VAR}` expanded from the agent's environment and `env` only ([HARNESSES.md](HARNESSES.md#environment-and-secrets)) |
| `env` | all process harnesses | Extra environment variables; `${VAR}` expanded at spawn time from the server's environment, never `KEWBENCH_AUTH_TOKEN` or the GitHub tokens |
| `timeoutSec` | all | Agent timeout; overrides the task and `runner.defaultTimeoutSec` |
| `maxTurns` | builtin | Max agent turns (default 80) |
| `temperature` | builtin | Sampling temperature |
| `maxTokens` | builtin, pi | Max output tokens per model call |
| `requestExtra` | builtin | Extra body fields merged into every chat completions request |
| `variant` | claude, opencode, builtin, pi | Reasoning level: `--effort`, opencode model variant, `reasoning_effort`, `--thinking` |
| `params` | opencode, builtin, pi, custom | Extra request-body fields (sampling: `temperature`, `top_p`, `top_k`, …); custom gets them as `$KEWBENCH_PARAMS` |
| `agent` | opencode | `--agent` |
| `instructions` | all | Extra system-prompt text |
| `thinkingBudget` | any with a provider | Max thinking tokens per model call, enforced by a local proxy |
| `isolated` | opencode, claude, pi | Default `true`: ignore your personal setup (MCP servers, plugins, global instructions) |
| `pricing` | all | `{ input, output, cachedInput }` override when the harness reports no cost |
| `maxConcurrency` | all | Max attempts of this contestant at once (e.g. `1` for a single-GPU server) |
| `contextChars` | builtin | Elide old tool output past this size (default 350000 characters) |
| `opencodeDialect` | opencode | Force the opencode config dialect, `v1` or `v2` |

Per-harness details: [HARNESSES.md](HARNESSES.md).

### Checkpoint lineage

`checkpoint` says which fine-tuned checkpoint a contestant's model is. Every field is optional.

| Field | Meaning |
| --- | --- |
| `base` | Base model the checkpoint was trained from |
| `run` | Training run name. Contestants with the same `run` and a `step` form one line in the leaderboard's "Score vs training step" chart |
| `step` | Training step (integer ≥ 0) |
| `manifest` | Path to the qlora-8gb-pipeline `run_manifest.json`: absolute (recommended), or relative to the data dir (`KEWBENCH_DATA_DIR`; `/data` in Docker). Paths adopted from an old config file were made absolute against its directory |
| `trainedUntil` | Date (`2026-10-01`), month (`2026-10`, meaning its last day) or date-time of the newest training data. Tasks whose source commit is not newer are flagged *possibly seen* ([contamination](SCORING.md#contamination)) |
| `trainingData` | Path to the training data (JSONL): absolute, or relative to the data dir, like `manifest`. Searched for the tasks' solution lines and source commit shas; defaults to the manifest's `dataset.path`, resolved the same way. A `<file>.manifest.json` sidecar from `export-sft` next to it marks its tasks seen |

With a `manifest`, kewbench reads `model.name` (base), `model.revision`, `dataset.path`,
`dataset.sha256` and `result.global_step` (step) each time it shows the contestant. Fields set by hand
win over the manifest. Values the pipeline wrote as `"unavailable"` are skipped. A missing or unreadable
manifest shows a "manifest unreadable" warning next to the contestant and never fails a run. The lineage
appears as `lineage` in `GET /api/contestants` and `GET /api/leaderboard`, in Compare and on the
Contestants page.

```yaml
contestants:
  - id: qwen-ft-1200
    harness: opencode
    provider: vllm
    model: qwen3-8b-ft-1200
    checkpoint:
      run: qwen3-8b-ft-oct
      manifest: ../qlora-8gb-pipeline/runs/oct/run_manifest.json
```

### Evaluating a checkpoint: derived contestants

To evaluate a newly served checkpoint, override the model of an existing contestant instead of writing
a new one:

```bash
node src/cli.ts run -c qwen-opencode --model qwen3-8b-ft-1200 --step 1200 -s quick
```

```bash
curl -s -X POST -H "Authorization: Bearer $KEWBENCH_AUTH_TOKEN" -H 'content-type: application/json'   -d '{"contestantId":"qwen-opencode","model":"qwen3-8b-ft-1200","checkpoint":{"run":"oct","step":1200},"suiteId":"quick"}'   http://127.0.0.1:7420/api/runs
```

kewbench creates the contestant `<base>@<slug>` (here `qwen-opencode@qwen3-8b-ft-1200-step1200`) or
reuses it when it already exists, then runs it. The slug is the model id, plus `-step<N>` when a step is
given (one served model name can carry different weights at different steps). When the model id has
characters other than `A-Z a-z 0-9 _ . -`, they are replaced by `-` and the first 6 hex characters of the
model id's SHA-256 are appended (`org/qwen:8b` → `org-qwen-8b-<hash>`), so two model ids never share a
contestant. The derived contestant:

- copies the base contestant's harness, provider and options, with `model` replaced;
- gets `checkpoint.base` = the base contestant's `checkpoint.base` or model, and `checkpoint.run` = the
  base contestant's `checkpoint.run` or id, unless the request sets them (`checkpoint` in the API body
  accepts `base`, `run`, `step` and `trainedUntil`; `manifest` and `trainingData` are file paths and
  are set only on a contestant (Contestants page), so a request with them is refused);
- has source `derived` in the UI and API, and can be archived or deleted like a UI contestant.

In the CLI, `--manifest <run_manifest.json>` (with `--model`) sets the derived contestant's
`checkpoint.manifest`, resolved against the current directory; `--write-manifest` writes the evaluation
back to it ([OPERATIONS.md](OPERATIONS.md#evaluating-a-checkpoint-after-training)).

A run never overwrites a dashboard contestant: if `<base>@<slug>` exists with
another source, or as a derived contestant of another model, the run is refused. A derived contestant cannot itself be a base.

## suites

Suites are defined only in `tasks/suites.yaml`, next to the tasks they group ([TASKS.md](TASKS.md#suites)).
A `suites` list in an old `kewmark.config.yaml` is not read (#96, #97): move its entries, unchanged,
under `suites:` in `tasks/suites.yaml` (same keys, same ids, so past runs keep their suite names).

## Environment variables

Only the `KEWBENCH_*` names are read. Since 0.2.3 the pre-#101 `KEWMARK_*` names are ignored (except
`KEWMARK_CONFIG` / `KEWMARK_CONFIG_FILE`, above) and `scripts/up.sh` refuses a `.env` that still has them
([OPERATIONS.md](OPERATIONS.md#upgrading-from-kewmark)).

| Variable | Default | Meaning |
| --- | --- | --- |
| Boot settings (`KEWBENCH_HOST`, `KEWBENCH_PORT`, `KEWBENCH_AUTH_TOKEN`, `KEWBENCH_ALLOWED_HOSTS`, `KEWBENCH_SANDBOX`, `KEWBENCH_AGENT_USER`, `KEWBENCH_AGENT_SLOTS`, `KEWBENCH_DATA_DIR`, `KEWBENCH_TASKS_DIR`, `GITHUB_TOKEN`, `GH_TOKEN`, `KEWBENCH_SECRET_KEY`) | see [Boot settings](#boot-settings) | |
| `KEWBENCH_ENV_FILE` | `./.env` | Env file loaded by the CLI |
| `KEWBENCH_CONCURRENCY`, `KEWBENCH_KEEP_WORKSPACES` | — | Deprecated starting values of [Runner settings](#runner-settings) |
| `KEWBENCH_OPENCODE_BIN`, `KEWBENCH_CLAUDE_BIN`, `KEWBENCH_PI_BIN` | PATH lookup | Location of a harness CLI |
| `KEWBENCH_OPENCODE_DIALECT` | detected | Force opencode config dialect `v1` / `v2` |
| `KEWBENCH_NODE` | PATH, `~/.nvm` | Node binary used by `scripts/launcher.sh` |
| `KEWBENCH_TEST_TMP` | OS temp dir | Where tests create their temp dirs |
| `KEWBENCH_AGENT_USER_IT` | unset | `1` runs `test/integration/agent-user-docker.test.ts` and `test/integration/services-agent-user-docker.test.ts`, which need the image's agent and services users (CI job `docker`). The wrapper's dry-run variables (`KEWMARK_AS_AGENT_DRY_RUN`, …, tests only, never as root) are described in `docker/kewmark-as-agent.sh` |
| `KEWBENCH_GIT_SHA` | git checkout | Commit recorded in run manifests, `<sha>` or `<sha>-dirty`; the Docker image bakes it in at build time ([OPERATIONS.md](OPERATIONS.md#build-commit-in-run-manifests)) |
| Provider `apiKeyEnv` variables | — | Provider keys, named in the provider, e.g. `VLLM_API_KEY` |
| `ANTHROPIC_API_KEY` | — | The [Claude judge](#anthropic-credentials)'s API-key credential (the subscription needs none); also Claude Code without an interactive login while Claude does not judge |

Variables kewbench sets for a `custom` harness command (`KEWBENCH_PROMPT_FILE`, `KEWBENCH_MODEL`,
`KEWBENCH_USAGE_FILE`, …) are listed in [HARNESSES.md](HARNESSES.md#custom-command).

The Docker image presets `KEWBENCH_HOST=0.0.0.0`, `KEWBENCH_PORT=7420`, `KEWBENCH_DATA_DIR=/data`,
`KEWBENCH_TASKS_DIR=/app/tasks`,
`KEWBENCH_AGENT_USER=kewmark-agent`, `KEWBENCH_AGENT_SLOTS` (its build variable), and points kewbench's npm, pnpm, Go and pip caches into
`/data/cache/` (the agent's own caches are in its HOME). `docker-compose.yml` pins `KEWBENCH_HOST` and
`KEWBENCH_PORT` inside the container; in `.env`, `KEWBENCH_BIND` and `KEWBENCH_PORT` choose the host side.

## Data dir layout

```
data/
  kewmark.db                  SQLite: providers (keys, see Provider keys), contestants, settings, runs, attempts
  runner.lock                 pid of the process that owns the queue
  runs/<run>/<attempt>/       prompt.md, final.md, diff.patch, prepare.log, agent.log, verify.log,
                              transcript.jsonl, opencode.config.json (what the harness produced);
                              tmp/ (TMPDIR) and check/ (the checks' HOME) while the attempt runs;
                              with agent users agent/ (HOME, harness CLI state, prompt and
                              instructions files)
  cache/repos/                bare git mirrors of task repositories
  cache/templates/            repo@commit with setup done (+ <key>.log); last use in .kewmark/ready
  cache/task-sources.json     task source dates and shas read from the mirrors
  cache/contamination.json    training-data scan results by dataset SHA-256
  workspaces/<attempt>/       live workspaces (removed after the attempt unless kept)
  snapshots/<attempt>.git     base snapshot used for the diff (removed with the workspace)
  validate/<task>/            `kewbench validate` workspaces (kept with --keep), tmp/, check/, logs
  server.log, tmp/            server output and TMPDIR when started by scripts/launcher.sh
```

Keep the data dir on a fast local filesystem: workspaces copy `node_modules`-sized templates.

The local Postgres/Redis servers of tasks with a `services.yaml` keep their data outside the data dir,
removed when the attempt ends: in `/var/lib/kewbench-services/kewbench-svc-<n>`, the directory of the
slot's services user, with agent users, otherwise in `~/.cache/kewbench-services/` (kewbench's HOME,
`0700`; kewbench refuses one that is a link, another user's or open to others), where kewbench also
keeps their logs ([OPERATIONS.md](OPERATIONS.md#what-an-agent-can-do-with-its-services)).
