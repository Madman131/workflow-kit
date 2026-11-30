// v2.48.0 KIT-TMP-CLEANUP: the version, the release note, the kit's own wiring, the three lessons at
// the place each is read, and the held budgets. Behaviour is pinned in kit-test-tmp, check-temp-paths,
// worktree-lane-guard and model-ids tests.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const flat = (p) => read(p).replace(/\s+/g, " ");
const words = (p) => read(p).split(/\s+/).filter(Boolean).length;
const note = () => { const r = flat("README.md"); return r.slice(r.indexOf("## What's new in v2.48.0"), r.indexOf("## What's new in v2.47.0")); };

test("version is 2.48.0 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.48.0");
  assert.equal(JSON.parse(read("package.json")).version, "2.48.0");
  assert.match(read("README.md"), /^# workflow-kit — v2\.48\.0$/m);
});

test("the kit's own test runs through the wrapper, the suite is test:inner, and the scan is a rung of it", () => {
  const { scripts } = JSON.parse(read("package.json"));
  assert.equal(scripts.test, "node scripts/kit-test-tmp.mjs -- npm run test:inner");
  assert.equal(scripts["test:inner"], "node scripts/run-checks.mjs");
  assert.equal(scripts["check:temp-paths"], "node scripts/check-temp-paths.mjs");
  assert.match(read("scripts/run-checks.mjs"), /\{ name: "check-temp-paths", argv: \["scripts\/check-temp-paths\.mjs"\] \},/);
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
  assert.match(n, /RENAME `test` to `test:inner` and set `"test": "node scripts\/kit-test-tmp\.mjs -- npm run test:inner"`, so an `&&` chain stays whole/);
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
