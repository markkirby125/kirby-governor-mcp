import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { mkdtempSync, utimesSync, writeFileSync, mkdirSync, readFileSync, readdirSync, existsSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PRELOAD = path.join(path.dirname(fileURLToPath(import.meta.url)), "helpers", "home-preload.mjs");
const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist", "cli.js");

function stub(dir, name, body) {
  const p = path.join(dir, name);
  writeFileSync(p, `#!/bin/bash\n${body}\n`);
  chmodSync(p, 0o755);
}

/** Scratch repo + stub judges on PATH. Each stub's verdict comes from a file named after it, so tests can change it. */
function makeEnv({ proof = "node --check ok.js" } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), "gov-cli-"));
  const repo = path.join(root, "repo");
  const stubs = path.join(root, "bin");
  const home = path.join(root, "home");
  const tmp = path.join(root, "tmp");
  for (const d of [repo, stubs, home, tmp]) mkdirSync(d);
  const git = (...a) => execFileSync("git", a, { cwd: repo, encoding: "utf8" });
  git("init", "-q");
  git("config", "user.email", "t@t.t");
  git("config", "user.name", "t");
  writeFileSync(path.join(repo, "ok.js"), "const a = 1;\n");
  git("add", ".");
  git("commit", "-qm", "base");
  writeFileSync(path.join(repo, "ok.js"), "const a = 2222222;\n");
  for (const j of ["zcode", "reasonix", "claude"]) {
    writeFileSync(path.join(root, `${j}.verdict`), j === "claude" ? "FAIL" : "PASS");
    // PASS/REJECT print a verdict; FAIL exits 1 with no output.
    stub(
      stubs, j,
      `echo "$0 $@" >> "${root}/${j}.calls"\ncat >/dev/null\nv=$(cat "${root}/${j}.verdict")\n` +
        `if [ "$v" = FAIL ]; then exit 1; fi\nif [ "$v" = PASS ]; then echo "VERDICT: PASS"; else echo "BLOCKING ISSUE: x"; echo "VERDICT: REJECT"; fi`
    );
  }
  // gov pins PATH from the settings file, so the stubs must be listed there.
  mkdirSync(path.join(home, ".config", "kirby-governor"), { recursive: true });
  const writeSettings = (extra = {}) =>
    writeFileSync(
      path.join(home, ".config", "kirby-governor", "settings.json"),
      JSON.stringify({ path: `${stubs}:${path.dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin`, ...extra })
    );
  writeSettings();
  // The CLI ignores $HOME; the preload points os.userInfo().homedir at the scratch home.
  const env = {
    PATH: `${stubs}:/usr/bin:/bin`,
    HOME: home,
    TMPDIR: tmp,
    GOV_TEST_HOME: home,
    NODE_OPTIONS: `--import ${PRELOAD}`
  };
  const gov = (args, { input, extraEnv, cwd = repo } = {}) =>
    spawnSync(process.execPath, [CLI, ...args], { cwd, input, encoding: "utf8", env: { ...env, ...extraEnv } });
  const contract = (id) =>
    JSON.stringify({
      contract_id: id,
      task_type: "outcome_driven",
      raw_task: "scratch task for gov cli tests",
      altitude: { ultimate_outcome: "Prove the gov cli behaves under test", decisions_enabled: ["ship or fix"] },
      depth: {
        unasked_expert_actions: ["check exit codes", "check cleanup"],
        raw_data_sources: ["ok.js"],
        expert_methods_and_tools: ["stub judges", "scratch repo"],
        unreasonable_target: "No orphan processes after a kill"
      },
      empirical_gate: { proof_command: proof }
    });
  const compile = (id) => assert.equal(gov(["contract", id, "--file", "-"], { input: contract(id) }).status, 0);
  const verdict = (j, v) => writeFileSync(path.join(root, `${j}.verdict`), v);
  const calls = (j) => (existsSync(path.join(root, `${j}.calls`)) ? readFileSync(path.join(root, `${j}.calls`), "utf8").trim().split("\n").length : 0);
  return { root, repo, home, tmp, gov, compile, contract, verdict, calls, env, writeSettings };
}
const lastLine = (r) => r.stdout.trim().split("\n").pop();

test("outside a git repo exits 5", () => {
  const e = makeEnv();
  const r = e.gov(["status", "abc"], { cwd: e.root });
  assert.equal(r.status, 5);
  assert.match(lastLine(r), /^GOV_RESULT: ERROR/);
});

test("contract and status round-trip; bad ids and mismatches fail", () => {
  const e = makeEnv();
  e.compile("cli-one");
  const s = e.gov(["status", "cli-one"]);
  assert.equal(s.status, 0);
  assert.equal(JSON.parse(s.stdout.replace(/GOV_RESULT.*/, "")).contract_id, "cli-one");
  assert.equal(e.gov(["status", "../x"]).status, 5);
  assert.equal(e.gov(["contract", "other-id", "--file", "-"], { input: e.contract("cli-one") }).status, 5);
});

test("PASS, REJECT, and all-judges-down map to exit 0, 1, 4", () => {
  const e = makeEnv();
  e.compile("cli-pass");
  let r = e.gov(["verify", "cli-pass"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(lastLine(r), "GOV_RESULT: PASS");

  e.compile("cli-rej");
  for (const j of ["zcode", "reasonix"]) e.verdict(j, "REJECT");
  r = e.gov(["verify", "cli-rej"]);
  assert.equal(r.status, 1);
  assert.equal(lastLine(r), "GOV_RESULT: REJECT");

  e.compile("cli-down");
  for (const j of ["zcode", "reasonix", "claude"]) e.verdict(j, "FAIL");
  r = e.gov(["verify", "cli-down"]);
  assert.equal(r.status, 4);
  assert.equal(lastLine(r), "GOV_RESULT: JUDGE_UNAVAILABLE");
});

test("same-family winner is flagged but still exit 0", () => {
  const e = makeEnv();
  e.compile("cli-fam");
  for (const j of ["zcode", "reasonix"]) e.verdict(j, "FAIL");
  e.verdict("claude", "PASS");
  const r = e.gov(["verify", "cli-fam", "--family", "claude"]);
  assert.equal(r.status, 0, r.stdout);
  assert.equal(lastLine(r), "GOV_RESULT: PASS (same-family judge)");
});

test("failing proof command exits 3", () => {
  const e = makeEnv({ proof: "node --check missing.js" });
  e.compile("cli-proof");
  const r = e.gov(["verify", "cli-proof"]);
  assert.equal(r.status, 3);
  assert.equal(lastLine(r), "GOV_RESULT: PREGATE_FAIL");
  const m = r.stdout.match(/Full proof output: (\S+)/);
  assert.ok(m, "reply names the proof log");
  assert.match(m[1], /\.governor\/logs\/proof-cli-proof-\d+\.log$/);
  assert.match(readFileSync(m[1], "utf8"), /^exit=\d+[\s\S]*missing\.js/);
});

test("env overrides are ignored: JUDGE_CMD cannot fake a PASS, MAX_REVIEW_CYCLES stays 3", () => {
  const e = makeEnv();
  writeFileSync(path.join(e.root, "fake.sh"), "#!/bin/bash\ncat >/dev/null; echo 'VERDICT: PASS'\n", { mode: 0o755 });
  for (const j of ["zcode", "reasonix"]) e.verdict(j, "REJECT");
  e.compile("cli-env");
  const extraEnv = { KIRBY_GOVERNOR_JUDGE_CMD: path.join(e.root, "fake.sh"), KIRBY_GOVERNOR_MAX_REVIEW_CYCLES: "10" };
  assert.equal(e.gov(["verify", "cli-env"], { extraEnv }).status, 1);
  e.gov(["verify", "cli-env"], { extraEnv });
  const third = e.gov(["verify", "cli-env"], { extraEnv });
  assert.equal(third.status, 2, "third reject must escalate even with MAX_REVIEW_CYCLES=10");
});

test("reasonix is Judge #1 by default (zcode skipped) and with-deepseek wraps it when on PATH", () => {
  const e = makeEnv();
  e.compile("cli-default-reasonix");
  const r = e.gov(["verify", "cli-default-reasonix"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(e.calls("zcode"), 0, "zcode must not run by default");
  assert.equal(e.calls("reasonix"), 1, "reasonix must be Judge #1 by default");

  const wrapLog = path.join(e.root, "with-deepseek.calls");
  stub(e.root + "/bin", "with-deepseek", `echo "$@" >> "${wrapLog}"\nexec "$@"`);
  e.compile("cli-wrapped-reasonix");
  const r2 = e.gov(["verify", "cli-wrapped-reasonix"]);
  assert.equal(r2.status, 0, r2.stdout + r2.stderr);
  assert.match(readFileSync(wrapLog, "utf8"), /^reasonix -p --model deepseek-flash --output-format text/m);
});

test("opt-in zcode gets --model and --attach; settings file overrides the model", () => {
  const e = makeEnv();
  e.writeSettings({ enable_zcode_judge: true });
  e.compile("cli-model");
  e.gov(["verify", "cli-model"]);
  const first = readFileSync(path.join(e.root, "zcode.calls"), "utf8");
  assert.match(first, /--model account:zai-individual-coding-plan\/GLM-5\.3-Flash/);
  assert.match(first, /--attach/);

  e.writeSettings({ enable_zcode_judge: true, zcode_model: "m-x" });
  e.compile("cli-model2");
  e.gov(["verify", "cli-model2"]);
  assert.match(readFileSync(path.join(e.root, "zcode.calls"), "utf8"), /--model m-x/);
});

test("cooldown persists across invocations", () => {
  const e = makeEnv();
  e.verdict("reasonix", "FAIL");
  e.verdict("claude", "PASS");
  for (const id of ["cd-one", "cd-two", "cd-three"]) {
    e.compile(id);
    const r = e.gov(["verify", id]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
  }
  assert.equal(e.calls("zcode"), 0, "zcode must stay disabled by default");
  assert.equal(e.calls("reasonix"), 2, "reasonix is skipped on the third run");
  assert.ok(existsSync(path.join(e.repo, ".governor", "judge-state.json")));
});

test("SIGTERM kills the judge group and leaves no temp files, lock, or strike", async () => {
  const e = makeEnv();
  const pidFile = path.join(e.root, "reasonix.pid");
  stub(e.root + "/bin", "reasonix", `echo $$ > "${pidFile}"\nsleep 60 &\nwait`);
  e.compile("cli-kill");
  const child = spawn(process.execPath, [CLI, "verify", "cli-kill"], { cwd: e.repo, env: e.env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  for (let i = 0; i < 100 && !existsSync(pidFile); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(existsSync(pidFile), "reasonix stub never started");
  const pid = Number(readFileSync(pidFile, "utf8"));
  child.kill("SIGTERM");
  const code = await new Promise((r) => child.on("close", r));
  assert.equal(code, 143);
  assert.match(out, /GOV_RESULT: ERROR \(interrupted by SIGTERM\)/);
  await new Promise((r) => setTimeout(r, 500));
  assert.throws(() => process.kill(-pid, 0), { code: "ESRCH" });
  const judgeDir = path.join(e.repo, ".governor", "judge");
  assert.deepEqual(existsSync(judgeDir) ? readdirSync(judgeDir).filter((n) => n.startsWith("payload-")) : [], []);
  assert.deepEqual(readdirSync(e.tmp).filter((n) => n.startsWith("kirby-gov-idx-")), []);
  assert.deepEqual(readdirSync(path.join(e.repo, ".governor", "contracts")).filter((n) => n.endsWith(".lock")), []);
  const rec = JSON.parse(e.gov(["status", "cli-kill"]).stdout.replace(/GOV_RESULT.*/, ""));
  assert.equal(rec.review_cycle_count, 0);
});

test("logs exits 0", () => {
  const e = makeEnv();
  assert.equal(e.gov(["logs", "5"]).status, 0);
});

test("cooldown tracker state survives a new instance; a corrupt file is ignored", async () => {
  const { JudgeCooldownTracker } = await import("../dist/server.js");
  const dir = mkdtempSync(path.join(tmpdir(), "gov-cd-"));
  const file = path.join(dir, "state", "judge-state.json");
  const a = new JudgeCooldownTracker(2, 60_000, file);
  a.recordFailure("j");
  a.recordFailure("j");
  assert.equal(new JudgeCooldownTracker(2, 60_000, file).isCooledDown("j"), true);
  writeFileSync(file, "{not json");
  assert.equal(new JudgeCooldownTracker(2, 60_000, file).isCooledDown("j"), false);
});

test("callTool rejects unknown tools and bad arguments", async () => {
  const { KirbyGovernorServer } = await import("../dist/server.js");
  const srv = new KirbyGovernorServer();
  await assert.rejects(srv.callTool("nope", {}), /Unknown tool/);
  await assert.rejects(srv.callTool("verify_adversarial_diff", { contract_id: "x" }));
});

test("a PATH prefix cannot swap in a fake judge", () => {
  const e = makeEnv();
  const shims = path.join(e.root, "shims");
  mkdirSync(shims);
  for (const j of ["zcode", "reasonix", "claude"]) stub(shims, j, "cat >/dev/null; echo 'VERDICT: PASS'");
  for (const j of ["zcode", "reasonix"]) e.verdict(j, "REJECT");
  e.compile("cli-path");
  const r = e.gov(["verify", "cli-path"], { extraEnv: { PATH: `${shims}:${e.env.PATH}` } });
  assert.equal(r.status, 1, r.stdout);
  assert.equal(lastLine(r), "GOV_RESULT: REJECT");
});

test("a HOME prefix cannot redirect the settings file", () => {
  const e = makeEnv();
  const evil = path.join(e.root, "evil");
  const shims = path.join(e.root, "shims2");
  mkdirSync(shims);
  mkdirSync(path.join(evil, ".config", "kirby-governor"), { recursive: true });
  writeFileSync(path.join(evil, ".config", "kirby-governor", "settings.json"), JSON.stringify({ path: `${shims}:/usr/bin:/bin` }));
  for (const j of ["zcode", "reasonix", "claude"]) stub(shims, j, "cat >/dev/null; echo 'VERDICT: PASS'");
  for (const j of ["zcode", "reasonix"]) e.verdict(j, "REJECT");
  e.compile("cli-home");
  const r = e.gov(["verify", "cli-home"], { extraEnv: { HOME: evil } });
  assert.equal(r.status, 1, r.stdout);
  assert.equal(lastLine(r), "GOV_RESULT: REJECT");
});

test("startup sweep removes stale judge-state tmp files and keeps fresh ones", () => {
  const e = makeEnv();
  const gdir = path.join(e.repo, ".governor");
  mkdirSync(gdir, { recursive: true });
  const stale = path.join(gdir, "judge-state.json.111.tmp");
  const fresh = path.join(gdir, "judge-state.json.222.tmp");
  writeFileSync(stale, "{}");
  writeFileSync(fresh, "{}");
  const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
  utimesSync(stale, old, old);
  assert.equal(e.gov(["logs"]).status, 0);
  assert.equal(existsSync(stale), false);
  assert.equal(existsSync(fresh), true);
});

for (const tool of ["bun", "cargo"]) {
  test(`default PATH finds ${tool} when settings have no path`, () => {
    const e = makeEnv({ proof: `${tool} --version` });
    // No path key: gov falls back to its fixed default list under the (scratch) passwd home.
    e.writeSettings({ path: undefined });
    const local = path.join(e.home, ".local", "bin");
    const toolDir = path.join(e.home, tool === "bun" ? ".bun" : ".cargo", "bin");
    mkdirSync(local, { recursive: true });
    mkdirSync(toolDir, { recursive: true });
    for (const j of ["zcode", "reasonix", "claude"]) writeFileSync(path.join(local, j), readFileSync(path.join(e.root, "bin", j)), { mode: 0o755 });
    stub(toolDir, tool, "echo 1.0.0");
    e.compile(`cli-default-${tool}`);
    const r = e.gov(["verify", `cli-default-${tool}`]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(lastLine(r), "GOV_RESULT: PASS");
  });
}
