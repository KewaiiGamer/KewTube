# Harnesses

A **contestant** pairs a harness (the agent program) with a model. kewbench runs the harness inside a
fresh copy of the task's repository, with no human in the loop, then grades the working tree.
Contestant options are listed in [CONFIGURATION.md](CONFIGURATION.md#contestant-options); how errors
and timeouts count is in [SCORING.md](SCORING.md#infra-vs-agent-errors).

| harness | runs | tokens / cost | needs |
| --- | --- | --- | --- |
| `opencode` | `opencode run --format json --auto` | parsed from opencode's JSON events | `opencode` on PATH (1.x `opencode-ai` or 2.x `@opencode/cli`) |
| `claude` | `claude -p --output-format stream-json --permission-mode bypassPermissions` | parsed from the final `result` event | `claude` on PATH, logged in, an Anthropic account provider or `ANTHROPIC_API_KEY` |
| `pi` | `pi --mode json --print --no-session` (prompt on stdin) | summed from each assistant `message_end` event | `pi` on PATH (`npm install -g --ignore-scripts @earendil-works/pi-coding-agent`) |
| `builtin` | kewbench's own tool-calling loop against an OpenAI-compatible API | from the API `usage` field, priced with provider/contestant pricing | a provider whose server supports `tools` |
| `custom` | any shell command | optional `$KEWBENCH_USAGE_FILE` | whatever your command needs |

Override binaries with `KEWBENCH_OPENCODE_BIN` / `KEWBENCH_CLAUDE_BIN` / `KEWBENCH_PI_BIN`.

## opencode

kewbench finds the CLI on `PATH` (`opencode`, `opencode2`), then in the OpenCode desktop app
(`/opt/OpenCode/resources/opencode-cli`, `~/.config/ai.opencode.desktop/cli/<version>/opencode-cli`), or uses
`KEWBENCH_OPENCODE_BIN`. If none is found, runs wait in the queue with a warning instead of failing.

Providers are defined in Settings only; kewbench no longer imports them from your opencode config (#98).

* With a `provider`, kewbench injects it through `OPENCODE_CONFIG_CONTENT` as an OpenAI-compatible provider
  and runs `--model <provider>/<model>`. It detects the config dialect from `opencode --version`
  (1.x: `provider`/`npm`/`options`; 2.x: `providers`/`package`/`settings`). Force one with the contestant
  option `opencodeDialect: v1|v2` or env `KEWBENCH_OPENCODE_DIALECT`.
* Without a provider, `model` is passed as-is, so any model opencode knows works
  (`anthropic/claude-sonnet-5-5`, `openai/gpt-6.1`, …) using your `opencode auth login` credentials.
* `isolated` (default **true**): points `OPENCODE_CONFIG_DIR` at an empty directory, adds `--pure`, and uses a
  private session database (`OPENCODE_DB`) per attempt, both in the attempt's artifacts dir (its
  `agent/` subdirectory when agents run as their own user). Your personal MCP servers, plugins, agents and
  instructions are not loaded and benchmark sessions do not clutter your history. Providers that exist
  only in your personal opencode config are therefore not visible: declare them as kewbench providers, or set
  `isolated: false`.
* `variant` → `--variant`, `agent` → `--agent`, `extraArgs` are appended.
* `instructions` (extra system-prompt text) is written to `instructions.md` in the attempt's artifacts dir
  (its `agent/` subdirectory when agents run as their own user, so the agent can read it) and listed in
  the config's `instructions`, which opencode adds to its system prompt.

## Claude Code

* Runs on your Claude subscription. Without a provider it uses Claude Code's own login: in Docker the one
  made once with `docker compose exec -u kewmark kewbench claude` (`/login`), which kewbench renews
  itself before an attempt that would outlast it; only Claude Code attempts without a provider get a
  copy, with the access token only ([OPERATIONS.md](OPERATIONS.md#logins-inside-the-container)). `ANTHROPIC_API_KEY` in the environment
  takes precedence over the login. `model` takes aliases (`fable`, `opus`, `sonnet`, `haiku`) or full
  ids. `variant` → `--effort`.
* `isolated` (default **true**) adds `--safe-mode --strict-mcp-config`: no CLAUDE.md from your home dir,
  no plugins, hooks, skills or MCP servers.
* With a `provider`, Claude Code talks to it as an Anthropic-compatible endpoint: `ANTHROPIC_BASE_URL` is set
  to `anthropicBaseUrl` (or `baseUrl` minus a trailing `/v1`), with the provider key as `ANTHROPIC_AUTH_TOKEN`.
  Use this for gateways such as LiteLLM, OpenRouter or llama.cpp servers that speak `/v1/messages`.
* With an **Anthropic account** provider (#167), Claude Code signs in with your subscription from the
  dashboard: `CLAUDE_CODE_OAUTH_TOKEN` is set to the provider's `claude setup-token` token and no
  `ANTHROPIC_BASE_URL`, `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN` is set — not even one the server
  inherited. Claude Code uses `CLAUDE_CODE_OAUTH_TOKEN` before a stored login, and such an attempt gets
  no copy of the operator's login at all, so usage is billed to the account of the token. Only the
  `claude` harness is offered account providers. The agent can read its own environment, so it can read
  the token (the same exposure as a copied Claude Code login). Settings → Providers shows the sign-in
  state and a **Test** button: one turn through the `claude` CLI with the token, recorded on the
  provider (one test per provider at a time).
* The prompt is passed on stdin. `IS_SANDBOX=1` is set so bypass mode also works as root in containers.
* `instructions` → `--append-system-prompt` (added after Claude Code's own system prompt).

## pi

[pi](https://pi.dev/) runs in JSON mode with `--offline` (no version check or catalog refresh) and
`--no-session` (benchmark runs stay out of your session history). Tool calls need no approval.

* With a `provider`, kewbench writes a `models.json` that adds it to pi as provider `kewbench`
  (`openai-completions`) and runs `--model kewbench/<model>`. The key and header values in that file are
  `$VAR` references to variables set only on the pi process, so no secret is written to disk. The context
  window comes from the server's `/models` (`max_model_len` / `context_length`, else 131072); max output
  tokens are `maxTokens` or 32768 (at most a quarter of the window).
* Without a provider, `model` is any model pi knows (`anthropic/claude-opus-4-8`, see `pi --list-models`),
  using your `pi auth login` credentials.
* `variant` → `--thinking` (`off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`). For a provider each level
  is sent as `reasoning_effort` with the same name; any other variant (e.g. `none`) goes into the request
  body as `reasoning_effort`. `params` become the model's `samplingParams` (merged into every request).
* `isolated` (default **true**) points `PI_CODING_AGENT_DIR` at a fresh directory in the attempt's artifacts
  (its `agent/` subdirectory when agents run as their own user) that keeps only your logins (`auth.json`,
  from the agent's HOME) and model catalog, and adds `--no-approve --no-mcp`: your
  settings, global AGENTS.md, extensions, skills, prompt templates and MCP servers are not loaded, nor is
  pi config in the task repo. The task repo's own AGENTS.md / CLAUDE.md still are. With `isolated: false`
  your whole pi dir is used (linked), plus the injected provider merged into your `models.json`.
* `instructions` → `--append-system-prompt <file>`; `extraArgs` are appended.

## Built-in agent

A deliberately small, model-agnostic agent: `bash`, `read_file`, `write_file`, `edit_file`, `list_dir`,
`grep`, `finish`. It uses `/chat/completions` with native tool calling, retries network errors, 429 and
5xx (honoring `Retry-After`), and elides old tool output when the conversation grows past `contextChars` (default 350k characters).

Options: `maxTurns` (80), `temperature`, `maxTokens`, `requestExtra` (merged into every request body,
e.g. `{ chat_template_kwargs: { enable_thinking: false } }` for vLLM/Qwen), `contextChars`, `instructions`
(appended to its system prompt).

Because every model gets the same scaffold, comparing built-in contestants isolates **model** quality;
comparing opencode vs built-in on the same model shows what the **harness** adds.

## Custom command

`options.command` is a bash command run in the workspace. Placeholders are shell-quoted:

| placeholder | value |
| --- | --- |
| `{prompt_file}` | path to the full prompt (markdown), in the directory `{artifacts_dir}` names |
| `{prompt}` | the prompt text |
| `{model}` | contestant model |
| `{provider}` / `{provider_model}` | provider id / `provider/model` |
| `{base_url}` / `{api_key}` | provider endpoint and key (`{api_key}` puts the key on a command line: see the warning below) |
| `{workdir}` | workspace path (also the cwd) |
| `{usage_file}` | where to write usage JSON |

The same values are exported as `KEWBENCH_PROMPT_FILE`, `KEWBENCH_MODEL`, `KEWBENCH_BASE_URL`, `KEWBENCH_API_KEY`,
`KEWBENCH_WORKDIR`, `KEWBENCH_USAGE_FILE`, plus `OPENAI_BASE_URL` / `OPENAI_API_KEY` when a provider is set.
Also set: `KEWBENCH_PROMPT` (prompt text), `KEWBENCH_PROVIDER`, `KEWBENCH_VARIANT`, `KEWBENCH_PARAMS` (the
`params` option as JSON) and `KEWBENCH_ARTIFACTS_DIR` (the attempt's artifacts dir, or its `agent/`
subdirectory when agents run as their own user: the directory the command may write, where the usage
file is too; `{artifacts_dir}` is the same).
A contestant's `instructions` arrive as `KEWBENCH_INSTRUCTIONS` (text) and `KEWBENCH_INSTRUCTIONS_FILE` (path,
empty when unset); pass them to your agent's system-prompt flag. Only the `KEWBENCH_*` names are exported: since
0.2.3 commands written before the rename (#101) must switch from `KEWMARK_*` to them.

To report usage, write `{"input_tokens": 1234, "output_tokens": 567, "cost_usd": 0.012, "turns": 9}` to
`$KEWBENCH_USAGE_FILE`. Otherwise cost comes from contestant/provider pricing (if tokens are known).

> [!WARNING]
> A command line is readable by every user of the machine or container (`/proc/<pid>/cmdline`, `ps`),
> other agents included. `{api_key}`, or a `${VAR}` holding a secret, in `command` or `extraArgs` lands
> there. Let the agent read the key from its environment instead (`OPENAI_API_KEY`, `KEWBENCH_API_KEY`,
> or a variable you pass with `env`), which no other user can read.

Presets offered in the UI (check flags against your installed versions):

```bash
codex exec --dangerously-bypass-approvals-and-sandbox --skip-git-repo-check -m {model} - < {prompt_file}
aider --yes-always --no-git --model openai/{model} --message-file {prompt_file}   # key and URL from OPENAI_API_KEY / OPENAI_API_BASE
gemini --yolo -m {model} -p "$(cat {prompt_file})"
```

## Tool-use diagnostics

Each attempt stores how the agent used its tools (`diagnostics` on the attempt; per-contestant rates in
[SCORING.md](SCORING.md#tool-use-diagnostics-not-part-of-the-score)). They come only from the harness's own
loop or its structured event stream, never from free text, and a counter a harness cannot tell reliably
is left out rather than guessed. They never change score, pass/fail or error classification.

| counter | meaning | builtin | opencode | claude | pi | custom |
| --- | --- | --- | --- | --- | --- | --- |
| `toolCalls` | tool calls the model made (incl. invalid and unknown ones; `finish` counts) | yes | yes | yes | yes | – |
| `toolErrors` | calls whose result the harness flagged as an error | yes | yes | yes | yes | – |
| `invalidArgs` | arguments that are not valid JSON | yes | – | – | – | – |
| `unknownTools` | calls to a tool that does not exist | yes | – | – | – | – |
| `turnsWithoutTool` | model turns with no tool call | yes | – | – | – | – |
| `stoppedWithoutFinish` | the loop ended on its own (two ignored nudges or `maxTurns`) without `finish` | yes | – | – | – | – |
| `contextOverflows` | provider requests rejected because the conversation exceeded the context | yes | – | – | – | – |

Where the numbers come from:

* **builtin**: counted in its loop. `toolErrors` covers invalid JSON, unknown tools and tools that threw
  (a missing file, a path outside the repo); a shell command that exits non-zero is a normal result. A
  context overflow is an HTTP 400 or 413 whose body says `maximum context length`,
  `context_length_exceeded`, `exceeds the (available) context size / window / length` or `prompt is too
  long` (`isContextOverflow` in `src/llm/openai.ts`; a bare "context length" is not enough: "max_tokens
  must be less than the model's context length" is a bad parameter, not an overflow); it ends the attempt as an agent error, as before. A timeout
  or cancel is not counted as `stoppedWithoutFinish`.
* **opencode**: tool parts in `--format json` events with a final `state.status` of `completed` or
  `error` (one per part id). The events carry no explicit marker for invalid arguments or unknown tools,
  so those are not counted on their own.
* **claude**: `tool_use` blocks in `assistant` events (one per id) and `tool_result` blocks with
  `is_error: true`. Claude Code flags a failing shell command as an error too.
* **pi**: one `tool_execution_end` event per executed call and its `isError` flag.
* **custom**: no structured events, so no diagnostics.

The agent behavior metrics (false success claims, tests run, destructive commands) read the shell
commands and file edits from the same events in each attempt's `transcript.jsonl`
([SCORING.md](SCORING.md#agent-behavior-not-part-of-the-score)); custom harnesses have none. Only
builtin has an explicit finish signal (its `finish` tool), so false success claims are not
measurable for the other harnesses.

What counts as a tool error is each harness's own decision, so compare `toolErrors` between contestants
of the same harness only. Process harnesses report diagnostics only when their output contained JSON
events; attempts from before this feature have none.

## Thinking budget

`thinkingBudget` (tokens per model call) caps how long a reasoning model thinks, for any harness that
uses a provider. kewbench runs a small local proxy for the attempt and points the agent at it. Responses
stream through unchanged until a call has spent the budget thinking without starting its answer; then
the proxy stops that request and asks for a continuation: the same conversation plus the thinking so
far, closed with Qwen's documented stop phrase and `</think>`, sent with `continue_final_message`. The
model answers (or calls a tool) right away and the agent sees one ordinary response. It needs no server
support, so it works where vLLM's own `thinking_token_budget` does not (e.g. the V2 model runner).

* Chat completions (opencode, built-in, custom): thinking is counted exactly when the server streams
  `continuous_usage_stats` (vLLM), otherwise estimated from characters.
* Claude Code (`/v1/messages`): thinking is estimated from characters, and the continuation is sent to the
  provider's `/chat/completions` (vLLM's Anthropic endpoint ignores a prefilled reply) and converted back.
* The agent log ends with how many calls were capped. A low budget hurts steps that need real thought;
  in recorded Qwen 3.8 runs 2048 left 94.5% of calls untouched and removed about 42% of all thinking.

## Environment and secrets

Agents and check commands get the server's environment **minus** kewbench's own secrets:
`KEWBENCH_AUTH_TOKEN`, the GitHub tokens (`GITHUB_TOKEN`, `GH_TOKEN`, `GH_ENTERPRISE_TOKEN`,
`GITHUB_PERSONAL_ACCESS_TOKEN`) and every provider's `apiKeyEnv` variable. Each harness receives its
contestant's provider key through its normal channel (opencode config, `ANTHROPIC_*`, `OPENAI_*`,
`KEWBENCH_API_KEY`). Every other variable is passed through: an `ANTHROPIC_API_KEY` in `.env` reaches
every agent unless a provider names it as `apiKeyEnv`. If an agent needs another secret, pass it explicitly:

```yaml
options:
  env: { OPENAI_API_KEY: "${OPENAI_API_KEY}" }   # expanded when the agent starts, never stored
```

`${VAR}` inside contestant `options` is expanded at spawn time, so secrets are not written to the
database, the API or run snapshots. Where a value comes from depends on the option:

| Option | `${VAR}` expands from |
| --- | --- |
| `env` | The server's environment, except kewbench's own secrets (`KEWBENCH_AUTH_TOKEN` and the GitHub tokens never expand): the one way to hand an agent a variable kewbench otherwise keeps from it, such as a provider's `apiKeyEnv` |
| `command` (custom), `extraArgs` | Only the agent's own environment (the server's minus the secrets above) and the contestant's `env`. A variable that is not there stays as written, so a shell can still expand it |

So these options never give an agent a value it is not given anyway; to use a secret in a `command`,
name it in `env` first, and read it there from the environment (`"$MY_KEY"` expanded by the shell inside
the command), not as `${MY_KEY}` written into it: kewbench expands that before the command starts, which
puts the value on a command line that every user can read (see the warning under
[Custom command](#custom-command)).

With agent users the hidden checks run as the attempt's agent user too (they run the agent's code),
with the same environment rules as before plus a HOME of their own: the check commands cannot read
kewbench's own environment either ([OPERATIONS.md](OPERATIONS.md#agent-user)).

## Fairness notes

* Every attempt starts from an exported snapshot without git history, so agents cannot read the commit
  that solved the task.
* **In Docker, agents run as their own users** (`kewmark-agent-<n>`, #56,
  [OPERATIONS.md](OPERATIONS.md#agent-user)): every process an agent starts, including the built-in
  agent's tools (its file tools read and write through such a process too), can write only the
  attempt's workspace, its `tmp/` and `<attempt>/agent/` (a HOME of its own, with copies of the
  harness logins, which the agent can read as before, and the harness CLI's state). It cannot write the
  dependency templates, the git mirrors, `tasks/`, the database, kewbench's HOME and caches, or other
  attempts; its npm, pnpm, pip and Go caches are its own and start empty. It can
  still *read* what every user of the container can, `tasks/` (hidden tests, reference solutions), but
  not the git mirrors, the templates, the database or other attempts. Every running attempt has an
  agent user of its own (`kewmark-agent-<n>`, one per runner slot), so agents running at the same
  time cannot read or write each other's workspaces, and every process of an attempt's user is killed
  when it ends, also ones that left their process group, and its files in `/tmp`, `/var/tmp` and
  `/dev/shm` are deleted. The hidden checks run as the same user after the agent stopped, so the
  agent's code they run is held to the same limits.
* **Without Docker, agents run as your user** (`KEWBENCH_AGENT_USER` unset). An agent that wanders
  outside its workspace can read `tasks/` and the git mirrors and write the shared templates in
  `data/cache/templates`, kewbench's HOME and the dependency caches, which later attempts share. The
  checks get a fresh HOME of their own and a verified Go module cache, and a template that changed
  while the agent ran fails the attempt and is rebuilt (see
  [TASKS.md](TASKS.md#test-configuration-the-agent-adds)), but an agent determined to hide a change
  can. Set `runner.sandbox: bwrap` (or `KEWBENCH_SANDBOX=bwrap`) on Linux hosts with bubblewrap: every
  agent process then sees the task catalog, the kewbench data dir and the mirrors as empty directories,
  while toolchains, logins and dependency caches keep working. Publish results from the Docker
  deployment.
* Hidden tests are copied in only after the agent stops, overwriting files with the same path.
* `instructions` tune a contestant beyond its stock harness. Keep tuned and stock setups as separate
  contestants so the leaderboard shows both.
* `unchanged` checks catch agents that "fix" failing tests by editing them, and test configuration an
  agent adds (a `conftest.py` hook, a `vitest.config.*`, …) is deleted before the checks, and
  dependency directories (`.venv`, `node_modules`) are reset to the template's, so packages the agent
  installs or edits are not used by the checks (see [TASKS.md](TASKS.md#dependency-and-cache-directories)). Diffs are computed from a
  snapshot repo kept outside the workspace with a fresh index, so agent commits, `skip-worktree`,
  stale lock files or a deleted `.git` cannot hide changes; files the repo's `.gitignore` ignores are
  in the diff too, and are reset before the checks
  ([TASKS.md](TASKS.md#files-the-repos-gitignore-ignores)).
* Setup failures are recorded as **infra errors** and excluded from scores; agent crashes and timeouts count as failures.
  Retrying a run re-queues only infra errors and cancelled attempts, never results (see [Retrying a run](../README.md#retrying-a-run)).
  A model provider that stays unreachable or answers 429/5xx through every retry of the built-in agent is an
  infra error too; a 4xx caused by the request (unknown model, context too long) or a request that times out
  (often a model that keeps generating) counts against the contestant.
  A 5xx is the provider failing, not the request, so it is treated as an outage (infra), like a refused connection.
  Process harnesses (opencode, Claude Code, pi, custom) handle their own retries, so their provider errors still count as failures.
* Whatever the agent leaves in its workspace is its own doing: a workspace the diff cannot read, a deleted
  workspace directory, or a file blocking the hidden tests or the reset of a dependency directory fails the attempt. Such a failure is an infra error
  only when kewbench cannot write to its own data dir either (full disk, quota, I/O error, read-only file system).
* Run with `repeat > 1` to measure variance; the leaderboard averages repetitions per task.
