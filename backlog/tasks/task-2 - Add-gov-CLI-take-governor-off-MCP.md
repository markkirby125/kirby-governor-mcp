---
id: TASK-2
title: Add gov CLI, take governor off MCP
status: Done
assignee: []
created_date: '2026-12-06T23:05:23Z'
updated_date: '2026-12-07T01:29:46Z'
labels: []
dependencies: []
priority: high
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace MCP transport with a gov CLI on the existing TS (verify/contract/status/logs); drop range_crew + telemetry; zcode-first judge order; warn-only on same-family judge. Priority High: review gate flakes (reconnects, reasonix timeouts). Plan: /tmp/claude-1000/s/228608574917/scratchpad/gov-plan-v2.md. Phases P0 timing spike, P1 CLI, P2 trial, P3 cutover (needs approval), P4 rollback.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
P1 done 2026-12-07: gov CLI built, npm test 62/62, gov verify gov-cli-p1 PASS (zcode, cycle 2/3). Next: P2 real-use trial.

P2 done 2026-12-07: 6 governor-repo contracts plus Buttonwall and kuru-shield; PASS and REJECT both seen, no hangs or orphans; all three judges answered live (zcode, reasonix, claude via seeded cooldowns). Open: one unexplained proof flake (not seen again; failed proofs now log to .governor/logs).
P3 done 2026-12-07: MCP entries removed from ~/.claude.json and ~/.reasonix (config.toml, mcp-activation.json); CLAUDE.md and AGENTS.md in _docs/global-instructions and the settings.json hook text now use gov. Tag gov-cli-cutover-2026-12-07 in both repos (global-instructions commit ba19eb9). Confirmed after restart: claude mcp list shows no governor; trivial gov contract+verify PASS (zcode, 35s).
P4 rollback: (1) Restore from ~/.config/kirby-governor/backups/p3-2026-12-07/: .claude.json -> ~/.claude.json; config.toml and mcp-activation.json -> ~/.reasonix/; settings.json -> ~/.claude/settings.json; gi/CLAUDE.md, gi/AGENTS.md -> ~/AI_projects/_docs/global-instructions/ (~/.claude/CLAUDE.md is a symlink to that CLAUDE.md; do not restore GEMINI.md unless it was changed). (2) Or revert ba19eb9 in AI_projects instead of restoring the two markdown files. (3) dist/server.js is untouched, so the MCP entry works again once restored; restart Claude Code. (4) gov and the MCP server can coexist, and contracts are format-compatible, so use one transport per contract.
<!-- SECTION:NOTES:END -->
