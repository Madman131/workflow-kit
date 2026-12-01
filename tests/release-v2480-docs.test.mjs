// v2.48.0 KIT-TMP-CLEANUP: the version, the release note, the kit's own wiring, the three lessons at
// the place each is read, and the held budgets. Behaviour is pinned in kit-test-tmp, check-temp-paths,
// worktree-lane-guard and model-ids tests.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const flat = (p) => read(p).replace(/\s+/g, " ");
const words = (p) => read(p).split(/\s+/).filter(Boolean).length;
// R3 (Codex C4): a pinned shell may IGNORE SHELLOPTS (dash does, and a macOS host can select dash for /bin/sh). Probe it at test time: the shell must
// show `e` in `$-` when SHELLOPTS=errexit is exported, or the errexit control that needs it is skipped with a printed reason.
// The shell the fixture runs npm scripts with. KIT_CANARY_SHELL overrides it only to show the skip path (for example /bin/dash).
const PINNED_SHELL = process.env.KIT_CANARY_SHELL || "/bin/sh";
export function honoursShelloptsErrexit(shell) {
  const r = spawnSync(shell, ["-c", "case $- in *e*) echo honours;; esac"], { encoding: "utf8", env: { ...process.env, SHELLOPTS: "errexit" } });
  return r.status === 0 && r.stdout.trim() === "honours";
}
export function errexitControlPlan(shell) {
  return honoursShelloptsErrexit(shell) ? { run: true, reason: "" }
    : { run: false, reason: `${shell} ignores SHELLOPTS=errexit, so the pre-D-378 canary cannot be shown failing under it` };
}
const note = () => { const r = flat("README.md"); return r.slice(r.indexOf("## What's new in v2.48.0"), r.indexOf("## What's new in v2.47.0")); };

test("the v2.48.0 release note is still in the README (the version stamp itself moves with each release; v2.48.1 pins the current one)", () => {
  assert.match(read("README.md"), /^## What's new in v2\.48\.0 /m);
});

test("the kit's own test runs through the wrapper, the suite is test:inner, and the scan is a rung of it", () => {
  const { scripts } = JSON.parse(read("package.json"));
  assert.equal(scripts.test, 'rc=0; node scripts/kit-test-tmp.mjs -- node -e "process.exit(7)" || rc=$?; test "$rc" -eq 7 || { echo "kit-test-tmp canary FAILED: the wrapper did not pass exit status 7 through" >&2; exit 1; }; exec node scripts/kit-test-tmp.mjs -- npm run test:inner --');
  assert.ok(read("README.md").includes(`"test": ${JSON.stringify(scripts.test)},`), "the README adopter step carries the SAME line, canary included");
  // v2.49.0: `exec` hands a pid-directed SIGTERM on, on each shell layer whose last command is a single one.
  assert.equal(scripts["test:inner"], "exec node scripts/run-checks.mjs");
  assert.equal(scripts["check:temp-paths"], "node scripts/check-temp-paths.mjs");
  assert.match(read("scripts/run-checks.mjs"), /\{ name: "check-temp-paths", argv: \["scripts\/check-temp-paths\.mjs"\] \},/);
});

// D-340: the suite runs INSIDE the wrapper, so a wrapper that stops passing failures through would
// report its own tests' failures as green. The shell judges the canary, outside the wrapper. This runs
// the kit's real `test` line through npm in a throwaway package, with the wrapper intact and broken.
test("npm test FAILS when the wrapper's exit path breaks, and flags reach test:inner", () => {
  const base = mkdtempSync(path.join(os.tmpdir(), "kit-canary-"));
  try {
    const wrapper = read("scripts/kit-test-tmp.mjs");
    const passThrough = "process.exitCode = Number.isInteger(code) ? code : 1; return;";
    assert.equal(wrapper.split(passThrough).length, 2, "the exit line this test breaks is still there");
    // R2 (Codex NOTE 13): pin npm's script shell to /bin/sh, run the inner script with `exec` (as an adopter's would be), and prove errexit REALLY ran by
    // making the control able to fail: the PRE-D-378 canary line stops at exit 7 under this same setup, and passes without errexit.
    const OLD_LINE = 'node scripts/kit-test-tmp.mjs -- node -e "process.exit(7)"; test $? -eq 7 || { echo "kit-test-tmp canary FAILED: the wrapper did not pass exit status 7 through" >&2; exit 1; }; exec node scripts/kit-test-tmp.mjs -- npm run test:inner --';
    const run = (label, source, innerExit, shellopts = "", line = JSON.parse(read("package.json")).scripts.test) => {
      const dir = path.join(base, label);
      mkdirSync(path.join(dir, "scripts"), { recursive: true });
      writeFileSync(path.join(dir, "scripts", "kit-test-tmp.mjs"), source);
      writeFileSync(path.join(dir, "inner.mjs"), "console.log(`INNER ${JSON.stringify(process.argv.slice(2))}`); process.exit(Number(process.env.INNER_EXIT));\n");
      writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "canary-fixture", version: "1.0.0", scripts: { test: line, "test:inner": "exec node inner.mjs" } }));
      // npm's cache and logs stay inside the fixture.
      const env = { ...process.env, INNER_EXIT: String(innerExit), npm_config_cache: path.join(dir, ".npm"), npm_config_update_notifier: "false", npm_config_script_shell: PINNED_SHELL };
      delete env.SHELLOPTS;
      if (shellopts) env.SHELLOPTS = shellopts;   // v2.49.0: an exported errexit must not stop the canary's deliberate exit 7
      return spawnSync("npm", ["test", "--", "--flag-through"], { cwd: dir, encoding: "utf8", env });
    };
    // The control can fail: the old canary is red under errexit and green without it, on the same fixture, so the errexit cases below ran with errexit.
    const oldPlain = run("old-line-plain", wrapper, 0, "", OLD_LINE);
    assert.equal(oldPlain.status, 0, `the pre-D-378 line passes without errexit (${oldPlain.stderr})`);
    const plan = errexitControlPlan(PINNED_SHELL);
    if (plan.run) {
      const oldErrexit = run("old-line-errexit", wrapper, 0, "errexit", OLD_LINE);
      assert.equal(oldErrexit.status, 7, "the pre-D-378 line stops at the canary's exit 7 under errexit: the control can fail");
      assert.doesNotMatch(oldErrexit.stdout, /INNER/, "and the suite never ran");
    } else console.log(`SKIP errexit control: ${plan.reason}`);
    const green = run("intact-green", wrapper, 0);
    assert.equal(green.status, 0, green.stderr);
    assert.match(green.stdout, /INNER \["--flag-through"\]/, "npm test -- <flags> reaches test:inner");
    const red = run("intact-red", wrapper, 5);
    assert.equal(red.status, 5, "a red suite stays red, with its own status");
    assert.doesNotMatch(red.stderr, /canary FAILED/);
    for (const [mode, shellopts] of [["plain sh", ""], ["SHELLOPTS=errexit", "errexit"]]) {
      if (shellopts) {
        const g = run(`errexit-green`, wrapper, 0, shellopts);
        assert.equal(g.status, 0, `${mode}: the intact canary passes (${g.stderr})`);
        assert.match(g.stdout, /INNER \["--flag-through"\]/, `${mode}: npm test -- <flags> reaches test:inner`);
        const r5 = run(`errexit-red`, wrapper, 5, shellopts);
        assert.equal(r5.status, 5, `${mode}: a red suite stays red, with its own status`);
        assert.doesNotMatch(r5.stderr, /canary FAILED/, mode);
      }
      for (const [label, broken] of [["exits-zero", wrapper.replace(passThrough, "process.exitCode = 0; return;")], ["does-nothing", "\n"], ["crashes", "throw new Error('broken wrapper');\n"]]) {
        const r = run(`${shellopts ? "errexit-" : ""}${label}`, broken, 5, shellopts);
        assert.notEqual(r.status, 0, `${mode} ${label}: a broken wrapper must not read as green`);
        assert.match(r.stderr, /kit-test-tmp canary FAILED: the wrapper did not pass exit status 7 through/, `${mode} ${label}`);
        assert.doesNotMatch(r.stdout, /INNER/, `${mode} ${label}: the suite is not run on a wrapper that cannot report it`);
      }
    }
  } finally { rmSync(base, { recursive: true, force: true }); }
});

// The skip path itself: dash ignores SHELLOPTS, so the plan skips the control and the old line would NOT have returned 7 there. bash honours it.
test("the errexit control skips, with a reason, on a shell that ignores SHELLOPTS, and runs on one that honours it", () => {
  assert.equal(errexitControlPlan("/bin/bash").run, true);
  if (!existsSync("/bin/dash")) return;
  const plan = errexitControlPlan("/bin/dash");
  assert.equal(plan.run, false);
  assert.match(plan.reason, /\/bin\/dash ignores SHELLOPTS=errexit/);
  // Why the skip is right: under dash the pre-D-378 canary is green even with SHELLOPTS=errexit exported.
  const base = mkdtempSync(path.join(os.tmpdir(), "kit-canary-dash-"));
  try {
    mkdirSync(path.join(base, "scripts"), { recursive: true });
    writeFileSync(path.join(base, "scripts", "kit-test-tmp.mjs"), read("scripts/kit-test-tmp.mjs"));
    writeFileSync(path.join(base, "inner.mjs"), "console.log('INNER');\n");
    const line = 'node scripts/kit-test-tmp.mjs -- node -e "process.exit(7)"; test $? -eq 7 || { echo "kit-test-tmp canary FAILED" >&2; exit 1; }; exec node scripts/kit-test-tmp.mjs -- npm run test:inner --';
    writeFileSync(path.join(base, "package.json"), JSON.stringify({ name: "dash-fixture", version: "1.0.0", scripts: { test: line, "test:inner": "exec node inner.mjs" } }));
    const env = { ...process.env, SHELLOPTS: "errexit", npm_config_script_shell: "/bin/dash", npm_config_cache: path.join(base, ".npm"), npm_config_update_notifier: "false" };
    const r = spawnSync("npm", ["test"], { cwd: base, encoding: "utf8", env });
    assert.equal(r.status, 0, `under dash the old canary line is green even with SHELLOPTS=errexit (${r.stderr})`);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

// R3 (Codex C5): the README recipe is `scan && <old command> with exec on its last command`. Joined with `;` it is defeated: a failed scan skips only the
// step before the `;`, the last command runs, and its status is the line's. Executed here with markers, plain and (where the shell honours it) under errexit.
test("README recipe: a `;` between the scan and the old command's last step reads green after a failed scan; `&&` throughout does not", () => {
  const scan = 'node -e "process.exit(1)"';   // a FAILED temp-path scan
  const lines = { defect: `${scan} && echo LINT; exec echo UNIT`, fix: `${scan} && echo LINT && exec echo UNIT` };
  const modes = [["plain sh", ""]];
  const plan = errexitControlPlan("/bin/sh");
  if (plan.run) modes.push(["SHELLOPTS=errexit", "errexit"]); else console.log(`SKIP errexit variant: ${plan.reason}`);
  for (const [mode, shellopts] of modes) {
    const run = (cmd) => { const env = { ...process.env }; delete env.SHELLOPTS; if (shellopts) env.SHELLOPTS = shellopts; return spawnSync("/bin/sh", ["-c", cmd], { encoding: "utf8", env }); };
    const bad = run(lines.defect);
    assert.equal(bad.status, 0, `${mode}: with a ';' a failed scan still reads GREEN (the defect)`);
    assert.equal(bad.stdout.trim(), "UNIT", `${mode}: the last step ran after the failed scan, lint was skipped`);
    const good = run(lines.fix);
    assert.notEqual(good.status, 0, `${mode}: with && throughout the failed scan fails the line`);
    assert.equal(good.stdout, "", `${mode}: and nothing after the failed scan ran`);
  }
});

test("both GATES port recipes name the model file the runners read", () => {
  const g = flat("core/GATES.md");
  assert.match(g, /\(to port: copy it, `scripts\/codex-gate-guard\/claude` and `scripts\/kit-models\.json`, which it reads its default model from\)/);
  assert.match(g, /Copy `scripts\/cold-review-gemini\.sh`, `scripts\/gemini-gate-supervisor\.mjs`, `scripts\/gemini-gate-slices\.mjs`, `scripts\/kit-models\.json` \(the runner reads its model from it\), and this file together\./);
});

test("the kit's own shell scripts give mktemp a TMPDIR template", () => {
  for (const f of ["scripts/codex-gate.sh", "scripts/codex-gate-selftest.sh", "scripts/cold-review-gemini.sh", "acceptance/plant-the-bug.sh"]) {
    const calls = read(f).split("\n").filter((l) => !/^\s*#/.test(l) && /\$\((?:umask 077; )?mktemp\b/.test(l));
    assert.ok(calls.length >= 1, `${f} still creates its temp files`);
    for (const line of calls) assert.match(line, /mktemp(?: -d)? "\$\{(?:TMPDIR:-[^}]+|TMP_BASE%\/)\}\//, `${f}: ${line}`);
  }
});

test("the release note says what changed, what did not, the residuals and the adopter steps", () => {
  const n = note();
  assert.ok(n.length > 3000, "the v2.48.0 note sits above v2.47.0's");
  assert.match(n, /kit-test-tmp\.mjs -- <command>` runs a command in its own temp directory and deletes it/);
  assert.match(n, /macOS `mktemp` ignores `TMPDIR` unless given a path template/);
  assert.match(n, /There is no `mktemp` shim on PATH/);
  assert.match(n, /read as "outside the repo", and `guard-lane-authoring` SKIPPED it/);
  assert.match(n, /`guard-cross-repo-writes` is unchanged/);
  assert.match(n, /\*\*You will notice:\*\*/);
  assert.match(n, /\*\*Not changed\.\*\*/);
  assert.match(n, /\*\*Residuals, temp files\.\*\*/);
  assert.match(n, /\*\*Residuals, guards\.\*\*/);
  assert.match(n, /moved without `git worktree repair`/);
  assert.match(n, /RENAME `test` to `test:inner`, so an `&&` chain stays whole inside the wrapper/);
  assert.match(n, /the trailing `--` passes `npm test -- <flags>` through to `test:inner`/);
  assert.match(n, /\*\*RENAME `pretest` → `pretest:inner` and `posttest` → `posttest:inner`\.\*\* npm would run `pretest` and `posttest` outside the wrapper; the `:inner` ones run around `test:inner`, inside the wrapper, and `npm test -- <flags>` reaches only the test command/);
  assert.match(n, /Within `test:inner` the flags reach its own last command\./);
  assert.match(n, /`test:inner` runs the temp-path scan FIRST, then your old test command with `exec` on its LAST command, for example `node scripts\/check-temp-paths\.mjs && exec <old test command>`/);
  assert.match(n, /put `exec` before its last command only, because nothing after an `exec` runs and the run would still read green/);
  assert.match(n, /When the old command starts with assignments, write `VAR=x exec cmd`\./);
  assert.match(n, /Join EVERY step of the old command to the scan with `&&`, never `;`, as in `scan && lint && exec unit`: in `scan && lint; exec unit` a failed scan skips only `lint`/);
  assert.match(n, /`exec` goes only on a LAST command that is a plain single command\./);
  assert.match(n, /Never put `exec` before `!` \(`! exec node check` turns a check that wrongly passes into a green run/);
  assert.match(n, /never where an `EXIT` trap or later cleanup must run/);
  assert.match(n, /never where the command is a shell function, alias or builtin/);
  assert.match(n, /never before a loop, `if`, subshell or other compound command/);
  assert.match(n, /A multi-step `test:inner` chain can still orphan earlier steps on a pid-directed SIGTERM\./);
  assert.match(n, /captures the wrapper's status with `\|\| rc=\$\?` so an exported `SHELLOPTS=errexit` cannot stop it at the deliberate exit 7/);
  assert.doesNotMatch(n, /test:pre\b|test:post\b/, "the hand-chained form is gone");
  // R1 accuracy: the scanner header lists several narrowings; the legacy in-project worktree changes owner.
  assert.match(n, /Its header states every rule and each narrowing\./);
  assert.doesNotMatch(n, /the one narrowing/);
  assert.match(n, /\*\*A worktree INSIDE the project \(for example `\.claude\/worktrees\/x`\) is now judged by ITS OWN declaration;\*\* v2\.47\.0 let the project's declaration authorize it/);
  assert.match(n, /never sends SIGKILL to the child/);
  assert.match(n, /a directory with no recorded child pid is never swept/);
  assert.match(n, /\*\*`guard-brief-rung` places its targets with the same resolver\.\*\*/);
  assert.match(n, /`hooks\/guard-gate-ladder\.mjs` and `hooks\/guard-brief-rung\.mjs` into/);
  assert.match(n, /fix each hit, or exempt it with a reason/);
  assert.match(n, /Never `init --force` over local seat files/);
  assert.match(n, /`\.claude\/hooks\/` and `\.codex\/hooks\/` together/);
});

test("the three lessons sit where each is read", () => {
  const m = flat("core/MULTI_AGENT.md");
  assert.match(m, /\*\*`npm ci --ignore-scripts` leaves native modules unbuilt:\*\* run `npm rebuild <module>` before you trust that checkset \(an unbuilt one has hung a suite\)\./);
  assert.match(m, /7\. \*\*Read a check script WHOLE before running it in a primary clone or any checkout you do not hold\.\*\*/);
  assert.match(m, /makes a real `codex exec` write attempt and adds a ledger row/);
  assert.match(m, /needs the lane holder's OK, like any write/);
  assert.match(flat("skills/closeout/ARCHIVE.md"), /A refusal for live work keeps it, so `TaskStop` your own background tasks before your session is archived\./);
  assert.match(m, /\*\*The write guard judges each target against the checkout that OWNS it\.\*\*/);
});

test("budgets were held, not raised", () => {
  const bytes = (p) => statSync(new URL(`../${p}`, import.meta.url)).size;
  assert.ok(bytes("core/WORKFLOW.md") <= 25600);
  assert.ok(bytes("core/REVIEW.md") <= 25600);
  assert.ok(bytes("core/MULTI_AGENT.md") <= 25600);
  for (const [file, budget] of [["skills/closeout/ARCHIVE.md", 650], ["skills/closeout/SKILL.md", 600], ["skills/orchestrate/SKILL.md", 1400]]) {
    assert.match(read(file), new RegExp(`Word budget: ${budget}\\b`), file);
    assert.ok(words(file) <= budget, `${file}: ${words(file)} words`);
  }
});
