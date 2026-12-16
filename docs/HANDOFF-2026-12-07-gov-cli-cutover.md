# Handoff 2026-12-07: governor moved from MCP to the `gov` CLI

## State
- Cutover finished. TASK-2 is Done. `gov` (`~/.local/bin/gov` -> `dist/cli.js`) is the review gate; the MCP server code stays as legacy.
- This repo: `main` level with `origin/main` at `b9fc9f6` before this file was written. Tag `gov-cli-cutover-2026-12-07` pushed.
- `AI_projects`: `cb0473b` (GEMINI.md) pushed; earlier `ba19eb9` (CLAUDE.md, AGENTS.md). `docs/TASKS.md` is uncommitted and was left alone on purpose.
- Governor MCP entries removed from Claude Code, Reasonix, Antigravity, OpenCode and ZCode configs. All seven files checked had zero matches, and no `gov` processes were running.
- `gov` instructions added to Claude Code, Codex, OpenCode (`~/.config/opencode/AGENTS.md`, outside git) and Antigravity (`GEMINI.md`).

## Open
- Antigravity CLI confirmed clean after restart. Desktop app, OpenCode and ZCode not yet checked after a restart.
- ZCode and Reasonix have no `gov` instruction: their instruction file locations were not found.
- Stale tool-schema cache remains in `~/.gemini/antigravity-cli/mcp/kirby-governor-mcp/`.
- One proof flake during the real-use trial is unexplained (it predates proof logging). Failed proofs now save to `.governor/logs/proof-*.log`.
- The Claude judge's timeouts in the old MCP logs are also unexplained.

## Rollback
- Steps are in `backlog/tasks/task-2 - Add-gov-CLI-take-governor-off-MCP.md`.
- Backups: `~/.config/kirby-governor/backups/p3-2026-12-07/` (other apps under `other-apps/`).
- ai-memory page: `decisions/gov-cli-replaces-governor-mcp.md`.

## Using `gov`
- `gov contract <id> --file -`, then `gov verify <id>` in the background or with a 600 s timeout. Only `GOV_RESULT: PASS` passes. See README.
