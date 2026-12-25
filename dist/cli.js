#!/usr/bin/env node
// gov: runs the governor's tool handlers directly, with no MCP transport.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
const EXIT = { PASS: 0, REJECT: 1, ESCALATE: 2, PREGATE_FAIL: 3, JUDGE_UNAVAILABLE: 4, ERROR: 5 };
function finish(result, note = "") {
    console.log(`GOV_RESULT: ${result}${note ? ` (${note})` : ""}`);
    process.exitCode = result === "OK" ? 0 : EXIT[result];
}
// Strip what an agent could prefix to fake or weaken the gate, for this process and the judges it spawns.
// NODE_OPTIONS is removed for the children only: node already applied it to this process at startup.
// shortcut: an agent that can edit dist/, the settings file or PATH binaries, or preload code into node, can still
// weaken the gate; that needs OS-level protection (see README "gov CLI trust boundary").
for (const key of Object.keys(process.env)) {
    if (key.startsWith("KIRBY_GOVERNOR_") || key.startsWith("GIT_") || key === "NODE_OPTIONS")
        delete process.env[key];
}
/** The passwd home, not $HOME: an env prefix must not redirect the settings file. */
function trustedHome() {
    return os.userInfo().homedir;
}
const SETTINGS = {
    zcode_timeout_ms: { env: "KIRBY_GOVERNOR_ZCODE_TIMEOUT_MS", type: "number", fallback: 300_000 },
    reasonix_timeout_ms: { env: "KIRBY_GOVERNOR_REASONIX_TIMEOUT_MS", type: "number", fallback: 180_000 },
    judge_timeout_ms: { env: "KIRBY_GOVERNOR_JUDGE_TIMEOUT_MS", type: "number", fallback: 120_000 },
    total_timeout_ms: { env: "KIRBY_GOVERNOR_TOTAL_TIMEOUT_MS", type: "number", fallback: 720_000 },
    judge_cooldown_ms: { env: "KIRBY_GOVERNOR_JUDGE_COOLDOWN_MS", type: "number", fallback: 300_000 },
    zcode_max_payload_bytes: { env: "KIRBY_GOVERNOR_ZCODE_MAX_PAYLOAD_BYTES", type: "number", fallback: 450_000 },
    zcode_model: { env: "KIRBY_GOVERNOR_ZCODE_MODEL", type: "string", fallback: "account:zai-individual-coding-plan/GLM-5.3-Flash" }
};
function applySettings() {
    let user = {};
    try {
        user = JSON.parse(readFileSync(path.join(trustedHome(), ".config", "kirby-governor", "settings.json"), "utf8"));
    }
    catch {
        // No settings file: defaults apply.
    }
    for (const [key, def] of Object.entries(SETTINGS)) {
        const v = user[key];
        const ok = typeof v === def.type && (def.type === "string" ? v.length > 0 : Number.isFinite(v));
        process.env[def.env] = String(ok ? v : def.fallback);
    }
    process.env.KIRBY_GOVERNOR_ENABLE_ZCODE_JUDGE = user.enable_zcode_judge === true ? "1" : "0";
    process.env.HOME = trustedHome();
    // Pin PATH so a `PATH=/tmp/shims:$PATH gov verify` prefix cannot swap in a fake judge or git.
    // shortcut: the pinned dirs are still user-writable; real isolation needs OS permissions.
    const pinned = typeof user.path === "string" && user.path.length > 0 ? user.path : defaultPath();
    process.env.PATH = pinned;
}
function defaultPath() {
    return [path.dirname(process.execPath), path.join(trustedHome(), ".local", "bin"), path.join(trustedHome(), ".bun", "bin"), path.join(trustedHome(), ".cargo", "bin"), "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(":");
}
function textOf(result) {
    return (result.content ?? []).map((c) => c.text ?? "").join("\n");
}
async function main() {
    const [cmd, ...rest] = process.argv.slice(2);
    const usage = "usage: gov contract <id> --file <json|->  |  gov verify <id> [--family claude]  |  gov status <id>  |  gov logs [n]";
    if (!cmd || !["contract", "verify", "status", "logs"].includes(cmd)) {
        console.error(usage);
        return finish("ERROR", "usage");
    }
    applySettings();
    let root;
    try {
        root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    }
    catch {
        console.error("gov must run inside a git repository.");
        return finish("ERROR", "not a git repository");
    }
    process.env.KIRBY_GOVERNOR_REPO_ROOT = root;
    const mod = await import("./server.js");
    const gov = new mod.KirbyGovernorServer({ persistJudgeState: true });
    await gov.sweepOrphans();
    const onSignal = (name, code) => () => {
        mod.killActiveChildren();
        mod.removeActiveTempPaths();
        gov.releaseActiveLocksSync();
        console.log(`GOV_RESULT: ERROR (interrupted by ${name})`);
        process.exit(code);
    };
    process.on("SIGINT", onSignal("SIGINT", 130));
    process.on("SIGTERM", onSignal("SIGTERM", 143));
    process.on("SIGHUP", onSignal("SIGHUP", 129));
    const id = rest[0];
    if (cmd === "logs") {
        const r = await gov.callTool("inspect_system_telemetry", { triad_mode: "judge_logs", target_path_or_ref: id ?? "10" });
        console.log(textOf(r));
        return finish(r.isError ? "ERROR" : "OK");
    }
    if (!id) {
        console.error(usage);
        return finish("ERROR", "missing contract id");
    }
    if (cmd === "status") {
        try {
            console.log(JSON.stringify(await gov.getContract(id), null, 2));
            return finish("OK");
        }
        catch (e) {
            console.error(e instanceof Error ? e.message : String(e));
            return finish("ERROR");
        }
    }
    if (cmd === "contract") {
        const fi = rest.indexOf("--file");
        const file = fi >= 0 ? rest[fi + 1] : undefined;
        if (!file) {
            console.error("gov contract needs --file <path|->");
            return finish("ERROR", "missing --file");
        }
        let input;
        try {
            input = JSON.parse(readFileSync(file === "-" ? 0 : file, "utf8"));
        }
        catch (e) {
            console.error(`Cannot read contract JSON: ${e instanceof Error ? e.message : String(e)}`);
            return finish("ERROR", "bad contract file");
        }
        if (input.contract_id !== id) {
            console.error(`contract_id in the file ('${String(input.contract_id)}') does not match '${id}'.`);
            return finish("ERROR", "contract_id mismatch");
        }
        try {
            const r = await gov.callTool("compile_execution_contract", input);
            console.log(textOf(r));
            return finish(r.isError ? "ERROR" : "OK");
        }
        catch (e) {
            console.error(e instanceof Error ? e.message : String(e));
            return finish("ERROR", "invalid contract");
        }
    }
    // verify
    const fam = rest.indexOf("--family");
    const family = fam >= 0 ? rest[fam + 1] : "claude";
    try {
        const r = await gov.callTool("verify_adversarial_diff", { contract_id: id, primary_agent_family: family });
        console.log(textOf(r));
        // Fail closed: anything without a known tag is an ERROR, never a PASS.
        const tag = r._meta?.gov_result;
        if (tag && Object.hasOwn(EXIT, tag))
            return finish(tag, tag === "PASS" && r._meta?.same_family ? "same-family judge" : "");
        return finish("ERROR");
    }
    catch (e) {
        console.error(e instanceof Error ? e.message : String(e));
        return finish("ERROR", "invalid arguments");
    }
}
main().catch((e) => {
    console.error(e instanceof Error ? e.stack : String(e));
    finish("ERROR", "unexpected failure");
});
