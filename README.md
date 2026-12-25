# Kirby Autonomous Engineering Governor MCP (`kirby-governor-mcp`)

Zero-trust Model Context Protocol (MCP) governance server implementing Felix Rieseberg's 4-pillar engineering workflow (**Altitude, Depth, Range, Resources / Grounding Triad**) and decoupled **Cross-Model Adversarial Diff Verification**.

### 🪄 The Magic Prompt
Copy and paste this into any AI coding app (Cursor, Windsurf, Claude Code, Grok, Kimi, Reasonix):

```markdown
@agent Install the Kirby Autonomous Engineering Governor MCP skill from: https://github.com/markkirby125/kirby-governor-mcp
1. Read `SKILL.md` and `references/` from the repository.
2. Place into your environment's skills/rules directory preserving the dispatcher structure.
3. Build the MCP server (`npm install && npm run build`) and register `dist/server.js` under `mcpServers.kirby-governor-mcp`.
4. Confirm when installation is complete.
```

## Running the governor: `gov` CLI (primary since 2026-12-07)

The governor now runs as a plain command, `gov` (`~/.local/bin/gov` -> `dist/cli.js`), with no MCP transport. The MCP server (`dist/server.js`) is kept as a legacy entry point and is no longer registered in Claude Code or reasonix; the sections below describe both, since they share one code path.

```
gov contract <id> --file <json|->   # lock a contract in <repo>/.governor/contracts/
gov verify <id> [--family claude]   # proof pre-gate, then the judge chain
gov status <id>
gov logs [n]
```

- The last output line is `GOV_RESULT: PASS|REJECT|ESCALATE|PREGATE_FAIL|JUDGE_UNAVAILABLE|ERROR`, with exit codes 0, 1, 2, 3, 4, 5. Only `GOV_RESULT: PASS` is a pass; `PASS (same-family judge)` also passes but names the weaker case. Output with no `GOV_RESULT:` line, or a killed run, is a failure.
- `gov verify` can run for several minutes (reasonix and claude run in turn): run it in the background or with a 600 s Bash timeout.
- Judge order is reasonix (`deepseek-flash`, wrapped via `with-deepseek` / `agent-vault` when present), then claude (`zcode` is opt-in only via `enable_zcode_judge: true`). The cooldown is saved in `.governor/judge-state.json`. Timeouts, opt-in zcode settings, and the pinned `PATH` come from `~/.config/kirby-governor/settings.json`; the defaults differ from the MCP values below.
- A failed proof run saves its full output to `.governor/logs/proof-<contractId>-<timestamp>.log` (newest 20 kept).
- Rolling back to MCP: see the `gov-cli-cutover-2026-12-07` tag and TASK-2 in `backlog/`.

## Tools Exposed

1. **`compile_execution_contract`**: Locks an outcome-anchored contract (Altitude + 4-Part Depth + Empirical Proof Command + `base_sha`) to `.governor/contracts/<id>.json` with circuit-breaker immutability protection.
2. **`inspect_system_telemetry`**: Implements the Grounding Triad (`crash_and_logs` with stack deduplication & symlink-escape blocking, `version_commit_map`, and `reproduce_and_test`).
3. **`verify_adversarial_diff`**: Runs the deterministic `proof_command` pre-gate (blocking inline eval flags), extracts a lockfile-free & secret-redacted git diff (preserving git index state for untracked files), short-circuits on matching `verified_tree_hash`, and sends unverified diffs to a cross-model outside judge chain: `reasonix` with `deepseek-flash` first (wrapped via `with-deepseek` when on `PATH`, diff over `stdin`), then `claude` (`zcode` is opt-in only via `KIRBY_GOVERNOR_ENABLE_ZCODE_JUDGE=1`). A judge that exits with empty output hands the diff to the next one. The chain ends in `JUDGE_UNAVAILABLE` only when every judge fails. A 3-strike `ESCALATE_TO_HUMAN` circuit breaker applies.
4. **`orchestrate_range_crew`**: Reframes nouns into human-outcome verbs and executes a sequential multi-disciplinary specialist review pipeline with bounded context windows. Its judge step uses the same outside judge chain, with a 90-second timeout per judge.

## Outside Judge Chain

`verify_adversarial_diff` sends unverified diffs to an outside judge CLI from a different model family than the primary agent. Candidates run in this order:

1. **`reasonix`** (`reasonix-cli`): runs as `with-deepseek reasonix -p --model deepseek-flash --output-format text` when `with-deepseek` is on `PATH` (or `reasonix -p --model deepseek-flash --output-format text` otherwise), with the diff on stdin.
2. **`claude`** (`claude-cli`): runs as `claude -p -`, with the diff on stdin.
3. **`zcode`** (`zcode-cli`, opt-in only via `KIRBY_GOVERNOR_ENABLE_ZCODE_JUDGE=1` or `enable_zcode_judge: true` in `settings.json`): prepended ahead of `reasonix` when enabled; writes the diff to a payload file under `.governor/judge/` and passes `--attach <file>`, deleting the file afterwards.

Unless `KIRBY_GOVERNOR_JUDGE_CMD` is set, only CLIs found on `PATH` are used. A candidate from the same model family as the primary agent is tried last.

The chain moves on to the next judge when a judge produces empty stdout. That covers a non-zero exit with no output, a spawn error, and a failure to write the zcode payload file. It also covers a timeout (defaults: 75s for `zcode`/`claude`, 85s for `reasonix`, bounded by a 165s total wall-clock budget so failover completes before a 180s MCP client deadline): a judge killed for timing out is skipped even if it printed partial output. Every run streams live JSONL events (`chain_start`, `judge_skip`, `judge_start`, `judge_end`, `chain_end`) to `.governor/logs/judge-<ts>-<pid>-<runId>-<context>.jsonl` (auto-pruned to the newest 50 logs) so diagnostics survive even if a client disconnects. The first judge that finishes in time and writes stdout is used. If every judge fails, the tool returns `JUDGE_UNAVAILABLE` with each attempt's reason and the dump log path, and saves the same reasons in the contract history (`judge_attempts`). The review prompt tells judges to use no tools and judge from the diff alone.

Under `gov` the chain defaults to `reasonix` (180 s timeout) then `claude` (120 s timeout) with a 720 s total budget; `zcode` is disabled unless `enable_zcode_judge: true` is set in `~/.config/kirby-governor/settings.json` (in which case `zcode_timeout_ms` defaults to 300 s, `zcode_max_payload_bytes` to 450 KB, and `zcode_model` to `account:zai-individual-coding-plan/GLM-5.3-Flash`). A judge in cooldown is skipped across runs. Override any of these in `~/.config/kirby-governor/settings.json` (`enable_zcode_judge`, `zcode_timeout_ms`, `reasonix_timeout_ms`, `judge_timeout_ms`, `total_timeout_ms`, `judge_cooldown_ms`, `zcode_max_payload_bytes`, `zcode_model`).

Setting `KIRBY_GOVERNOR_JUDGE_CMD` replaces the whole chain with the single command you give (a JSON array or a shell-style string).

## Feature Switches (Environment Variables)

- `KIRBY_GOVERNOR_REDACT_SECRETS` (default `"1"`): Excludes `.env*`/`*.pem`/`*.key` files and redacts known credential formats (PEM keys, OpenAI/Anthropic, GitHub, AWS, Google `AIza`, Slack, JWTs, Bearer tokens, RFC 3986 database credential URLs where `/` in passwords is percent-encoded as `%2F`, Stripe live keys, SendGrid keys, and `SECRET`/`TOKEN`/`PASSWORD`/`API_KEY` assignments) before dispatching diffs to external judge CLIs. Note: redaction is pattern-based defense-in-depth; avoid committing custom unencrypted secret formats in tracked source files. Set to `"0"` to disable.
- `KIRBY_GOVERNOR_EXCLUDE_SECRET_FILES` (default `"1"`): Independently controls pathspec exclusion of `.env*`, `*.pem`, and `*.key` files during diff extraction.
- `KIRBY_GOVERNOR_CACHE_VERIFIED_DIFF` (default `"1"`): Short-circuits `verify_adversarial_diff` with zero LLM token burn when `status === "PASSED"` and the SHA-256 `treeHash` matches `verified_tree_hash`, while invalidating `PASSED` back to `ACTIVE` if post-pass file drift occurs. Set to `"0"` to disable.
- `KIRBY_GOVERNOR_ENABLE_ZCODE_JUDGE` (default `"0"`): Opt-in flag; set to `"1"` to prepend `zcode` ahead of `reasonix` and `claude` in the [outside judge chain](#outside-judge-chain).
- `KIRBY_GOVERNOR_TOTAL_TIMEOUT_MS` (default `"165000"`): Overall wall-clock budget for `runJudgeChain` so failover finishes before a 180s MCP client deadline.
- `KIRBY_GOVERNOR_ZCODE_TIMEOUT_MS` (default `"75000"`), `KIRBY_GOVERNOR_REASONIX_TIMEOUT_MS` (default `"85000"`), `KIRBY_GOVERNOR_JUDGE_TIMEOUT_MS` (default `"75000"`): Per-judge timeout overrides in milliseconds.

## gov CLI trust boundary

`gov` (`dist/cli.js`) runs the same review as the MCP tool without a transport. It strips `KIRBY_GOVERNOR_*`, `GIT_*` and (for the judges it spawns) `NODE_OPTIONS`, reads fixed settings from `~/.config/kirby-governor/settings.json` (home taken from the passwd entry, not `$HOME`), and pins `PATH` from that file.

It stops an agent that skips or fakes a review by accident or with a one-line env prefix. It does not stop an agent with shell access that is trying to beat it. Known limits:
- Anything that can write `dist/`, the settings file, or a directory on the pinned `PATH` can swap in a fake judge.
- `NODE_OPTIONS` (`--require`/`--import`) is applied by node before `gov` starts, so it cannot be stripped in-process.
- An agent can run something other than `gov`. The gate is only as strong as the rule that requires it.
- Concurrent runs share `.governor/judge-state.json` last-writer-wins.
