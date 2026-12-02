// workflow-kit v2.50.0 KIT-OWNER-UPDATES, round 3 (Architect ruling D-409): the Stop hooks check PRESENCE ONLY and never shape a report.
//   · the Claude guard (hooks/guard-owner-comms.mjs): the rule-1 narration and size checks, skipped for a message that carries the Owner's divider,
//     reading the Stop payload's own final message; it no longer asks any message for a divider;
//   · the Codex sensor (hooks/sensor-stop-notice.mjs): a waiting stop is never nudged (the divider check (d) and trigger (c) are removed);
//     trigger (b) is in tests/stop-notice.test.mjs;
//   · the divider predicate and the linear fence stripper the guard keeps.
// Silent-failure surface, so every run asserts exit 0 (a crash is not an allow). No test calls a real Codex or Claude CLI.

import { spawnSync, execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasOwnerDivider, lastDividerIndex, stripFences } from "../hooks/guard-owner-comms.mjs";
import * as F from "./stop-notice-fixtures.mjs";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GUARD = path.join(KIT, "hooks", "guard-owner-comms.mjs");
const SENSOR = path.join(KIT, "hooks", "sensor-stop-notice.mjs");
const T1 = "01a0f4b0-ddaa-7820-ae21-1a5b2b480dc0", T0 = "01a0f490-e119-75c3-b726-41d2c914c51c";
const STARS = "*********************";
const ONE = "*******INFORMATION FOR JOSH********";
const UPD = "Update 3 · 14:05 · everything since your message at 13:40.";
const RECAP = ["- **What we're working on and why: the report check.** It keeps your screen readable.", "- **What's done: the check is built.** A waiting stop passes.", "- **Where we are: nothing is pushed.** The ask below unblocks the push."];
const report = (needs, head = [ONE, UPD]) => [...head, "", ...RECAP, "", "---", "", "## Needs you", "", ...needs].join("\n");
const SECTION = report(["**Nothing needed from you.**"]);
// A correct report far past the 350-word size ceiling, and the same text with its divider line removed.
const LONG_REPORT = [ONE, UPD, "", "- **What's done: a long account.** " + "word ".repeat(400), "", "---", "", "## Needs you", "", "**Nothing needed from you.**"].join("\n");
const LONG_NO_DIVIDER = LONG_REPORT.split("\n").filter((l) => l !== ONE).join("\n");
const ASK_NO_REPORT = "Status.\n\n**ACTION NEEDED:** run the build in the primary clone.";
const FENCED_QUOTES = ["Working. For reference:", "", "```", ONE, "Update <n> · <time> · everything since your message at <time>.", "**ACTION NEEDED:** quoted", "## Needs you", "```"].join("\n");
const WAITING_FINALS = { empty: "", working: "Working.", status: "The test run is still going.", "fenced quotes": FENCED_QUOTES, "ask with no report": ASK_NO_REPORT, "report without Update line": report(["**Nothing needed from you.**"], [ONE]), "divider only": `${ONE}\n\n${RECAP[0]}` };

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
// A test that reads an OLD hook from git must FAIL, never pass vacuously, when the base object is absent (a shallow clone, a copy without .git).
function gitShow(rev, file) {
  try { execFileSync("git", ["-C", KIT, "cat-file", "-e", `${rev}^{commit}`], { stdio: "ignore" }); } catch { assert.fail(`base commit ${rev} is not in this checkout: fetch full history (git fetch --unshallow); this test reads the old hook from it`); }
  return execFileSync("git", ["-C", KIT, "show", `${rev}:${file}`], { encoding: "utf8" });
}
const blocks = (r) => { assert.notEqual(r.stdout, "", "expected a block"); const j = JSON.parse(r.stdout); assert.equal(j.decision, "block"); return j.reason; };
const allows = (r, why) => assert.equal(r.stdout, "", why || "expected silence");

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

// ---------- fixtures for the removed shape checks: asks with no report, which no hook nudges any more ----------
const ASK_NO_DIVIDER = "Status.\n\n**ACTION NEEDED:** run the build in the primary clone.";
const NEEDS_NO_DIVIDER = "Waiting.\n\n## Needs you\n\n1. **Should I merge it?** Reply `1 yes`. I recommend yes: the suite is green.";


// ---------- Claude lane ----------
function claudeRun(dir, { final, user = "please build the divider check and then tell me when you are finished with it, in full", extra = {}, payload = {}, env = {}, transcript = true, contract = true, rows = null }) {
  if (contract) armed(dir);
  const file = path.join(dir, "transcript.jsonl");
  if (transcript) writeFileSync(file, (rows ?? [{ type: "user", message: { role: "user", content: user } }, { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: final }] } }]).map((e) => JSON.stringify(e)).join("\n") + "\n");
  // The REAL Claude Code 2.1.312 Stop payload (PM probe, 2026-11-21): a main-session Stop carries no agent_id and no agent_type.
  const base = { session_id: "s", transcript_path: file, cwd: dir, scratchpad_dir: path.join(dir, "scratch"), prompt_id: "p", permission_mode: "default", effort: { level: "medium" }, hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: final, background_tasks: [], session_crons: [] };
  return spawn(GUARD, { ...base, ...extra, ...payload }, { CLAUDE_PROJECT_DIR: dir, ...env }, dir);
}

test("Claude lane: a stop is never nudged for shape: waiting stops, an ask with no report, a report with no Update line or no Needs-you, quoted dividers", () => withDir((dir) => {
  for (const [k, final] of Object.entries(WAITING_FINALS)) allows(claudeRun(dir, { final }), `never nudged: ${k}`);
  allows(claudeRun(dir, { final: `Done.\n\n${SECTION}` }), "a complete report");
  allows(claudeRun(dir, { final: "Working." }, ), "Working.");
}));

test("Claude lane: the size check is skipped for a message with the divider and still fires without it; narration above a divider is not nudged", () => withDir((dir) => {
  const short = "ready to ship?";
  allows(claudeRun(dir, { final: LONG_REPORT, user: short }), "a long correct report passes a short-question prompt");
  assert.equal(hasOwnerDivider(LONG_NO_DIVIDER, "Josh"), false, "precondition: the control text has no divider");
  const r = blocks(claudeRun(dir, { final: LONG_NO_DIVIDER, user: short }));
  assert.match(r, /SIZE MISMATCH/);
  assert.match(r, /in the report's first bullet \(rule 10\)/);
  // narration
  const narr = "Let me check the config and report back.";
  allows(claudeRun(dir, { final: `${narr}\n\n${SECTION}` }), "narration above a divider is not nudged");
  assert.match(blocks(claudeRun(dir, { final: narr })), /narrates the work/);
  assert.match(blocks(claudeRun(dir, { final: `${narr}\n\n${ASK_NO_REPORT}` })), /narrates the work/, "no divider: the base rule-1 check still reads it");
  // the legacy two-line divider also marks a report
  allows(claudeRun(dir, { final: LONG_REPORT.replace(ONE, `${STARS}\nINFORMATION FOR JOSH`), user: short }));
  // a divider for another name marks nothing
  assert.match(blocks(claudeRun(dir, { final: LONG_REPORT.replace(ONE, "*******INFORMATION FOR MARY********"), user: short })), /SIZE MISMATCH/);
}));

test("Claude lane: the follow-up text under a rule-1 block is true under rule 10 and carries no retired text", () => withDir((dir) => {
  const r = blocks(claudeRun(dir, { final: "Let me check the config and report back." }));
  assert.match(r, /Cut the narration and the unrequested inventory; offer it in one clause\. Do not apologise or explain the correction; just send the better answer\./, "the base sentences are unchanged");
  assert.match(r, /must follow rule 10 of core\/OWNER_COMMS\.md: a stop that only waits on your own work writes nothing, or the one word Working\.; a stop for Josh is one report/);
  for (const re of [/numbers permanent/i, /No change since my last message/, /Still working/i, /## Compliance check/, /last thing in the message/, /OWNER DIVIDER MISSING/, /ASK WITHOUT/, /REPORT INCOMPLETE/]) assert.doesNotMatch(r, re, String(re));
}));

test("Claude lane: the Stop payload's last_assistant_message IS the final message; an empty waiting stop after tool calls passes; an unreadable or absent transcript passes", () => withDir((dir) => {
  const user = { type: "user", message: { role: "user", content: "please build the check and tell me when you are finished with it, in full" } };
  const pre = { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Let me check the config and report back." }] } };
  const tool = { type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "ls" } }] } };
  const result = { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "ok" }] } };
  allows(claudeRun(dir, { final: "", rows: [user, pre, tool, result] }), "empty final + an earlier preamble in the transcript");
  allows(claudeRun(dir, { final: "Working.", rows: [user, pre, tool, result] }), "Working. + an earlier preamble");
  const done = { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Done." }] } };
  assert.match(blocks(claudeRun(dir, { final: "Let me check the config and report back.", rows: [user, done] })), /narrates the work/, "narration is read from the payload, not the transcript's last text");
  const short = { type: "user", message: { role: "user", content: "ready to ship?" } };
  assert.match(blocks(claudeRun(dir, { final: "word ".repeat(400), rows: [short, done] })), /SIZE MISMATCH/, "size is read from the payload");
  allows(claudeRun(dir, { final: "word ".repeat(400), transcript: false, payload: { transcript_path: path.join(dir, "absent.jsonl") } }), "absent transcript file");
  allows(claudeRun(dir, { final: "Let me check the config.", payload: { transcript_path: undefined } }), "no transcript_path");
  // a legacy transcript-only payload (no last_assistant_message) still gets the rule-1 checks
  assert.match(blocks(claudeRun(dir, { final: "Let me check the config and report back.", payload: { last_assistant_message: undefined } })), /narrates the work/);
  allows(claudeRun(dir, { final: ASK_NO_REPORT, payload: { last_assistant_message: undefined } }), "transcript-only: an ask with no report is not checked");
}));

test("Claude lane: the second stop, a subagent event, a Stop with agent_id, a dormant contract, malformed input and the off switch allow; exit 0 always", () => withDir((dir) => {
  const final = "Let me check the config and report back.";
  assert.match(blocks(claudeRun(dir, { final })), /narrates the work/);   // the same input does block: the silences below are the guards, not a dead hook
  allows(claudeRun(dir, { final, payload: { stop_hook_active: true } }), "second stop");
  allows(spawn(GUARD, "", { CLAUDE_PROJECT_DIR: dir }, dir), "empty stdin");
  allows(spawn(GUARD, "not json {", { CLAUDE_PROJECT_DIR: dir }, dir), "malformed stdin");
  allows(spawn(GUARD, "null", { CLAUDE_PROJECT_DIR: dir }, dir), "null");
  allows(claudeRun(dir, { final, env: { WORKFLOW_KIT_COMMS_GUARD: "false" } }), "off switch");
  withDir((bare) => allows(claudeRun(bare, { final, contract: false }), "no contract: dormant"));
  withDir((bare) => { mkdirSync(path.join(bare, "core"), { recursive: true }); writeFileSync(path.join(bare, "core", "OWNER_COMMS.md"), "# x\n\n## How to talk to {{OWNER_NAME}} — Owner, not a developer\n"); allows(claudeRun(bare, { final, contract: false }), "unfilled placeholder"); });
}));

// ---------- Codex lane: a waiting stop is never nudged (the divider check (d) and trigger (c) are removed) ----------
function codexStop(dir, lines, final, { extra = {}, env = {} } = {}) {
  armed(dir);
  const file = path.join(dir, "rollout.jsonl");
  writeFileSync(file, F.transcript(F.sessionMeta(), ...lines, F.assistant(T1, final)));
  return spawn(SENSOR, { session_id: "s", turn_id: T1, transcript_path: file, cwd: dir, hook_event_name: "Stop", model: "gpt-test", permission_mode: "default", stop_hook_active: false, last_assistant_message: final, ...extra }, env, os.tmpdir(), ["--project-dir", dir]);
}
const turn = (t = T1) => [F.agentsMd(t), F.taskStarted(t)];

test("Codex lane: a waiting stop is never nudged for shape, in any session shape, with or without a contract, and after an earlier labeled ask", () => withDir((dir) => {
  const early = [F.agentsMd(T0), F.taskStarted(T0), F.assistant(T0, "Waiting.\n\n**ACTION NEEDED:** run the build."), ...turn()];
  for (const [k, final] of Object.entries(WAITING_FINALS)) {
    allows(codexStop(dir, turn(), final), `never nudged: ${k}`);
    allows(codexStop(dir, early, final), `after an earlier labeled ask with no Owner message since: ${k}`);
  }
  allows(codexStop(dir, turn(), `Done.\n\n${SECTION}`), "a complete report");
  withDir((bare) => allows(spawn(SENSOR, JSON.stringify({ hook_event_name: "Stop", turn_id: T1, transcript_path: path.join(bare, "x"), stop_hook_active: false, last_assistant_message: "Working." }), {}, bare), "no contract, no transcript"));
  allows(codexStop(dir, turn(), ASK_NO_REPORT, { env: { WORKFLOW_KIT_STOP_NOTICE_SENSOR: "false" } }), "off switch");
}));

test("mixed versions: the v2.49.0 guard still forces a divider on every stop, so the Owner's global rule files are swapped last", () => withDir((dir) => {
  const old = gitShow("64061e29f7475f863bae91ee859ddb46bf9ef910", "hooks/guard-owner-comms.mjs");
  const h = path.join(dir, "old"); mkdirSync(h, { recursive: true });
  writeFileSync(path.join(h, "guard-owner-comms.mjs"), old);
  const run = (final) => { armed(dir); const file = path.join(dir, "t.jsonl"); writeFileSync(file, [{ type: "user", message: { role: "user", content: "please build it and tell me when it is finished, in full detail" } }, { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: final }] } }].map((e) => JSON.stringify(e)).join("\n") + "\n");
    return spawn(path.join(h, "guard-owner-comms.mjs"), { session_id: "s", transcript_path: file, cwd: dir, hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: final }, { CLAUDE_PROJECT_DIR: dir }, dir); };
  allows(run(SECTION), "a v2.50.0 report has the divider, so the v2.49.0 hook passes it");
  assert.match(blocks(run("Working.")), /OWNER DIVIDER MISSING/);
  allows(claudeRun(dir, { final: "Working." }), "the v2.50.0 hook passes the same waiting stop");
}));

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

test("the divider predicate is linear on hostile input (each under 1 s) and every accepted form is still accepted", () => {
  const bad = [`${STARS}\nINFORMATION FOR JOSH${" ".repeat(100000)}x`, "*".repeat(100000), `*INFORMATION FOR X${"*".repeat(100000)}a`, `*INFORMATION FOR JOSH${" ".repeat(100000)}x`, `*****\n${"#".repeat(50000)} INFORMATION FOR JOSH`, `${"*".repeat(50000)}${" ".repeat(50000)}INFORMATION FOR`, `**INFORMATION FOR JOSH${" *".repeat(50000)}x`];
  for (const t of bad) for (const [name, fn] of [["hasOwnerDivider", () => hasOwnerDivider(t, "Josh")], ["lastDividerIndex", () => lastDividerIndex(t, "Josh")]]) {
    const t0 = Date.now(); fn(); assert.ok(Date.now() - t0 < 1000, `${name} on ${JSON.stringify(t.slice(0, 30))}… took ${Date.now() - t0} ms`);
  }
  for (const t of [ONE, `***INFORMATION FOR JOSH***`, `   ******* INFORMATION FOR JOSH ********   `, `${STARS}\n**INFORMATION FOR JOSH:**`, `${STARS}\n## INFORMATION FOR JOSH`]) assert.equal(hasOwnerDivider(t, "Josh"), true, t);
  for (const name of ["Weiß", "ﬁona", "Josh", "Mary Ann"]) assert.equal(hasOwnerDivider(`*******INFORMATION FOR ${name.toUpperCase()}********`, name), true, name);
});
