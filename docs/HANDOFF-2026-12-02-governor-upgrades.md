# Handoff — `kirby-governor-mcp` P0 / P1 / P2 Upgrades (2026-12-02)

## Completed & Pushed (`origin/main`)
1. **`678ce5f` (P0 Reliability Fixes)**:
   - Non-zero judge exit failover unless explicit `VERDICT: PASS|REJECT` line, with redact-before-slice on stdout/stderr.
   - Entry-anchored `verifyDeadlineMs` in `verify_adversarial_diff` (with `BUDGET_EXHAUSTED` non-strike handling for budget-clamped proof timeouts) + shared `rangeDeadlineMs` & per-pass `logContext` in `orchestrate_range_crew`.
   - Sentinel-wrapped, redact-before-cap (2 KB) prior-cycle `REJECT` findings injected on cycle 2+ (ignoring `REJECT`s superseded by a later `PASS`).
2. **`e5fafad` (P1 Quick Wins)**:
   - `orchestrate_range_crew` wrapped in collision-checked `<<<GOV_DIFF_*>>>` / `<<<GOV_PRIOR_*>>>` sentinels + explicit no-tools rule.
   - ReDoS-safe, Unicode-whitespace-safe symmetric markdown normalization for `VERDICT: PASS` and `BLOCKING ISSUE:` guard.
   - Safe `proof_command` allowlist expansion: `uv` (strictly `uv run <allowed-runner>` with empty-token and flag guards), `tsc`, `vitest`, `eslint`, `ruff`, and `venv/bin/{python,python3,pytest}`.
3. **`b3e9a9e` (P1 Cooldown & Telemetry)**:
   - Replaced per-call `which`/`where` subprocesses in `selectOutsideJudgeChain` with in-process `findBinaryInPath` (bare names + explicit paths + `isFile()` + POSIX `X_OK`).
   - Race-free `JudgeCooldownTracker` (2 consecutive failures -> 5m cooldown, synchronous snapshot before `await`, `judge_skip` logging, all-cooled fallback).
   - `triad_mode: "judge_logs"` in `inspect_system_telemetry` with 4 KB head+tail large-log reads, redact-before-slice notes, and unreadable-file reporting.

## Verified (`VERDICT: PASS`) & Ready to Commit
- **P2 Hygiene (`governor-p2-hygiene-v2`, `48/48` tests passing via `npm test`)**:
  - `src/server.ts`, `dist/server.js`, `dist/server.d.ts`, `tests/server.test.mjs`, `README.md`:
    - Added `BEARER_TOKEN` (`gi`, horizontal whitespace, `|` support), `DATABASE_URL_SECRET` (`postgres[ql]`, `mysql[2x]`, `mariadb`, `mongodb`, `rediss?`, `mssql`, `sqlserver`, `cockroachdb`, `clickhouse`, `+driver`, empty username, `@` in username/password, `'` in password, RFC 3986 `%2F` limit documented), `STRIPE_LIVE_KEY`, and `SENDGRID_KEY` redaction patterns.
    - Removed stale `codex` judge references from `README.md` and `src/server.ts`, updated test suite title to `v2.3.0`.
  - **Note**: `backlog/config.yml` is pre-existing modified and should stay excluded from commits.

## Next Action in Fresh Session
1. Commit (`src/server.ts`, `dist/server.js`, `dist/server.d.ts`, `tests/server.test.mjs`, `README.md`) and push P2 hygiene to `origin/main`.
2. Run `/mcp` to reload `kirby-governor-mcp` with all P0 + P1 + P2 upgrades and `KIRBY_GOVERNOR_MAX_REVIEW_CYCLES=5`.
