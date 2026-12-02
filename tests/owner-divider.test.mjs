// workflow-kit v2.50.0 KIT-OWNER-UPDATES — rule 10 of core/OWNER_COMMS.md (the checklist while work runs, one report when a thread stops
// for the Owner) and its two Stop sensors. History: v2.46.0 added the divider check, v2.49.0 the four-part layout; v2.50.0 replaces
// "every final carries a divider" with `stopNudge`.
//   · the predicates (hooks/guard-owner-comms.mjs hasOwnerDivider, lastDividerIndex, stopNudge), present and absent forms;
//   · the Claude lane: guard-owner-comms.mjs on a REAL-shaped Stop payload (Claude Code 2.1.312);
//   · the Codex lane: sensor-stop-notice.mjs check (d), gated on the rollout's session_meta; trigger (c) is retired;
//   · parity: the guard's duplicated label / Needs-you detectors against the sensor's;
//   · the collisions: ONE correct report must pass every other trigger of both sensors, and a waiting stop must pass.
// Silent-failure surface, so every run asserts exit 0 (a crash is not an allow). No test calls a real Codex or Claude CLI.

import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "../hooks/guard-owner-comms.mjs";
import { stripFences } from "../hooks/guard-owner-comms.mjs";
import { hasOwnerDivider, lastDividerIndex, stopNudge, askWithoutReportReason, incompleteReportReason } from "../hooks/guard-owner-comms.mjs";
import { hasLabel, hasNeedsYouAsk } from "../hooks/sensor-stop-notice.mjs";
import * as F from "./stop-notice-fixtures.mjs";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GUARD = path.join(KIT, "hooks", "guard-owner-comms.mjs");
const SENSOR = path.join(KIT, "hooks", "sensor-stop-notice.mjs");
const T1 = "01a0f4b0-ddaa-7820-ae21-1a5b2b480dc0", T0 = "01a0f490-e119-75c3-b726-41d2c914c51c", CALL = "call_CVaRgrUcdfM4FMOHnSWkUTF7";
const STARS = "*********************";
const ONE = "*******INFORMATION FOR JOSH********";
// v2.50.0: the report (rule 10). The two opening lines, a recap in three parts, then `---` and `## Needs you`.
const UPD = "Update 3 · 14:05 · everything since your message at 13:40.";
const RECAP = ["- **What we're working on and why: the report check.** It keeps your screen readable.", "- **What's done: the check is built in both lanes.** A waiting stop passes.", "- **Where we are: nothing is pushed.** The ask below unblocks the push."];
const report = (needs, head = [ONE, UPD]) => [...head, "", ...RECAP, "", "---", "", "## Needs you", "", ...needs].join("\n");
const SECTION = report(["**Nothing needed from you.**"]);
const WAITING_FINALS = { empty: "", working: "Working.", status: "The test run is still going.", nothingNeeded: "## Needs you\n\n**Nothing needed from you.**" };

function cleanEnv(extra = {}) {
  const e = { ...process.env };
  delete e.NODE_OPTIONS;
  for (const k of Object.keys(e)) if (k.startsWith("NODE_TEST") || k.startsWith("WORKFLOW_KIT_") || k === "CLAUDE_PROJECT_DIR") delete e[k];
  return { ...e, ...extra };
}
function withDir(fn) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-divider-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const armed = (dir, name = "Josh") => { mkdirSync(path.join(dir, "core"), { recursive: true }); writeFileSync(path.join(dir, "core", "OWNER_COMMS.md"), `# x\n\n## How to talk to ${name} — Owner, not a developer\n`); };
function spawn(script, payload, env, cwd, args = []) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: "utf8", cwd, input: typeof payload === "string" ? payload : JSON.stringify(payload), env: cleanEnv(env) });
  assert.equal(r.status, 0, `exit 0 on every path: ${r.stderr}`);
  return r;
}
// R6: a test that reads an OLD hook from git must FAIL, never pass vacuously, when the base object is absent (a shallow clone, a copy without .git).
function gitShow(rev, file) {
  try { execFileSync("git", ["-C", KIT, "cat-file", "-e", `${rev}^{commit}`], { stdio: "ignore" }); } catch { assert.fail(`base commit ${rev} is not in this checkout: fetch full history (git fetch --unshallow); this test reads the old hook from it`); }
  return execFileSync("git", ["-C", KIT, "show", `${rev}:${file}`], { encoding: "utf8" });
}
const blocks = (r) => { assert.notEqual(r.stdout, "", "expected a block"); const j = JSON.parse(r.stdout); assert.equal(j.decision, "block"); return j.reason; };
const allows = (r, why) => assert.equal(r.stdout, "", why || "expected silence");
// What no nudge text may teach any more (the retired layout and rules).
const RETIRED = [/numbers permanent|Numbers are permanent/i, /No change since my last message/, /Still working/i, /## Compliance check/, /last thing in the message/, /ENDS? with|end (?:the message |your message )?with the divider/];
const noRetired = (r, label = "") => { for (const re of RETIRED) assert.doesNotMatch(r, re, `${label}: the retired text ${re}`); };

test("predicate: present in plain, fenced, bold, heading, CRLF, lower-case and blank-line forms", () => {
  const yes = {
    oneLine: `notes\n${ONE}\n`,
    oneLineOtherCounts: `***INFORMATION FOR JOSH***\n`,
    oneLineUneven: `*INFORMATION FOR JOSH************\n`,
    oneLineSpaces: `   ******* INFORMATION FOR JOSH ********   \n`,
    oneLineFenced: `\`\`\`\n${ONE}\n\`\`\`\n`,
    oneLineLower: `*******information for josh********`,
    oneLineCrlf: `x\r\n${ONE}\r\n`,
    legacyPlain: `notes\n${STARS}\nINFORMATION FOR JOSH\n`,
    fenced: `notes\n\`\`\`\n${STARS}\nINFORMATION FOR JOSH\n\`\`\`\n`,
    boldColonInside: `${STARS}\n**INFORMATION FOR JOSH:**\n`,
    boldColonOutside: `${STARS}\n**INFORMATION FOR JOSH**:\n`,
    heading: `${STARS}\n## INFORMATION FOR JOSH\n`,
    headingBold: `${STARS}\n### **INFORMATION FOR JOSH**\n`,
    underscore: `${STARS}\n__INFORMATION FOR JOSH__\n`,
    crlf: `x\r\n${STARS}\r\nINFORMATION FOR JOSH\r\n`,
    lower: `${STARS}\ninformation for josh\n`,
    mixed: `${STARS}\nInformation For Josh\n`,
    blankBetween: `${STARS}\n\n  \nINFORMATION FOR JOSH\n`,
    threeStars: `***\nINFORMATION FOR JOSH`,
    padded: `  ${STARS}  \n  INFORMATION FOR JOSH  `,
    noTrailingNewline: `${STARS}\nINFORMATION FOR JOSH`,
  };
  for (const [k, t] of Object.entries(yes)) assert.equal(hasOwnerDivider(t, "Josh"), true, k);
  assert.equal(hasOwnerDivider(`${STARS}\nINFORMATION   FOR\tMARY  ANN\n`, "Mary Ann"), true, "internal whitespace in a two-word name is flexible");
});

test("predicate: absent when there is no asterisk line, only an inline mention, another name, extra text, or asterisks with no INFORMATION line", () => {
  const no = {
    noAsterisks: "INFORMATION FOR JOSH\n",
    starsLeftOnly: "*******INFORMATION FOR JOSH\n",
    starsRightOnly: "INFORMATION FOR JOSH********\n",
    wordsInside: "*** INFORMATION FOR JOSH NOW ***\n",
    oneLineOtherName: "*******INFORMATION FOR MARY********\n",
    oneLinePrefixName: "*******INFORMATION FOR JOSHUA********\n",
    oneLineProse: "I end with *******INFORMATION FOR JOSH******** always.\n",
    dashes: "---------------------\nINFORMATION FOR JOSH\n",
    twoAsterisks: "**\nINFORMATION FOR JOSH\n",
    inlineProse: `I will end with ${STARS} and INFORMATION FOR JOSH next time.\n`,
    sameLineAsStars: `${STARS} INFORMATION FOR JOSH\n`,
    otherName: `${STARS}\nINFORMATION FOR MARY\n`,
    prefixName: `${STARS}\nINFORMATION FOR JOSHUA\n`,
    extraText: `${STARS}\nINFORMATION FOR JOSH and the team\n`,
    extraTextBefore: `${STARS}\nREAD: INFORMATION FOR JOSH\n`,
    starsNoInfo: `${STARS}\n**Status:** Done\n`,
    starsAtEnd: `INFORMATION FOR JOSH\n${STARS}\n`,
    nonBlankBetween: `${STARS}\nsomething\nINFORMATION FOR JOSH\n`,
    empty: "",
  };
  for (const [k, t] of Object.entries(no)) assert.equal(hasOwnerDivider(t, "Josh"), false, k);
  assert.equal(hasOwnerDivider(`${STARS}\nINFORMATION FOR JOSH`, "Mary"), false, "the name must be the contract's");
  // Fail open: a non-string text or an empty name is true.
  for (const t of [undefined, null, 5, {}, []]) assert.equal(hasOwnerDivider(t, "Josh"), true, `text ${JSON.stringify(t)}`);
  for (const n of ["", "   ", undefined, null, 7]) assert.equal(hasOwnerDivider("no divider", n), true, `name ${JSON.stringify(n)}`);
  assert.equal(hasOwnerDivider("x", "A.B"), false, "regex characters in a name are escaped, never interpreted");
  assert.equal(hasOwnerDivider(`${STARS}\nINFORMATION FOR AXB`, "A.B"), false);
});

// ---------- the collision: ONE correct report passes everything ----------
const CORRECT = [
  "Progress notes: the hook change is built and the suite is green.",
  "- Edited two files.",
  "- Ran the checks.",
  "",
  ONE,
  UPD,
  "",
  ...RECAP,
  "",
  "---",
  "",
  "## Needs you",
  "",
  "1. **Ship it as v2.50.0?** **NEW** Reply `1 yes` to push, or `1 no` to hold. I recommend yes: the suite is green.",
  "   a) yes, push now",
  "   b) wait for the review",
  "",
  "2. **AUTHORIZATION NEEDED:** may I push the branch? **open since 13:10** Reply `2 yes`. A yes lets me push one commit.",
  "   - **Rule #1:** the push is the Owner's call.",
  "   - **KISS / Root cause:** one push, nothing else.",
  "   - **Zoom Out:** worth it; it stops at the push.",
  "",
  "3. **ACTION NEEDED:** run this in the primary clone:",
  "",
  "```",
  "git pull --ff-only",
  "```",
].join("\n");
const WITHOUT = CORRECT.split("\n").filter((l) => l !== ONE).join("\n");
const CORRECT_LEGACY = CORRECT.replace(ONE, `${STARS}\nINFORMATION FOR JOSH`);

// D-379: CORRECT above carries labeled asks, which would mask a (b) that reads only labels. This is the shape rule 8 teaches for an ordinary ask.
const SINGLE = report(["1. **Should I merge it?** **NEW** Reply `1 yes`. I recommend yes: the suite is green.", "   a) yes", "   b) no"]);

// ---------- stopNudge: the one predicate both lanes use ----------
const ASK_NO_DIVIDER = "Status.\n\n**ACTION NEEDED:** run the build in the primary clone.";
const NEEDS_NO_DIVIDER = "Waiting.\n\n## Needs you\n\n1. **Should I merge it?** Reply `1 yes`. I recommend yes: the suite is green.";

test("stopNudge: a stop that only waits passes, an ask with no report and an incomplete report nudge, a complete report passes", () => {
  // No divider and no ask: a waiting stop, never forced into a report.
  for (const [k, t] of Object.entries(WAITING_FINALS)) assert.equal(stopNudge(t, "Josh"), null, `waiting: ${k}`);
  assert.equal(stopNudge("A paragraph of plain prose about the work.\n\n- one\n- two", "Josh"), null, "prose with no ask");
  assert.equal(stopNudge("## Needs you\n\n**Nothing needed from you.**", "Josh"), null, "a Needs-you section with no ask is no ask");
  // No divider, an ask: ask without a report (one of the two CURRENT labels, tagged or numbered or bulleted, or a bold question under Needs you).
  for (const t of [ASK_NO_DIVIDER, "**AUTHORIZATION NEEDED:** push 1 commit. Reply `1 yes`.", "1. **NEW** **ACTION NEEDED:** run x", "**open since 9:05 pm** **AUTHORIZATION NEEDED:** push", "- **ACTION NEEDED:** x", NEEDS_NO_DIVIDER, "## Needs you\n\n**ACTION NEEDED:** run x"]) {
    assert.match(stopNudge(t, "Josh") ?? "", /ASK WITHOUT A REPORT/, t);
  }
  // The older labels are not asks to the no-divider test (trigger (b) in Codex still reads them through hasLabel): a waiting stop whose prose mentions one is not forced.
  for (const t of ["1. **DECISION NEEDED:** go?", "- **QUESTION:** why?", "**QUESTION** of scope settled; tests pass.", "**KIT GAP-ACTION NEEDED:** old"]) assert.equal(stopNudge(t, "Josh"), null, t);
  // A complete report passes, with or without asks, in either divider form.
  assert.equal(stopNudge(SECTION, "Josh"), null);
  assert.equal(stopNudge(report(["1. **Ship it?** **NEW** Reply `1 yes`.", "   a) yes", "   b) no"]), "Josh"), null);
  assert.equal(stopNudge(report(["**Nothing needed from you.**"], [STARS, "INFORMATION FOR JOSH", UPD]), "Josh"), null, "the legacy two-line divider");
  assert.equal(stopNudge(`notes\n${SECTION}`, "Josh"), null, "progress notes above the divider");
  // A divider with a piece missing: ONE nudge naming what lacks.
  const noUpdate = stopNudge(`${ONE}\n\n${RECAP.join("\n")}\n\n---\n\n## Needs you\n\n**Nothing needed from you.**`, "Josh");
  assert.match(noUpdate, /REPORT INCOMPLETE/); assert.match(noUpdate, /lacks its `Update <n>/); assert.doesNotMatch(noUpdate, /and its `## Needs you` section/);
  const noNeeds = stopNudge(`${ONE}\n${UPD}\n\n${RECAP.join("\n")}`, "Josh");
  assert.match(noNeeds, /REPORT INCOMPLETE/); assert.match(noNeeds, /lacks its `## Needs you` section/); assert.doesNotMatch(noNeeds, /lacks its `Update/);
  const neither = stopNudge(`${ONE}\n\n${RECAP.join("\n")}`, "Josh");
  assert.match(neither, /lacks its `Update <n>.*line and its `## Needs you` section/, "both missing = one combined reason");
  assert.equal((neither.match(/REPORT INCOMPLETE/g) || []).length, 1);
  // The old four-part final (no Update line) is incomplete under v2.50.0.
  assert.match(stopNudge([ONE, "", "- **The build is done.** It works.", "", "---", "", "## Needs you", "", "**Nothing needed from you.**", "", "---", "", "## Compliance check", "", "- **Rule #1:** x."].join("\n"), "Josh"), /REPORT INCOMPLETE/);
});

test("stopNudge: the Update line is `Update <n> <separator> <text>` below the divider, any case; a heading must be `## Needs you` below it", () => {
  const withLine = (line) => `${ONE}\n${line}\n\n${RECAP[0]}\n\n---\n\n## Needs you\n\n**Nothing needed from you.**`;
  for (const ok of [UPD, "update 2 - 9:00 - since your message", "UPDATE 12 — 09:00", "  Update 7 | now", "Update 1 • x", "Update 4 – y", "Update 5·z", "Update 6 · 14:05"]) assert.equal(stopNudge(withLine(ok), "Josh"), null, ok);
  for (const bad of ["Update · 14:05 · since", "Updated 3 · 14:05", "Update 3", "Update 3 ·", "Update three · 14:05", "Progress update 3 · 14:05", "Update 3: 14:05", "**Update 3 · 14:05**"]) assert.match(stopNudge(withLine(bad), "Josh") ?? "", /REPORT INCOMPLETE/, bad);
  assert.match(stopNudge(`${UPD}\n${ONE}\n\n---\n\n## Needs you\n\n**Nothing needed from you.**`, "Josh") ?? "", /REPORT INCOMPLETE/, "an Update line ABOVE the divider does not count");
  assert.match(stopNudge(`${ONE}\n${UPD}\n\n---\n\n### Needs you\n\n**Nothing needed from you.**`, "Josh") ?? "", /lacks its `## Needs you`/, "a ### heading is not the section");
  assert.match(stopNudge(`${ONE}\n${UPD}\n\n---\n\n## Needs you (open)\n\n**Nothing needed from you.**`, "Josh") ?? "", /lacks its `## Needs you`/);
  assert.equal(stopNudge(`${ONE}\n${UPD}\n\n---\n\n## NEEDS  YOU \n\nx`, "Josh"), null, "heading case and spacing");
  assert.match(stopNudge(`${UPD}\n## Needs you\n${ONE}`, "Josh") ?? "", /REPORT INCOMPLETE/, "both pieces must sit BELOW the divider");
});

test("stopNudge: fail open on a non-string text or an empty name, and a divider for another name is no divider", () => {
  for (const t of [undefined, null, 5, {}, []]) assert.equal(stopNudge(t, "Josh"), null, `text ${JSON.stringify(t)}`);
  for (const n of ["", "   ", undefined, null, 7]) assert.equal(stopNudge(ASK_NO_DIVIDER, n), null, `name ${JSON.stringify(n)}`);
  assert.match(stopNudge(`${ONE}\n${UPD}\n\n---\n\n## Needs you\n\n**ACTION NEEDED:** x`, "Mary") ?? "", /ASK WITHOUT A REPORT/, "a divider for another name is no divider");
  assert.equal(stopNudge("**Nothing**", "Josh"), null);
});

test("the nudge texts teach rule 10 of v2.50.0 and none of the retired layout", () => {
  for (const r of [askWithoutReportReason("Josh"), incompleteReportReason("Josh", ["its `Update <n> · <time> · everything since your message at <time>.` line"])]) {
    for (const needle of ["rule 10", ONE, "Update <n> · <time> · everything since your message at <time>.", "at most seven bullets", "## Needs you", "NEW first", "starting again at 1 in every report", "a), b), c)", "code block", "Nothing needed from you", "AUTHORIZATION NEEDED ask carries three one-sentence compliance lines", "PushNotification", "cannot retract", "stands on its own", "checklist", "the one word Working", "once per turn"]) assert.ok(r.includes(needle), needle);
    noRetired(r, "nudge text");
    for (const old of ["What happened", "What you need to know", "What I need from you", "DECISION NEEDED"]) assert.ok(!r.includes(old), `the old layout is not taught: ${old}`);
    assert.ok(!r.includes("INFORMATION FOR Josh"), "capitals");
    assert.ok(!r.includes(STARS), "the retired two-line form is not taught");
  }
  assert.match(askWithoutReportReason("Josh"), /^ASK WITHOUT A REPORT/);
  assert.match(incompleteReportReason("Josh", ["x"]), /^REPORT INCOMPLETE/);
});

// ---------- Claude lane ----------
function claudeRun(dir, { final, user = "please build the divider check and then tell me when you are finished with it, in full", extra = {}, payload = {}, env = {}, transcript = true, contract = true, rows = null }) {
  if (contract) armed(dir);
  const file = path.join(dir, "transcript.jsonl");
  if (transcript) writeFileSync(file, (rows ?? [{ type: "user", message: { role: "user", content: user } }, { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: final }] } }]).map((e) => JSON.stringify(e)).join("\n") + "\n");
  // The REAL Claude Code 2.1.312 Stop payload (PM probe, 2026-11-21): a main-session Stop carries no agent_id and no agent_type.
  const base = { session_id: "s", transcript_path: file, cwd: dir, scratchpad_dir: path.join(dir, "scratch"), prompt_id: "p", permission_mode: "default", effort: { level: "medium" }, hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: final, background_tasks: [], session_crons: [] };
  return spawn(GUARD, { ...base, ...extra, ...payload }, { CLAUDE_PROJECT_DIR: dir, ...env }, dir);
}

test("Claude lane: a waiting stop passes (empty, Working., a plain status sentence); a complete report passes", () => withDir((dir) => {
  for (const [k, final] of Object.entries(WAITING_FINALS)) allows(claudeRun(dir, { final }), `waiting stop: ${k}`);
  allows(claudeRun(dir, { final: "", payload: { last_assistant_message: "" } }), "empty last_assistant_message");
  allows(claudeRun(dir, { final: `Done.\n\n${SECTION}` }), "a complete report");
  allows(claudeRun(dir, { final: report(["1. **Ship it?** **NEW** Reply `1 yes`.", "   a) yes", "   b) no"]) }), "a complete report with an ask, numbered from 1");
}));

test("Claude lane: an ask with no report blocks once (label line, then a Needs-you ask); the text is the v2.50.0 text", () => withDir((dir) => {
  const a = blocks(claudeRun(dir, { final: ASK_NO_DIVIDER }));
  assert.match(a, /ASK WITHOUT A REPORT/); noRetired(a, "label");
  assert.doesNotMatch(a, /Cut the narration|rule 1\)/, "a report-only block is not the rule-1 text");
  const b = blocks(claudeRun(dir, { final: NEEDS_NO_DIVIDER }));
  assert.match(b, /ASK WITHOUT A REPORT/);
}));

test("Claude lane: a report with no Update line, no Needs-you heading, or neither nudges once with the right reason", () => withDir((dir) => {
  const noUpdate = blocks(claudeRun(dir, { final: report(["**Nothing needed from you.**"], [ONE]) }));
  assert.match(noUpdate, /REPORT INCOMPLETE/); assert.match(noUpdate, /lacks its `Update/); assert.doesNotMatch(noUpdate, /and its `## Needs you` section/);
  const noNeeds = blocks(claudeRun(dir, { final: `${ONE}\n${UPD}\n\n${RECAP.join("\n")}` }));
  assert.match(noNeeds, /lacks its `## Needs you` section/); assert.doesNotMatch(noNeeds, /lacks its `Update/);
  const both = blocks(claudeRun(dir, { final: `${ONE}\n\n${RECAP.join("\n")}` }));
  assert.match(both, /line and its `## Needs you` section/);
  noRetired(both, "combined");
  // The v2.49.0 four-part final (divider, summary, Needs you, Compliance check, no Update line) is nudged once.
  const old = [ONE, "", "- **The build is done.** It works.", "", "---", "", "## Needs you", "", "**Nothing needed from you.**", "", "---", "", "## Compliance check", "", "- **Rule #1:** x.", "- **KISS / Root cause:** y.", "- **Zoom Out:** z."].join("\n");
  assert.match(blocks(claudeRun(dir, { final: old })), /lacks its `Update/);
}));

test("Claude lane: the second stop (stop_hook_active true), a subagent event and a Stop with agent_id all allow", () => withDir((dir) => {
  const final = ASK_NO_DIVIDER;
  allows(claudeRun(dir, { final, payload: { stop_hook_active: true } }), "second stop");
  allows(claudeRun(dir, { final, payload: { hook_event_name: "SubagentStop", agent_id: "a1", agent_type: "general-purpose", agent_transcript_path: path.join(dir, "sub.jsonl") } }), "SubagentStop");
  allows(claudeRun(dir, { final, payload: { agent_id: "a1" } }), "a Stop that carries agent_id");
  allows(claudeRun(dir, { final, payload: { hook_event_name: "SubagentStop" } }), "SubagentStop without agent_id is still not a Stop");
  for (const v of [undefined, null, "false", 0]) allows(claudeRun(dir, { final, payload: { stop_hook_active: v } }), `stop_hook_active ${JSON.stringify(v)} is not an explicit false`);
  blocks(claudeRun(dir, { final }));   // the same input does block: the silences above are the guards, not a dead hook
}));

test("Claude lane: a main session started with --agent (agent_type, no agent_id) IS checked", () => withDir((dir) => {
  const reason = blocks(claudeRun(dir, { final: ASK_NO_DIVIDER, payload: { agent_type: "general-purpose" } }));
  assert.match(reason, /ASK WITHOUT A REPORT/);
  allows(claudeRun(dir, { final: `Done.\n\n${SECTION}`, payload: { agent_type: "general-purpose" } }));
}));

test("Claude lane: every unreadable or unrecognised shape allows and exits 0", () => withDir((dir) => {
  armed(dir);
  allows(spawn(GUARD, "", { CLAUDE_PROJECT_DIR: dir }, dir), "empty stdin");
  allows(spawn(GUARD, "not json {", { CLAUDE_PROJECT_DIR: dir }, dir), "malformed stdin");
  allows(spawn(GUARD, "null", { CLAUDE_PROJECT_DIR: dir }, dir), "null");
  allows(claudeRun(dir, { final: "Working.", transcript: false, payload: { transcript_path: path.join(dir, "absent.jsonl") } }), "missing transcript, a waiting final");
  assert.match(blocks(claudeRun(dir, { final: ASK_NO_DIVIDER, transcript: false, payload: { transcript_path: path.join(dir, "absent.jsonl") } })), /ASK WITHOUT A REPORT/, "R2: a missing transcript cannot hide an ask");
  allows(claudeRun(dir, { final: ASK_NO_DIVIDER, payload: { last_assistant_message: undefined } }), "payload without last_assistant_message");
  allows(claudeRun(dir, { final: ASK_NO_DIVIDER, payload: { last_assistant_message: 7 } }), "non-string last_assistant_message");
  allows(claudeRun(dir, { final: ASK_NO_DIVIDER, env: { WORKFLOW_KIT_OWNER_DIVIDER: "false" } }), "report-check off switch");
  allows(claudeRun(dir, { final: ASK_NO_DIVIDER, env: { WORKFLOW_KIT_COMMS_GUARD: "false" } }), "whole-guard off switch");
  // "FALSE" or "0" is not the explicit string: the check still runs.
  assert.match(blocks(claudeRun(dir, { final: ASK_NO_DIVIDER, env: { WORKFLOW_KIT_OWNER_DIVIDER: "0" } })), /ASK WITHOUT A REPORT/);
}));

test("Claude lane: a dormant contract allows (no file, no heading, unfilled placeholder)", () => withDir((dir) => {
  allows(claudeRun(dir, { final: ASK_NO_DIVIDER, contract: false }), "no core/OWNER_COMMS.md");
  mkdirSync(path.join(dir, "core"), { recursive: true });
  writeFileSync(path.join(dir, "core", "OWNER_COMMS.md"), "# x\n\n## How to talk to {{OWNER_NAME}} — Owner, not a developer\n");
  allows(claudeRun(dir, { final: ASK_NO_DIVIDER, contract: false }), "unfilled {{OWNER_NAME}}");
}));

test("Claude lane: rule-1 narration AND an ask with no report give ONE block carrying both", () => withDir((dir) => {
  const reason = blocks(claudeRun(dir, { final: `Let me check the config and report back.\n\n${ASK_NO_DIVIDER}` }));
  assert.match(reason, /narrates the work/);
  assert.match(reason, /ASK WITHOUT A REPORT/);
  assert.match(reason, /ONE follow-up that fixes both\./);
  // rule-1 only (a complete report): the rule-1 block with the v2.50.0 follow-up text, no report nudge.
  const only = blocks(claudeRun(dir, { final: `Let me check the config and report back.\n\n${SECTION}` }));
  assert.match(only, /narrates the work/);
  assert.doesNotMatch(only, /ASK WITHOUT A REPORT|REPORT INCOMPLETE/);
  // narration on a waiting stop: the rule-1 block alone, and its follow-up text offers Working.
  const wait = blocks(claudeRun(dir, { final: "Let me check the config and report back." }));
  assert.match(wait, /narrates the work/); assert.doesNotMatch(wait, /ASK WITHOUT A REPORT|REPORT INCOMPLETE/);
  assert.match(wait, /or the one word Working\./);
  noRetired(only, "rule-1 follow-up"); noRetired(wait, "rule-1 follow-up (waiting)"); noRetired(reason, "combined");
}));

// ---------- Codex lane ----------
function codexStop(dir, lines, final, { meta = F.sessionMeta(), extra = {}, env = {}, contract = true, script = SENSOR, args = [], contractDir = dir } = {}) {
  if (contract) armed(contractDir);
  const file = path.join(dir, "rollout.jsonl");
  writeFileSync(file, F.transcript(...(meta ? [meta] : []), ...lines, F.assistant(T1, final)));
  return spawn(script, { session_id: "s", turn_id: T1, transcript_path: file, cwd: dir, hook_event_name: "Stop", model: "gpt-test", permission_mode: "default", stop_hook_active: false, last_assistant_message: final, ...extra }, env, os.tmpdir(), args);
}
const turn = (t = T1) => [F.agentsMd(t), F.taskStarted(t)];
const asked = () => [...turn(), F.asyncAsk(T1, CALL), F.asyncAck(T1, CALL)];

test("Codex lane: a waiting stop passes (empty, Working., a plain status sentence); an ask with no report and an incomplete report block once; a complete report passes", () => withDir((dir) => {
  for (const [k, final] of Object.entries(WAITING_FINALS)) allows(codexStop(dir, turn(), final), `waiting stop: ${k}`);
  const a = blocks(codexStop(dir, turn(), ASK_NO_DIVIDER));
  assert.match(a, /ASK WITHOUT A REPORT/); noRetired(a, "codex ask");
  assert.doesNotMatch(a, /STOP NOTICE OWED|send thread|STOP: <reason>/, "no stop-notice lines when only (d) fires");
  assert.match(blocks(codexStop(dir, turn(), NEEDS_NO_DIVIDER)), /ASK WITHOUT A REPORT/);
  const noUpdate = blocks(codexStop(dir, turn(), report(["**Nothing needed from you.**"], [ONE])));
  assert.match(noUpdate, /REPORT INCOMPLETE/); assert.match(noUpdate, /lacks its `Update/);
  assert.match(blocks(codexStop(dir, turn(), `${ONE}\n${UPD}\n\n${RECAP.join("\n")}`)), /lacks its `## Needs you` section/);
  assert.match(blocks(codexStop(dir, turn(), `${ONE}\n\n${RECAP.join("\n")}`)), /line and its `## Needs you` section/, "both missing = one combined reason");
  allows(codexStop(dir, turn(), `Done.\n\n${SECTION}`));
  allows(codexStop(dir, turn(), `Done.\n\n${SECTION}`, { meta: F.sessionMeta({ originator: "codex_work_desktop" }) }), "the other observed Desktop originator");
  assert.match(blocks(codexStop(dir, turn(), ASK_NO_DIVIDER, { meta: F.sessionMeta({ originator: "codex_work_desktop" }) })), /ASK WITHOUT A REPORT/);
}));

test("Codex lane: headless exec seats, Claude's codex plugin, no session_meta and a non-user thread allow", () => withDir((dir) => {
  const none = ASK_NO_DIVIDER;
  allows(codexStop(dir, turn(), none, { meta: F.sessionMeta({ originator: "codex_exec", source: "exec", thread_source: "user" }) }), "the observed exec seat");
  allows(codexStop(dir, turn(), none, { meta: F.sessionMeta({ source: "exec" }) }), "source exec alone");
  allows(codexStop(dir, turn(), none, { meta: F.sessionMeta({ originator: "codex_exec" }) }), "originator codex_exec alone");
  allows(codexStop(dir, turn(), none, { meta: F.sessionMeta({ originator: "Claude Code", source: "vscode", thread_source: undefined }) }), "Claude's codex plugin");
  allows(codexStop(dir, turn(), none, { meta: null }), "no session_meta");
  allows(codexStop(dir, turn(), none, { meta: F.sessionMeta({ source: null }) }), "a non-string source");
  allows(codexStop(dir, turn(), none, { meta: F.sessionMeta({ thread_source: "subagent" }) }), "a spawned thread");
  assert.match(blocks(codexStop(dir, turn(), none, { meta: F.sessionMeta({ thread_source: undefined }) })), /ASK WITHOUT A REPORT/, "an absent thread_source is a user session");
}));

test("Codex lane: the second stop, the off switch, a dormant contract and a missing contract all allow", () => withDir((dir) => {
  const none = ASK_NO_DIVIDER;
  allows(codexStop(dir, turn(), none, { extra: { stop_hook_active: true } }), "second stop");
  allows(codexStop(dir, turn(), none, { env: { WORKFLOW_KIT_OWNER_DIVIDER: "false" } }), "report-check off switch");
  allows(codexStop(dir, turn(), none, { env: { WORKFLOW_KIT_STOP_NOTICE_SENSOR: "false" } }), "whole-sensor off switch");
  withDir((bare) => allows(codexStop(bare, turn(), none, { contract: false }), "no contract: dormant"));
  // cwd absent: the root falls back to process.cwd() (os.tmpdir() here, which has no contract) — silence, never a crash.
  allows(codexStop(dir, turn(), none, { extra: { cwd: undefined } }), "no cwd");
}));

test("Codex lane: (a) and (d) together give ONE block carrying both; (a) alone is byte-identical to today", () => withDir((dir) => {
  const both = blocks(codexStop(dir, [...turn(), F.delegation(T1, F.ARCHITECT)], ASK_NO_DIVIDER));
  assert.match(both, /STOP NOTICE OWED/);
  assert.ok(both.includes(`this turn received a message from thread ${F.ARCHITECT} and sent it none`));
  assert.match(both, /ASK WITHOUT A REPORT/);
  assert.equal((both.match(/Then end the turn\./g) || []).length, 1);
  noRetired(both, "(a)+(d)");
  const aOnly = blocks(codexStop(dir, [...turn(), F.delegation(T1, F.ARCHITECT)], `Done.\n\n${SECTION}`));
  assert.doesNotMatch(aOnly, /ASK WITHOUT A REPORT|REPORT INCOMPLETE/);
  assert.match(aOnly, /STOP NOTICE OWED/);
  // a waiting final with a delegation owed: (a) only
  const waiting = blocks(codexStop(dir, [...turn(), F.delegation(T1, F.ARCHITECT)], "Working."));
  assert.match(waiting, /STOP NOTICE OWED/); assert.doesNotMatch(waiting, /ASK WITHOUT A REPORT|REPORT INCOMPLETE/);
}));

test("Codex lane: the sensor copied ALONE (no sibling) still runs (a) and (b), skips (d) and exits 0", () => withDir((dir) => {
  const solo = path.join(dir, "solo", ".codex", "hooks"); mkdirSync(solo, { recursive: true });
  copyFileSync(SENSOR, path.join(solo, "sensor-stop-notice.mjs"));
  const script = path.join(solo, "sensor-stop-notice.mjs");
  const a = blocks(codexStop(dir, [...turn(), F.delegation(T1, F.ARCHITECT)], "Done.", { script }));
  assert.match(a, /STOP NOTICE OWED/);
  assert.doesNotMatch(a, /ASK WITHOUT A REPORT|REPORT INCOMPLETE/);
  allows(codexStop(dir, turn(), ASK_NO_DIVIDER, { script }), "(d) alone is skipped without the sibling");
}));

// ---------- trigger (b) with (d): an ask is accepted only inside a report ----------
test("Codex (b)+(d): an async ask with a no-divider final blocks once; a label clears (b) but (d) still blocks the ask without a report; a correct report passes", () => withDir((dir) => {
  const pending = blocks(codexStop(dir, asked(), "The question is pending."));
  assert.match(pending, /request_user_input_async/); assert.doesNotMatch(pending, /ASK WITHOUT A REPORT/, "no ask in the final, so (d) is silent: (b) alone");
  noRetired(pending, "(b)");
  // The label clears (b)...
  const labelled = blocks(codexStop(dir, asked(), ASK_NO_DIVIDER));
  assert.doesNotMatch(labelled, /request_user_input_async|STOP NOTICE OWED/, "(b) is cleared by the label");
  // ...and (d) still blocks it: an ask outside a report.
  assert.match(labelled, /ASK WITHOUT A REPORT/);
  assert.match(blocks(codexStop(dir, asked(), NEEDS_NO_DIVIDER)), /ASK WITHOUT A REPORT/, "a plain Needs-you ask clears (b), and (d) still blocks it");
  // (b) and (d) both: the divider is present but the Update line is missing and the section holds no ask.
  const both = blocks(codexStop(dir, asked(), `${ONE}\n\n${RECAP.join("\n")}\n\n---\n\n## Needs you\n\n**Nothing needed from you.**`));
  assert.match(both, /request_user_input_async/); assert.match(both, /REPORT INCOMPLETE/);
  assert.equal((both.match(/Then end the turn\./g) || []).length, 1);
  // A correct report with an ask passes (b) and (d).
  allows(codexStop(dir, asked(), report(["1. **Ship it?** **NEW** Reply `1 yes`.", "   a) yes", "   b) no"])), "(b) and (d) with a single plain ask");
  allows(codexStop(dir, asked(), CORRECT), "(b) and (d) with the labelled asks");
  // The Owner answered: the same labelled no-divider final is now an ordinary ask-without-report, still nudged once.
  assert.match(blocks(codexStop(dir, [...asked(), F.questionReply(T1, CALL)], ASK_NO_DIVIDER)), /ASK WITHOUT A REPORT/);
}));

test("Codex (c) is retired: an earlier labeled ask with no Owner message since does not nudge a waiting final, with or without a contract", () => withDir((dir) => {
  const early = [F.agentsMd(T0), F.taskStarted(T0), F.assistant(T0, "Waiting.\n\n**ACTION NEEDED:** run the build."), ...turn()];
  for (const [k, final] of Object.entries(WAITING_FINALS)) allows(codexStop(dir, early, final), `contract, waiting stop: ${k}`);
  withDir((bare) => allows(codexStop(bare, early, "Still waiting on the build.", { contract: false }), "dormant contract: nothing left of (c)"));
  allows(codexStop(dir, early, "No change: the recorded authorization blocker remains."), "the old (c) text for a heartbeat-style status");
  // The sensor source carries no (c): no C_REASON, no earlier-ask scan.
  const src = readFileSync(SENSOR, "utf8");
  assert.doesNotMatch(src, /C_REASON|earlierAsk|endsWithLabel|finals\.push/);
}));

// ---------- parity: the guard's duplicated detectors against the sensor's ----------
const CORPUS = [
  "", "Working.", "plain prose", "**ACTION NEEDED:** run x", "- **ACTION NEEDED:** run x", "1. **ACTION NEEDED:** run x", "**1) ACTION NEEDED:** run x", "**AUTHORIZATION NEEDED** approve", "**AUTHORIZATION NEEDED:** push",
  "**DECISION NEEDED:** old", "**KIT GAP-ACTION NEEDED:** gap", "**KIT GAP ACTION NEEDED:** x", "**QUESTION:** why", "**RECOMMENDATION:** x", "mid-line **ACTION NEEDED:** x", "ACTION NEEDED: not bold", "a\n- **QUESTION:** x",
  "## Needs you\n\n**Ship it?**", "## Needs you\n\n1. **Ship it?** Reply `1 yes`.", "## Needs you\n\n**1) Ship it?**", "## Needs you\n\n- **Ship it?** yes", "## Needs you\n\n**Nothing needed from you.**", "## Needs you\n\n**None.**",
  "## Needs you\n\n**Nothing needed from you.**\n\n2. **Second?** `2 yes`", "## Needs you\n\n```\n**Ship it?**\n```", "~~~\n## Needs you\n**Ship it?**\n~~~", "## Needs you\n\n---\n\n**Ship it?**", "## Needs you\n\n### Next\n**Ship it?**",
  "## Needs you\n\n1. **AUTHORIZATION NEEDED:** may I push. Reply `1 yes`.", "## Needs you\n\n**NOTE NEEDED:** nothing", "## needs  you  \n1. **Ship it?**", "## Needs you\n\n***\n", "## Needs you\n## Compliance check\n**Ship it?**",
  "## Needs you\n\n1. **NEW** **Ship it?** x", "## Needs you\n\n1. **Should I merge it?** Reply `1 yes`.\n   a) yes\n\n2. **ACTION NEEDED:** run this:\n\n```\ngit pull\n```", SECTION, "x\r\n## Needs you\r\n**Ship it?**\r\n",
];
test("an ask tagged NEW or open since is seen in either position; a tag with no question is no ask (both copies)", () => {
  const ask = (line) => `## Needs you\n\n${line}\n`;
  for (const f of [G.hasNeedsYouAsk, hasNeedsYouAsk]) {
    assert.equal(f(ask("1. **NEW** **Ship it?** Reply `1 yes`.")), true);
    assert.equal(f(ask("1. **open since 9:05 pm** **Ship it?** Reply `1 yes`.")), true);
    assert.equal(f(ask("1. **Ship it?** **NEW** Reply `1 yes`.")), true);
    assert.equal(f(ask("1. **NEW** **AUTHORIZATION NEEDED:** push it.")), true);
    assert.equal(f(ask("1. **NEW** Nothing to decide.")), false);
    assert.equal(f(ask("1. **NEW** **Nothing needed from you.**")), false);
    assert.equal(f(ask("**Nothing needed from you.** **NEW** **Ship it?**")), false, "only a tag span is skipped, never a statement");
  }
});

test("parity: the guard's duplicated hasLabel and hasNeedsYouAsk agree with the sensor's on a corpus (and on non-strings)", () => {
  assert.ok(CORPUS.length >= 35);
  for (const t of CORPUS) {
    assert.equal(G.hasLabel(t), hasLabel(t), `hasLabel ${JSON.stringify(t.slice(0, 60))}`);
    assert.equal(G.hasNeedsYouAsk(t), hasNeedsYouAsk(t), `hasNeedsYouAsk ${JSON.stringify(t.slice(0, 60))}`);
  }
  for (const t of [undefined, null, 5, {}, []]) { assert.equal(G.hasLabel(t), hasLabel(t)); assert.equal(G.hasNeedsYouAsk(t), hasNeedsYouAsk(t)); }
  // A sanity floor: the corpus holds both polarities of each detector, so agreement is not two constant functions.
  assert.ok(CORPUS.some((t) => G.hasLabel(t)) && CORPUS.some((t) => !G.hasLabel(t)));
  assert.ok(CORPUS.some((t) => G.hasNeedsYouAsk(t)) && CORPUS.some((t) => !G.hasNeedsYouAsk(t)));
  // The two source patterns are the same text.
  const pat = (file, name) => readFileSync(file, "utf8").split("\n").find((l) => l.startsWith(`const ${name} = `));
  for (const name of ["LABEL_LINE", "NEEDS_HEADING", "SECTION_END", "FENCE", "ASK_OPEN", "ASK_TAG", "ASK_LABEL"]) assert.equal(pat(GUARD, name), pat(SENSOR, name), name);
});

test("collision, Claude lane: the correct report passes narration and size with a non-short user prompt; without its divider it blocks once as an ask without a report", () => withDir((dir) => {
  allows(claudeRun(dir, { final: CORRECT }));
  allows(claudeRun(dir, { final: CORRECT, user: "ready to ship?" }), "even answering a short question: the report is under the size ceiling");
  assert.equal(hasOwnerDivider(WITHOUT, "Josh"), false, "the fixture really has no divider");
  const reason = blocks(claudeRun(dir, { final: WITHOUT }));
  assert.match(reason, /ASK WITHOUT A REPORT/);
  assert.doesNotMatch(reason, /narrates|SIZE MISMATCH/);
}));

test("collision, legacy two-line form: a report with it still passes both sensors", () => withDir((dir) => {
  assert.equal(hasOwnerDivider(CORRECT_LEGACY, "Josh"), true);
  allows(claudeRun(dir, { final: CORRECT_LEGACY }));
  allows(codexStop(dir, asked(), CORRECT_LEGACY), "(b)");
}));

test("collision, Codex lane: the correct report passes (b) and (d); without its divider it blocks once as an ask without a report", () => withDir((dir) => {
  allows(codexStop(dir, asked(), CORRECT), "(b) with an unanswered async ask");
  const reason = blocks(codexStop(dir, asked(), WITHOUT));
  assert.match(reason, /ASK WITHOUT A REPORT/);
  assert.doesNotMatch(reason, /STOP NOTICE OWED/, "(b) is satisfied by the labels, so only the report is owed");
}));

test("collision: a report with ONE plain ask and no label passes (b) and (d) after an async ask, and the Claude guard", () => withDir((dir) => {
  assert.equal(hasLabel(SINGLE), false, "precondition: no label anywhere in the fixture");
  allows(claudeRun(dir, { final: SINGLE }));
  allows(codexStop(dir, asked(), SINGLE), "(b) with a single plain ask");
  const noAsk = SINGLE.replace(/1\. \*\*Should I merge it\?\*\*.*\n.*\n.*$/, "**Nothing needed from you.**");
  assert.match(noAsk, /Nothing needed from you/);
  assert.match(blocks(codexStop(dir, asked(), noAsk)), /request_user_input_async/, "(b): an async ask with an empty Needs-you section still blocks");
}));

test("kill-pass: a second stop after either block never blocks again (no wedge), in both lanes", () => withDir((dir) => {
  allows(claudeRun(dir, { final: "Let me check the config.", payload: { stop_hook_active: true } }));
  allows(codexStop(dir, [...turn(), F.delegation(T1, F.ARCHITECT)], "Done.", { extra: { stop_hook_active: true } }));
}));

// ---------- R1 repair batch (v2.46.0), re-pointed at the v2.50.0 predicate ----------
test("R1-a: the Codex contract root follows --project-dir, so a session in a subdirectory is still checked", () => withDir((repo) => {
  const sub = path.join(repo, "packages", "app"); mkdirSync(sub, { recursive: true });
  const reason = blocks(codexStop(sub, turn(), ASK_NO_DIVIDER, { contractDir: repo, args: ["--project-dir", repo], extra: { cwd: sub } }));
  assert.match(reason, /ASK WITHOUT A REPORT/);
  allows(codexStop(sub, turn(), `Done.\n\n${SECTION}`, { contractDir: repo, args: ["--project-dir", repo], extra: { cwd: sub } }));
  allows(codexStop(sub, turn(), ASK_NO_DIVIDER, { contractDir: repo, args: [], extra: { cwd: sub } }), "without --project-dir the root is the session cwd, which holds no contract");
}));

test("R1-b: (d) runs only for the vscode and cli sources; mcp, unknown and missing are silent", () => withDir((dir) => {
  const none = ASK_NO_DIVIDER;
  for (const source of ["mcp", "unknown", "", null, 7]) allows(codexStop(dir, turn(), none, { meta: F.sessionMeta({ source }) }), `source ${JSON.stringify(source)}`);
  assert.match(blocks(codexStop(dir, turn(), none, { meta: F.sessionMeta({ source: "cli" }) })), /ASK WITHOUT A REPORT/, "cli is the TUI: checked");
  assert.match(blocks(codexStop(dir, turn(), none, { meta: F.sessionMeta({ source: "vscode" }) })), /ASK WITHOUT A REPORT/);
  allows(codexStop(dir, turn(), none, { meta: F.sessionMeta({ source: "cli", originator: "Claude Code" }) }), "the originator denies still apply");
}));

test("R1-c: every divider and report pattern is linear, in both lanes (each under 1 s)", () => {
  const bad = [`${STARS}\nINFORMATION FOR JOSH${" ".repeat(100000)}x`, "*".repeat(100000), `*INFORMATION FOR X${"*".repeat(100000)}a`, `*INFORMATION FOR JOSH${" ".repeat(100000)}x`, `*****\n${"#".repeat(50000)} INFORMATION FOR JOSH`, `${"*".repeat(50000)}${" ".repeat(50000)}INFORMATION FOR`, `**INFORMATION FOR JOSH${" *".repeat(50000)}x`,
    `${ONE}\nUpdate${" ".repeat(100000)}x`, `${ONE}\nUpdate 1${" ".repeat(100000)}x`, `${ONE}\n${" \t".repeat(50000)}Update 1 ·`, `${ONE}\nUpdate ${"9".repeat(100000)}`, `${ONE}\n##${" ".repeat(100000)}Needs you`, `## Needs you\n${"\t ".repeat(50000)}x\n${"**".repeat(50000)}`, `${"**ACTION NEEDED:** ".repeat(5000)}`];
  for (const t of bad) {
    for (const [name, fn] of [["hasOwnerDivider", () => hasOwnerDivider(t, "Josh")], ["lastDividerIndex", () => lastDividerIndex(t, "Josh")], ["hasOwnerDivider X", () => hasOwnerDivider(t, "X")], ["stopNudge", () => stopNudge(t, "Josh")], ["guard hasNeedsYouAsk", () => G.hasNeedsYouAsk(t)], ["guard hasLabel", () => G.hasLabel(t)]]) {
      const t0 = Date.now(); fn(); assert.ok(Date.now() - t0 < 1000, `${name} on ${JSON.stringify(t.slice(0, 30))}… took ${Date.now() - t0} ms`);
    }
  }
  // every accepted form still accepted
  for (const t of [ONE, `***INFORMATION FOR JOSH***`, `   ******* INFORMATION FOR JOSH ********   `, `${STARS}\n**INFORMATION FOR JOSH:**`, `${STARS}\n## INFORMATION FOR JOSH`]) assert.equal(hasOwnerDivider(t, "Josh"), true, t);
});

test("R1-c: both hooks, spawned, finish on the hostile inputs and still exit 0", () => withDir((dir) => {
  const hostile = `${STARS}\nINFORMATION FOR JOSH${" ".repeat(100000)}x\n**ACTION NEEDED:** x`;
  const t0 = Date.now();
  assert.match(blocks(claudeRun(dir, { final: hostile })), /ASK WITHOUT A REPORT/, "the padded line is no divider, and the label is an ask");
  assert.match(blocks(codexStop(dir, turn(), hostile)), /ASK WITHOUT A REPORT/);
  assert.ok(Date.now() - t0 < 20000);
}));

test("R1-g: a stale sibling (v2.45.0 or v2.49.0, no stopNudge) skips (d), says so on stderr, and exits 0", () => withDir((dir) => {
  for (const [rev, label] of [["4037608a4f4a26c5ca7295785bb9016d7ed6ddf1", "v2.45.0"], ["64061e29f7475f863bae91ee859ddb46bf9ef910", "v2.49.0"]]) {
    const old = gitShow(rev, "hooks/guard-owner-comms.mjs");
    const h = path.join(dir, `stale-${label}`, ".codex", "hooks"); mkdirSync(h, { recursive: true });
    writeFileSync(path.join(h, "guard-owner-comms.mjs"), old);
    for (const f of ["sensor-stop-notice.mjs", "payload-targets.mjs"]) copyFileSync(path.join(KIT, "hooks", f), path.join(h, f));
    const r = codexStop(dir, turn(), ASK_NO_DIVIDER, { script: path.join(h, "sensor-stop-notice.mjs") });
    allows(r, `${label}: (d) skipped`);
    assert.match(r.stderr, /guard-owner-comms\.mjs is stale/, label);
    const a = blocks(codexStop(dir, [...turn(), F.delegation(T1, F.ARCHITECT)], "Done.", { script: path.join(h, "sensor-stop-notice.mjs") }));
    assert.match(a, /STOP NOTICE OWED/, `${label}: (a) and (b) still run`);
  }
}));

test("R1-h: the divider spelled with the name in capitals always passes (Weiß, ﬁona), and the nudge texts teach that spelling", () => {
  for (const name of ["Weiß", "ﬁona", "Josh", "Mary Ann"]) {
    const taught = `*******INFORMATION FOR ${name.toUpperCase()}********`;
    assert.equal(hasOwnerDivider(taught, name), true, name);
    assert.ok(askWithoutReportReason(name).includes(taught), `${name}: the block text teaches exactly that spelling`);
    assert.equal(hasOwnerDivider(`${STARS}\nINFORMATION FOR ${name.toUpperCase()}`, name), true, `${name} legacy`);
    assert.equal(stopNudge(`${taught}\n${UPD}\n\n---\n\n## Needs you\n\nx`, name), null, `${name}: a complete report passes`);
  }
  assert.equal(hasOwnerDivider("*******INFORMATION FOR OTHER********", "Weiß"), false);
});

// ---------- mixed versions during rollout (executed against the base hooks; see the release note) ----------
test("mixed versions: a v2.49.0 guard passes a v2.50.0 report (it has the divider) but still nudges a waiting stop, so the global rule files are swapped last", () => withDir((dir) => {
  const old = gitShow("64061e29f7475f863bae91ee859ddb46bf9ef910", "hooks/guard-owner-comms.mjs");
  const h = path.join(dir, "old"); mkdirSync(h, { recursive: true });
  writeFileSync(path.join(h, "guard-owner-comms.mjs"), old);
  const run = (final) => { armed(dir); const file = path.join(dir, "t.jsonl"); writeFileSync(file, [{ type: "user", message: { role: "user", content: "please build it and tell me when it is finished, in full detail" } }, { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: final }] } }].map((e) => JSON.stringify(e)).join("\n") + "\n");
    return spawn(path.join(h, "guard-owner-comms.mjs"), { session_id: "s", transcript_path: file, cwd: dir, hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: final }, { CLAUDE_PROJECT_DIR: dir }, dir); };
  allows(run(SECTION), "a v2.50.0 report has the divider, so the v2.49.0 hook passes it");
  assert.match(blocks(run("Working.")), /OWNER DIVIDER MISSING/, "the v2.49.0 hook still nudges a waiting stop: the Owner side must swap the global rule last");
}));


// ====================================================================================================================
// v2.50.0 round 2 (R1-R4): fence-aware report boundary, the payload's final message, detectors, linear fence stripping.
// ====================================================================================================================
const OPENER_BLOCK = ["```", ONE, "Update <n> · <time> · everything since your message at <time>.", "```"];
const QUOTED = report(["1. **NEW** **ACTION NEEDED:** paste the new opener into your rules file.", "", ...OPENER_BLOCK]);

test("R1: a complete report that quotes the opener in a paste block passes in both lanes; a wholly fenced report passes; a missing Update line still nudges", () => withDir((dir) => {
  assert.equal(hasOwnerDivider(QUOTED, "Josh"), true);
  assert.ok(lastDividerIndex(QUOTED, "Josh") > QUOTED.split("\n").indexOf("```"), "precondition: lastDividerIndex lands INSIDE the fence (the old boundary)");
  assert.equal(stopNudge(QUOTED, "Josh"), null, "the quoted opener does not hide the real report");
  allows(claudeRun(dir, { final: QUOTED }), "Claude lane");
  allows(codexStop(dir, turn(), QUOTED), "Codex lane");
  // a fenced quote placed BEFORE the real divider
  const before = [...OPENER_BLOCK, "", report(["**Nothing needed from you.**"])].join("\n");
  assert.equal(stopNudge(before, "Josh"), null);
  allows(claudeRun(dir, { final: before })); allows(codexStop(dir, turn(), before));
  // the whole report inside one fence (every divider is fenced): the fallback keeps it passing
  const whole = ["```", report(["**Nothing needed from you.**"]), "```"].join("\n");
  assert.equal(stopNudge(whole, "Josh"), null);
  allows(claudeRun(dir, { final: whole })); allows(codexStop(dir, turn(), whole));
  // a fenced divider quote AND a missing Update line: still nudged, in both lanes; a quoted FILLED Update line cannot stand in for the real one
  const noUpd = report(["1. **NEW** **ACTION NEEDED:** paste this.", "", ...OPENER_BLOCK], [ONE]);
  assert.match(stopNudge(noUpd, "Josh") ?? "", /REPORT INCOMPLETE.*lacks its `Update/);
  assert.match(blocks(claudeRun(dir, { final: noUpd })), /REPORT INCOMPLETE/);
  assert.match(blocks(codexStop(dir, turn(), noUpd)), /REPORT INCOMPLETE/);
  const filled = report(["1. **NEW** **ACTION NEEDED:** paste this.", "", "```", ONE, "Update 1 · 9:00 AM · everything since your message at 8:00 AM.", "```"], [ONE]);
  assert.match(stopNudge(filled, "Josh") ?? "", /lacks its `Update/, "an Update line inside a fence is not the report's");
  // and a missing Needs-you heading with a quote present
  assert.match(stopNudge(`${ONE}\n${UPD}\n\n${RECAP[0]}\n\n${OPENER_BLOCK.join("\n")}`, "Josh") ?? "", /lacks its `## Needs you`/);
}));

test("R2: the payload's last_assistant_message IS the final message; the nudge runs before and without the transcript", () => withDir((dir) => {
  const user = { type: "user", message: { role: "user", content: "please build the check and tell me when you are finished with it, in full" } };
  const pre = { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Let me check the config and report back." }] } };
  const tool = { type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "ls" } }] } };
  const result = { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "ok" }] } };
  // (a) an EMPTY final after a tool call must not read an earlier preamble as the final: a waiting stop passes
  allows(claudeRun(dir, { final: "", rows: [user, pre, tool, result] }), "empty final + earlier preamble in the transcript");
  allows(claudeRun(dir, { final: "Working.", rows: [user, pre, tool, result] }), "Working. + earlier preamble");
  // (b) a labeled ask in the payload and a transcript holding only tool rows: the report nudge still runs
  assert.match(blocks(claudeRun(dir, { final: ASK_NO_DIVIDER, rows: [user, tool, result] })), /ASK WITHOUT A REPORT/);
  assert.match(blocks(claudeRun(dir, { final: ASK_NO_DIVIDER, rows: [] })), /ASK WITHOUT A REPORT/, "an empty transcript");
  // …and with no transcript_path at all
  assert.match(blocks(claudeRun(dir, { final: ASK_NO_DIVIDER, payload: { transcript_path: undefined } })), /ASK WITHOUT A REPORT/);
  allows(claudeRun(dir, { final: "Working.", payload: { transcript_path: undefined } }), "no transcript_path, a waiting final");
  allows(claudeRun(dir, { final: SECTION, payload: { transcript_path: undefined } }), "no transcript_path, a complete report");
  // the payload's final feeds the narration and size checks even when the transcript's own last text differs
  const done = { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Done." }] } };
  assert.match(blocks(claudeRun(dir, { final: "Let me check the config and report back.", rows: [user, done] })), /narrates the work/, "narration is read from the payload");
  const short = { type: "user", message: { role: "user", content: "ready to ship?" } };
  assert.match(blocks(claudeRun(dir, { final: "word ".repeat(400), rows: [short, done] })), /SIZE MISMATCH/, "size is read from the payload");
  // a legacy transcript-only payload (no last_assistant_message) still gets the rule-1 checks, and no report nudge
  assert.match(blocks(claudeRun(dir, { final: "Let me check the config and report back.", payload: { last_assistant_message: undefined } })), /narrates the work/);
  allows(claudeRun(dir, { final: ASK_NO_DIVIDER, payload: { last_assistant_message: undefined } }), "no payload final: the nudge cannot run");
  // the truthy stop_hook_active rule is unchanged
  allows(claudeRun(dir, { final: ASK_NO_DIVIDER, payload: { stop_hook_active: true, transcript_path: undefined } }));
  // the dormant contract still allows before anything else
  withDir((bare) => allows(claudeRun(bare, { final: ASK_NO_DIVIDER, contract: false, payload: { transcript_path: undefined } }), "no contract: dormant"));
}));

test("R3: hasLabel skips fenced lines and accepts a leading NEW / open since tag; a quoted label is no ask in either lane", () => withDir((dir) => {
  for (const f of [G.hasLabel, hasLabel]) {
    assert.equal(f("```\n**ACTION NEEDED:** x\n```"), false, "fenced label");
    assert.equal(f("~~~\n**AUTHORIZATION NEEDED:** x\n~~~"), false, "tilde-fenced label");
    assert.equal(f("```\nx\n```\n**ACTION NEEDED:** y"), true, "a label after a closed fence");
    assert.equal(f("1. **NEW** **ACTION NEEDED:** run x"), true);
    assert.equal(f("**open since 9:05 pm** **AUTHORIZATION NEEDED:** push"), true);
    assert.equal(f("- **NEW** **QUESTION:** old form, tagged"), true);
    assert.equal(f("**NEW** nothing else"), false);
    assert.equal(f("**NEW** of **ACTION NEEDED:** mid-line"), false);
  }
  const fencedLabel = "Working. For reference the rule reads:\n\n```\n**ACTION NEEDED:** opens a step they must take themselves.\n```";
  assert.equal(stopNudge(fencedLabel, "Josh"), null);
  allows(claudeRun(dir, { final: fencedLabel }), "Claude: a quoted label in a waiting stop");
  allows(codexStop(dir, turn(), fencedLabel), "Codex: a quoted label in a waiting stop");
  // Codex (b): a fenced label does not clear an unanswered async ask
  const nothingPlusQuote = report(["**Nothing needed from you.**", "", "```", "**ACTION NEEDED:** quoted", "```"]);
  assert.match(blocks(codexStop(dir, asked(), nothingPlusQuote)), /request_user_input_async/);
  // a tagged label with no Needs-you heading is still an ask without a report
  assert.match(stopNudge("1. **NEW** **ACTION NEEDED:** run x", "Josh") ?? "", /ASK WITHOUT A REPORT/);
}));

test("R3: a bold question that wraps across source lines is an ask; the paragraph is bounded; a statement is not", () => withDir((dir) => {
  const ask = (s) => `## Needs you\n\n${s}\n`;
  for (const f of [G.hasNeedsYouAsk, hasNeedsYouAsk]) {
    assert.equal(f(ask("1. **NEW** **Should I merge\n   it?** Reply `1 yes`.")), true, "wrapped, tagged");
    assert.equal(f(ask("1. **Should I merge\n   it?** Reply `1 yes`.")), true, "wrapped, untagged");
    assert.equal(f(ask("1. **NEW** **Should I merge\n   the whole\n   thing now?** Reply.")), true, "wrapped over three lines");
    assert.equal(f(ask("1. **NEW** **Nothing to decide\n   here** all fine.")), false, "a wrapped statement");
    assert.equal(f(ask("1. **Status\n\n   it?**")), false, "a blank line ends the paragraph");
    assert.equal(f(ask("1. **Done\n2. it?**")), false, "the next list marker ends the paragraph");
    assert.equal(f(ask("1. **Done\n```\nit?** x\n```")), false, "a fence ends the paragraph");
    assert.equal(f(ask(`1. **Should I merge\n${"x\n".repeat(10)}it?** y`)), false, "the paragraph is bounded");
    assert.equal(f(ask("**Nothing needed from you.**\n**Ship it?**")), true, "a second line that opens with bold is its own ask");
    assert.equal(f("## Needs you\n\n1. **NEW** **Should I merge\n---\nit?**"), false, "a section end ends the paragraph");
  }
  const wrapped = report(["1. **NEW** **Should I merge", "   it?** Reply `1 yes`. I recommend yes."]);
  assert.equal(stopNudge(wrapped, "Josh"), null);
  allows(codexStop(dir, asked(), wrapped), "(b): a wrapped ask clears it inside a complete report");
  assert.match(stopNudge("## Needs you\n\n1. **NEW** **Should I merge\n   it?** Reply.", "Josh") ?? "", /ASK WITHOUT A REPORT/, "no divider: a wrapped ask is an ask");
}));

test("R3: the parity corpus carries every new shape (both polarities) and the two copies agree", () => {
  const more = [
    "```\n**ACTION NEEDED:** x\n```", "~~~\n**AUTHORIZATION NEEDED:** x\n~~~", "```\nx\n```\n**ACTION NEEDED:** y", "1. **NEW** **ACTION NEEDED:** run x", "**open since 9:05 pm** **AUTHORIZATION NEEDED:** push",
    "- **NEW** **QUESTION:** old", "**NEW** nothing else", "**NEW** of **ACTION NEEDED:** mid-line", "## Needs you\n\n1. **NEW** **Should I merge\n   it?** Reply `1 yes`.", "## Needs you\n\n1. **Should I merge\n   it?** Reply.",
    "## Needs you\n\n1. **NEW** **Nothing to decide\n   here** fine.", "## Needs you\n\n1. **Status\n\n   it?**", "## Needs you\n\n1. **Done\n2. it?**", "## Needs you\n\n1. **Done\n```\nit?** x\n```", "## Needs you\n\n**Nothing needed from you.**\n**Ship it?**",
    `## Needs you\n\n1. **Should I merge\n${"x\n".repeat(10)}it?** y`, "## Needs you\n\n1. **NEW** **Should I merge\n---\nit?**", QUOTED, "**QUESTION** of scope settled; tests pass.",
  ];
  for (const t of more) {
    assert.equal(G.hasLabel(t), hasLabel(t), `hasLabel ${JSON.stringify(t.slice(0, 60))}`);
    assert.equal(G.hasNeedsYouAsk(t), hasNeedsYouAsk(t), `hasNeedsYouAsk ${JSON.stringify(t.slice(0, 60))}`);
  }
  assert.ok(more.some((t) => G.hasLabel(t)) && more.some((t) => !G.hasLabel(t)));
  assert.ok(more.some((t) => G.hasNeedsYouAsk(t)) && more.some((t) => !G.hasNeedsYouAsk(t)));
  const pat = (file, name) => readFileSync(file, "utf8").split("\n").find((l) => l.startsWith(`const ${name} = `));
  for (const name of ["LABEL_LINE", "FENCE", "NEEDS_HEADING", "SECTION_END", "ASK_OPEN", "ASK_TAG", "ASK_LABEL", "LIST_MARKER"]) assert.equal(pat(GUARD, name), pat(SENSOR, name), name);
  const body = (file) => { const s = readFileSync(file, "utf8"); const a = s.indexOf("export function hasNeedsYouAsk"); return s.slice(a, s.indexOf("\n}\n", a)); };
  assert.equal(body(GUARD), body(SENSOR), "the two hasNeedsYouAsk bodies are the same text");
  const lab = (file) => { const s = readFileSync(file, "utf8"); const a = s.indexOf("function labelIn"); return s.slice(a, s.indexOf("\n}\n", a)); };
  assert.equal(lab(GUARD), lab(SENSOR), "the two labelIn bodies are the same text");
});

// ---------- R4: linear fence stripping ----------
const oldStrip = (s) => s
  .replace(/^[ \t]*```[\s\S]*?^[ \t]*```[ \t]*$/gm, " ")
  .replace(/^[ \t]*~~~[\s\S]*?^[ \t]*~~~[ \t]*$/gm, " ")
  .replace(/```[\s\S]*?```/g, " ");
test("R4: stripFences gives the same result as the lazy regexes it replaced, on well-formed and odd input (fixed cases and a seeded fuzz)", () => {
  const fixed = ["", "plain", "```\ncode\n```", "a\n```\ncode\n```\nb", "```py\nx\n```\n", "  ```\nx\n  ```  \n", "~~~\nx\n~~~", "~~~\n```\nx\n```\n~~~", "```\nunterminated\ntext", "x\n```\nunterminated", "``` inline ``` and ``` more ```",
    "a ```b``` c ```d", "```\n```", "```\n\n```", "````\nx\n````", "```\nx\n````\ny\n```", "~~~\nx\n```\nz\n~~~", "```a\n```b\n```", "text ``` mid\nline ```\n", "```\r\nx\r\n```\r\ny", "```\nx\n```\n```\ny\n```", "```\nx\n```\nafter\n```\nunterminated"];
  for (const s of fixed) assert.equal(stripFences(s), oldStrip(s), JSON.stringify(s));
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const pieces = ["```", "~~~", "  ```", "\t~~~", "text", "``` x", "```py", "", "a ``` b ``` c", "**bold**", "~~~ x", "````", "  ~~~  ", "x"];
  for (let n = 0; n < 600; n++) {
    const lines = Array.from({ length: 1 + rnd(9) }, () => pieces[rnd(pieces.length)]);
    const s = lines.join(n % 7 === 0 ? "\r\n" : "\n");
    assert.equal(stripFences(s), oldStrip(s), `fuzz ${n}: ${JSON.stringify(s)}`);
  }
});

test("R4: hostile finals run in linear time at process level in both lanes (each under 2 s) and still exit 0", () => withDir((dir) => {
  const cases = { fence: "```x\n".repeat(80000), tilde: "~~~x\n".repeat(80000), inline: "``` a ".repeat(100000), spaces: " ".repeat(100000) + "x", stars: "*".repeat(100000), mixed: "```x\n~~~y\n".repeat(40000) };
  for (const [k, final] of Object.entries(cases)) {
    const t0 = Date.now();
    claudeRun(dir, { final });     // exit 0 asserted inside spawn
    const ms = Date.now() - t0;
    assert.ok(ms < 2000, `Claude guard on ${k} took ${ms} ms`);
    const t1 = Date.now();
    codexStop(dir, turn(), final);
    assert.ok(Date.now() - t1 < 2000, `Codex sensor on ${k} took ${Date.now() - t1} ms`);
  }
  for (const s of ["```x\n".repeat(2000), "~~~x\n".repeat(2000), "```x\n~~~y\n".repeat(1000)]) assert.equal(stripFences(s), oldStrip(s), "a smaller hostile input still matches the old result");
}));
