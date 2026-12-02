// v2.46.0 KIT-OWNER-DIVIDER: rule 10 (the divider) in the OWNER_COMMS template, the PORTABILITY rows, the README note
// and the version. The hook behaviour is pinned in tests/owner-divider.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const flat = (p) => read(p).replace(/\s+/g, " ");

// v2.50.0 re-pin: rule 10 is the checklist-and-report rule (tests/release-v2500-docs.test.mjs pins its parts). What stays pinned here is
// what v2.46.0 introduced and still holds: the literal one-line divider, the capitals note and the empty-section line.
test("OWNER_COMMS rule 10 carries the divider, the capitals note and the empty case", () => {
  const raw = read("templates/OWNER_COMMS.md.tmpl"), t = flat("templates/OWNER_COMMS.md.tmpl");
  assert.match(raw, /^ {5}\*{7}INFORMATION FOR \{\{OWNER_NAME\}\}\*{8}$/m, "the literal one-line divider");
  assert.doesNotMatch(raw, /^ *\*{21}$/m, "the retired two-line form is not named in the doctrine");
  assert.match(t, /^.*10\. \*\*Keep \{\{OWNER_NAME\}\} informed: the checklist while you work, one report when you stop for them\.\*\*/);
  assert.match(t, /The house form writes the name in capitals; the sensor matches the name in any case/);
  assert.match(t, /\*\*Nothing needed from you\.\*\*/);
});

test("OWNER_COMMS reconciles rules 1 and 8 and the header note with rule 10", () => {
  const t = flat("templates/OWNER_COMMS.md.tmpl");
  // v2.50.0 re-pin: the "No change since my last message" line (D-267, v2.46.0) is retired with the one-line report; the checklist replaces it.
  assert.match(t, /The answer still leads, in the report's first recap bullet; rule 10 lays out the message\.\*\*/);
  assert.match(t, /brevity below the divider never drops a fact/);
  assert.doesNotMatch(t, /No change since my last message|EVERY later final response ENDS|A turn with nothing new is the divider and one line/, "D-267 repeat clause and the one-line report are gone");
  assert.match(t, /This is no licence to re-issue tool prompts, retry a rejected transmission or widen an authorization/);
  assert.match(t.replace(/ > /g, " "), /the report half of rule 10 is checked by that same hook in Claude and by `\.codex\/hooks\/sensor-stop-notice\.mjs` in Codex/);
});

test("PORTABILITY says what the divider check does, where it is dormant and that it fails open", () => {
  const p = flat("PORTABILITY.md");
  // v2.50.0 re-pin: the check is the report nudge (an ask with no report, an incomplete report); the divider is its first line.
  assert.match(p, /`sensor-stop-notice` \(Stop; blocks ONCE so a PM stop reaches its Architect, an Owner ask reaches the Owner inside a rule-10 report and, since v2\.50\.0, an Owner-facing final that asks without a report or carries an incomplete one is nudged; a stop that only waits passes\)/);
  assert.match(p, /\*\*Rule 10, the report \(v2\.50\.0\), is a third check, and it reads presence only\.\*\*/);
  assert.match(p, /It fails OPEN: it is dormant without a completed Owner contract and allows on every doubt/);
  assert.match(p, /`--agent` main session sends `agent_type` WITHOUT `agent_id` \(observed\) and is checked/);
  assert.match(p, /skips headless `codex exec` seats/);
  assert.match(p, /`WORKFLOW_KIT_OWNER_DIVIDER="false"`/);
});

test("the README note states the no-repeat change, the (c) narrowing and the SKILL line (D-267)", () => {
  const r = flat("README.md");
  const n = r.slice(r.indexOf("## What's new in v2.46.0"), r.indexOf("## What's new in v2.45.0"));
  assert.match(n, /\*\*No repeats \(D-267\)\.\*\*/);
  assert.match(n, /\*\*No change since my last message\.\*\*/);
  assert.match(n, /trigger \(c\) now applies only to a final with no divider/);
  assert.match(n, /`skills\/orchestrate\/SKILL\.md` line "and is re-listed only when something changed \(rule 8\)"/);
  assert.match(flat("PORTABILITY.md"), /Trigger \(c\), "an earlier labeled ask stays last", was removed in v2\.50\.0/, "v2.50.0: (c) is retired");
});

test("the README note says what changed, the measured facts, the residuals and what adopters copy", () => {
  const r = flat("README.md");
  const n = r.slice(r.indexOf("## What's new in v2.46.0"), r.indexOf("## What's new in v2.45.0"));
  assert.ok(n.length > 1500, "the v2.46.0 note sits above v2.45.0's");
  assert.match(n, /\*\*The one-line form is canonical\.\*\* The sensor also still accepts the earlier two-line form .* in v2\.46\.0 only, so sessions already using it are not bounced; it will be dropped in a later release/);
  assert.match(n, /`\*{7}INFORMATION FOR <OWNER>\*{8}`/);
  assert.match(n, /Claude Code 2\.1\.312's `Stop` payload carries `last_assistant_message`/);
  assert.match(n, /129 Codex sessions/);
  assert.match(n, /In a headless `claude -p` run in an adopter the follow-up becomes the printed result; a stop while background agents run is a stop and gets one nudge; the Codex subagent `session_meta` shape is unobserved/);
  assert.match(n, /runs only for the `vscode` \(Codex Desktop\) and `cli` \(the TUI\) sources/);
  assert.match(n, /`--project-dir`, then `CLAUDE_PROJECT_DIR`, then the payload `cwd`/);
  assert.match(n, /Byte-copy `hooks\/guard-owner-comms\.mjs` and `hooks\/sensor-stop-notice\.mjs` into BOTH `\.claude\/hooks\/` and `\.codex\/hooks\/`/);
  assert.match(n, /Hand-edit rule 10, the rule-8 no-repeat clause and sentences, and the header note into your own `core\/OWNER_COMMS\.md`/);
  assert.match(n, /No settings or `hooks\.json` change and no re-trust expected; confirm with `node scripts\/check-codex-hooks-armed\.mjs`/);
});

test("the hook files carry the shipped contract: exports, the off switch and no new registration", () => {
  const g = read("hooks/guard-owner-comms.mjs"), s = read("hooks/sensor-stop-notice.mjs");
  assert.match(g, /export function hasOwnerDivider\(/);
  assert.match(g, /export function stopNudge\(/, "v2.50.0: stopNudge replaces dividerReason as the sibling export the sensor calls");
  assert.match(g, /WORKFLOW_KIT_OWNER_DIVIDER !== "false"/);
  assert.match(s, /WORKFLOW_KIT_OWNER_DIVIDER === "false"/);
  assert.match(s, /import\(new URL\("\.\/guard-owner-comms\.mjs", import\.meta\.url\)\.href\)/);
});

test("the v2.46.0 release note is still in the README (the version stamp itself moves with each release; v2.47.0 pins the current one)", () => {
  assert.match(read("README.md"), /^## What's new in v2\.46\.0 — every stop ends with the Owner divider/m);
});

test("no registration changed IN v2.46.0: init (which writes the .codex/hooks.json entry), the Claude settings template and the Codex config are byte-identical between v2.45.0 and v2.46.0", () => {
  // History, not the working tree: v2.47.0 edits init on purpose (it installs two scripts), so this release is compared
  // commit to commit, 4037608 (v2.45.0) against 3e4958f (v2.46.0).
  let diff = "";
  try { diff = execFileSync("git", ["-C", fileURLToPath(new URL("..", import.meta.url)), "diff", "--name-only", "4037608a4f4a26c5ca7295785bb9016d7ed6ddf1", "3e4958fe8ee28558adcb0b118c6365f923465729", "--", ["bin", "init" + ".mjs"].join("/"), "templates/settings.json", "codex"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); }
  catch { return; }   // either object absent (a tarball or a shallow clone): nothing to compare
  assert.equal(diff.trim(), "", "the Stop registrations (command, timeout, statusMessage) are unchanged, so no adopter re-trusts");
});
