#!/usr/bin/env node
import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
export declare const MAX_DIFF_BYTES: number;
declare const AGENT_FAMILIES: readonly ["claude", "codex", "gemini", "zcode", "grok", "other"];
export type AgentFamily = (typeof AGENT_FAMILIES)[number];
/**
 * Checks whether any proof_command argument attempts inline code execution or module preloading,
 * including equals-attached forms (--eval=..., -e=..., --require=...) without over-blocking legitimate
 * flags like 'go test -race', 'go test -run', 'pytest -ra', or 'node --check'.
 */
export declare function findBlockedProofArg(proofArgs: string[], proofCmd?: string): string | undefined;
/**
 * Returns what to spawn for a proof_command binary, or undefined if it is not allowed.
 * Bare runner names pass through. The three repo-local venv names resolve to an absolute path under
 * repoRoot, and only if that file exists.
 */
export declare function resolveProofBinary(proofCmd: string | undefined, repoRoot: string): string | undefined;
/**
 * Redacts high-entropy credentials, tokens, and private keys before diffs or contracts are persisted/dispatched.
 * Reversible switches:
 * - KIRBY_GOVERNOR_REDACT_SECRETS=0 disables inline regex redaction (and file exclusion unless KIRBY_GOVERNOR_EXCLUDE_SECRET_FILES=1).
 */
export declare function redactDiffSecrets(rawText: string): {
    sanitizedDiff: string;
    redactedCount: number;
};
/**
 * Minimal quote-aware tokenizer for proof_command strings.
 */
export declare function tokenizeCommand(commandStr: string): string[];
export declare const ContractRecordSchema: z.ZodObject<{
    contract_id: z.ZodString;
    created_at: z.ZodString;
    base_sha: z.ZodString;
    repo_root: z.ZodOptional<z.ZodString>;
    task_type: z.ZodEnum<{
        outcome_driven: "outcome_driven";
        creative_exploratory: "creative_exploratory";
    }>;
    raw_task: z.ZodString;
    altitude: z.ZodObject<{
        ultimate_outcome: z.ZodString;
        decisions_enabled: z.ZodArray<z.ZodString>;
    }, z.core.$strip>;
    depth: z.ZodObject<{
        unasked_expert_actions: z.ZodArray<z.ZodString>;
        raw_data_sources: z.ZodArray<z.ZodString>;
        expert_methods_and_tools: z.ZodArray<z.ZodString>;
        unreasonable_target: z.ZodString;
    }, z.core.$strip>;
    empirical_gate: z.ZodObject<{
        proof_command: z.ZodString;
    }, z.core.$strip>;
    review_cycle_count: z.ZodNumber;
    pregate_failure_count: z.ZodDefault<z.ZodOptional<z.ZodNumber>>;
    status: z.ZodEnum<{
        ACTIVE: "ACTIVE";
        PASSED: "PASSED";
        ESCALATED: "ESCALATED";
    }>;
    verified_tree_hash: z.ZodOptional<z.ZodString>;
    history: z.ZodArray<z.ZodObject<{
        cycle: z.ZodNumber;
        timestamp: z.ZodString;
        judge_cli: z.ZodString;
        judge_skipped: z.ZodOptional<z.ZodString>;
        judge_attempts: z.ZodOptional<z.ZodString>;
        judge_review: z.ZodOptional<z.ZodString>;
        verdict: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type ContractRecord = z.infer<typeof ContractRecordSchema>;
/** Appends a history entry and drops the oldest past the schema's cap, so a saved contract always reloads. */
export declare function pushHistory(contract: ContractRecord, entry: ContractRecord["history"][number]): void;
/** Builds a history entry with the skipped and attempt lists capped to the schema limits, so a saved contract always reloads. */
export declare function judgeHistoryEntry(e: {
    cycle: number;
    judge_cli: string;
    verdict: string;
    skipped: string[];
    attempts: string[];
    review?: string;
}): ContractRecord["history"][number];
export interface ExecResult {
    exitCode: number;
    stdout: string;
    stderr: string;
    stdoutTruncated: boolean;
    stdoutSha256: string;
}
export declare function killActiveChildren(): void;
export declare function removeActiveTempPaths(): void;
export declare function runCommandSafe(command: string, args: string[], options?: {
    stdinData?: string;
    timeoutMs?: number;
    cwd?: string;
    extraEnv?: Record<string, string>;
    scrubGovernorEnv?: boolean;
}): Promise<ExecResult>;
/**
 * Ensures requested file paths stay strictly inside REPO_ROOT (including null-byte and ancestor symlink resolution).
 */
export declare function resolveSafeRepoPath(relativePath: string): string;
/**
 * Resolves a compile-time repo_path to the realpath of a git top-level directory (subdirectories of a repo are rejected).
 */
export declare function resolveGitTopLevel(repoPath: string): Promise<string>;
/**
 * Deduplicates repetitive stack trace frames while preserving the leading exception header line.
 */
export declare function deduplicateStackFrames(rawLog: string, maxLines?: number): string;
export interface JudgeCandidate {
    family: string;
    name: string;
    cmd: string;
    args: string[];
    /** "attach": payload is written to a file and passed via --attach (zcode -p ignores stdin). "stdin": payload goes to stdin. */
    deliver: "stdin" | "attach";
    /** Overrides the chain's timeout for this judge. zcode runs its own review pass and can exceed the 120 s default. */
    timeoutMs?: number;
    sameFamilyFallback: boolean;
}
/** An accepted judge carries its result; a rejected one carries the reason the chain records. */
export type JudgeAttemptOutcome = {
    ok: true;
    res: ExecResult;
} | {
    ok: false;
    reason: string;
};
export declare function normalizeVerdictLine(line: string): string;
export declare function isPassingVerdict(output: string): boolean;
/**
 * Decides whether one finished judge run counts. A timeout is rejected even with partial stdout,
 * because a killed judge may have printed a truncated answer. Non-zero exits are rejected unless
 * stdout explicitly ends with a VERDICT line, so CLI/rate-limit errors fail over instead of burning a cycle.
 */
export declare function classifyJudgeResult(judge: JudgeCandidate, res: ExecResult): JudgeAttemptOutcome;
/**
 * Builds a capped, secret-redacted remediation section from the most recent prior REJECT
 * review (ignoring REJECTs superseded by a later PASS) wrapped in untrusted-data sentinels
 * so cycle 2+ judges verify previously reported issues without trusting quoted diff text.
 */
export declare function buildPriorFindingsSection(history: ContractRecord["history"], startSentinel?: string, endSentinel?: string): string[];
/** Whole-call wall-clock budget; the MCP default fits its 180 s client deadline, the CLI raises it through the env. */
export declare function totalBudgetMsFromEnv(): number;
export declare function parsePositiveMs(envName: string, fallbackMs: number, minMs?: number, maxMs?: number): number;
export declare class JudgeCooldownTracker {
    private readonly statePath?;
    private readonly state;
    private readonly threshold;
    private readonly cooldownMs;
    constructor(threshold?: number, cooldownMs?: number, statePath?: string | undefined);
    private load;
    private persist;
    isCooledDown(judgeName: string, nowMs?: number): boolean;
    recordSuccess(judgeName: string): void;
    recordFailure(judgeName: string, nowMs?: number): void;
}
export declare function summarizeJudgeLogs(logsDir: string, limit?: number, filter?: string): Promise<string>;
/** A tool result plus an optional CLI-only tag that the MCP wrapper strips before the SDK sees it. */
export type GovResult = CallToolResult & {
    _meta?: {
        gov_result?: string;
        same_family?: boolean;
    };
};
export declare class KirbyGovernorServer {
    private server;
    private readonly judgeCooldown;
    private readonly toolHandlers;
    private activeLocks;
    private lockHeartbeats;
    private indexMutex;
    /** persistJudgeState is CLI-only: MCP keeps the cooldown in memory so shared-repo test servers stay independent. */
    constructor(options?: {
        persistJudgeState?: boolean;
    });
    private acquireContractLock;
    private releaseContractLock;
    private pruneOldContracts;
    private saveContractAtomically;
    /** Sanitized contract record for the CLI `status` command. */
    getContract(contractId: string): Promise<ContractRecord>;
    /** Synchronous so a signal handler can run it before the process exits. */
    releaseActiveLocksSync(): void;
    /** Startup sweep: old contracts plus judge payloads and temp index dirs left by a killed run. */
    sweepOrphans(): Promise<void>;
    private defineTool;
    /** Runs a registered tool without the MCP transport (used by the CLI). */
    callTool(name: string, args: unknown): Promise<GovResult>;
    private loadContract;
    /**
     * Checks whether an executable exists in PATH without spawning a subprocess.
     */
    private findBinaryInPath;
    /**
     * Builds the ordered judge chain: reasonix (deepseek-flash, wrapped via with-deepseek when available) first, then claude.
     * Candidates from a DIFFERENT model family than the primary agent come before same-family ones [08:01].
     * Opt-in switch: set KIRBY_GOVERNOR_ENABLE_ZCODE_JUDGE=1 to prepend zcode-cli.
     */
    private selectOutsideJudgeChain;
    /**
     * Runs the judge chain in order and returns the first candidate that produces stdout.
     * A candidate fails on spawn error, timeout (even with partial stdout), or non-zero exit with empty stdout; the next one is tried.
     */
    private runJudgeChain;
    /**
     * Captures tracked, staged, and untracked changes against base_sha using a throwaway GIT_INDEX_FILE
     * inside an isolated 0o700 mkdtemp directory so the user's real .git/index is NEVER mutated or locked.
     */
    private extractCleanDiff;
    private registerTools;
    start(): Promise<void>;
}
export {};
