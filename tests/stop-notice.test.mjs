// workflow-kit — tests for the Codex Stop sensor (hooks/sensor-stop-notice.mjs). Silent-failure surface, so BOTH polarities:
//   · every bad input is ALLOWED (exit 0, EMPTY stdout);
//   · a real block names the thread and the four fields, and fires ONCE (stop_hook_active ⇒ allow);
//   · each trigger blocks on its positive and stays silent on its negative;
//   · init registers the Stop entry exactly once, and --force does not duplicate it.
// Transcript records come from tests/stop-notice-fixtures.mjs, which copies the shapes of real Codex rollouts.

import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { REPORT_MARK } from "../hooks/sensor-stop-notice.mjs";
import * as F from "./stop-notice-fixtures.mjs";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = path.join(KIT, "hooks", "sensor-stop-notice.mjs");
const T1 = "01a0f4b0-ddaa-7820-ae21-1a5b2b480dc0";   // the turn being stopped
const T0 = "01a0f490-e119-75c3-b726-41d2c914c51c";   // an earlier turn
const CALL = "call_CVaRgrUcdfM4FMOHnSWkUTF7";

function cleanEnv(extra = {}) {
  const e = { ...process.env };
  delete e.NODE_OPTIONS;
  for (const k of Object.keys(e)) if (k.startsWith("NODE_TEST") || k.startsWith("WORKFLOW_KIT_STOP")) delete e[k];
  return { ...e, ...extra };
}
function withDir(fn) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-stop-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
function run(payload, env = {}) {
  const r = spawnSync(process.execPath, [HOOK], { encoding: "utf8", input: typeof payload === "string" ? payload : JSON.stringify(payload), env: cleanEnv(env) });
  assert.equal(r.status, 0, `exit 0 on every path: ${r.stderr}`);
  return r;
}
// Writes the transcript, runs the hook with a Stop payload shaped like the observed one.
function stop(dir, lines, final, extra = {}, env = {}) {
  const file = path.join(dir, "rollout.jsonl");
  writeFileSync(file, F.transcript(...lines, F.assistant(T1, final)));
  return run({ session_id: "s", turn_id: T1, transcript_path: file, cwd: dir, hook_event_name: "Stop", model: "gpt-test", permission_mode: "default", stop_hook_active: false, last_assistant_message: final, ...extra }, env);
}
const blocks = (r) => { assert.notEqual(r.stdout, "", "expected a block"); const j = JSON.parse(r.stdout); assert.equal(j.decision, "block"); return j.reason; };
const allows = (r, why) => assert.equal(r.stdout, "", why || "expected silence");
const start = (turn = T1) => [F.agentsMd(turn), F.taskStarted(turn)];

test("every bad input is ALLOWED: empty, non-JSON, wrong shapes, missing/unreadable/symlinked/garbled transcripts, no turn start, turn mismatch", () => withDir((dir) => {
  const good = [...start(), F.delegation(T1, F.ARCHITECT)];
  allows(run(""), "empty stdin");
  allows(run("not json {"), "non-JSON");
  allows(run("null"), "null");
  allows(run("[]"), "array");
  allows(run("42"), "number");
  allows(run({ hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: "x" }), "no transcript_path");
  allows(run({ hook_event_name: "Stop", stop_hook_active: false, transcript_path: path.join(dir, "absent.jsonl"), last_assistant_message: "x" }), "missing transcript");
  allows(run({ hook_event_name: "Stop", stop_hook_active: false, transcript_path: dir, last_assistant_message: "x" }), "a directory");
  allows(run({ hook_event_name: "Stop", stop_hook_active: false, transcript_path: 7, last_assistant_message: "x" }), "non-string path");
  const file = path.join(dir, "ok.jsonl");
  writeFileSync(file, F.transcript(...good));
  allows(run({ hook_event_name: "Stop", stop_hook_active: false, transcript_path: file }), "no last_assistant_message");
  allows(run({ hook_event_name: "Stop", stop_hook_active: false, transcript_path: file, last_assistant_message: 5 }), "non-string last_assistant_message");
  allows(run({ hook_event_name: "PreToolUse", stop_hook_active: false, transcript_path: file, last_assistant_message: "x" }), "not a Stop event");
  allows(run({ stop_hook_active: false, transcript_path: file, last_assistant_message: "x" }), "no event name");
  allows(run({ hook_event_name: "Stop", stop_hook_active: false, agent_id: "a", transcript_path: file, last_assistant_message: "x" }), "a subagent payload");
  const link = path.join(dir, "link.jsonl"); symlinkSync(file, link);
  allows(run({ hook_event_name: "Stop", stop_hook_active: false, turn_id: T1, transcript_path: link, last_assistant_message: "x" }), "a symlinked transcript is not read");
  writeFileSync(path.join(dir, "garbage.jsonl"), "{{{{\nnot json\n\"task_started\" \"function_call_output\"\n");
  allows(run({ hook_event_name: "Stop", stop_hook_active: false, turn_id: T1, transcript_path: path.join(dir, "garbage.jsonl"), last_assistant_message: "x" }), "garbled lines");
  writeFileSync(path.join(dir, "nostart.jsonl"), F.transcript(F.delegation(T1, F.ARCHITECT)));
  allows(run({ hook_event_name: "Stop", stop_hook_active: false, turn_id: T1, transcript_path: path.join(dir, "nostart.jsonl"), last_assistant_message: "x" }), "no turn start in the transcript");
  allows(run({ hook_event_name: "Stop", stop_hook_active: false, turn_id: "some-other-turn", transcript_path: file, last_assistant_message: "x" }), "payload turn differs from the transcript's last turn");
  const unreadable = path.join(dir, "locked.jsonl"); writeFileSync(unreadable, F.transcript(...good)); chmodSync(unreadable, 0o000);
  try { if (process.getuid && process.getuid() !== 0) allows(run({ hook_event_name: "Stop", stop_hook_active: false, turn_id: T1, transcript_path: unreadable, last_assistant_message: "x" }), "unreadable transcript"); } finally { chmodSync(unreadable, 0o600); }
  // Only an explicit boolean false may block: absent or non-boolean stop_hook_active fails OPEN.
  const noActive = { hook_event_name: "Stop", turn_id: T1, transcript_path: file, last_assistant_message: "x" };
  allows(run({ ...noActive }), "stop_hook_active absent");
  for (const v of [null, "false", 0, "", [], {}]) allows(run({ ...noActive, stop_hook_active: v }), `stop_hook_active ${JSON.stringify(v)}`);
  allows(run({ ...noActive, stop_hook_active: true }), "stop_hook_active true");
  // The same good input does block — so the silences above are the guards, not a dead sensor.
  blocks(run({ ...noActive, stop_hook_active: false }));
  allows(run({ ...noActive, stop_hook_active: false }, { WORKFLOW_KIT_STOP_NOTICE_SENSOR: "false" }), "off switch");
}));

test("a block names the thread and the four fields, and fires ONCE: stop_hook_active ⇒ allow", () => withDir((dir) => {
  const lines = [...start(), F.delegation(T1, F.ARCHITECT), F.asyncAsk(T1, CALL), F.asyncAck(T1, CALL)];
  const reason = blocks(stop(dir, lines, "The question is pending."));
  assert.ok(reason.includes(F.ARCHITECT), "names the delegating thread id");
  assert.match(reason, /STOP: <reason>; next action: <action>; actor: <who must act>/, "reason, next action, who must act");
  // v2.50.0: the forced reply points the ask at the report (rule 10), never "end with the ask", and carries no retired text.
  assert.match(reason, /An Owner ask belongs in your report \(core\/OWNER_COMMS\.md rules 8 and 10\)/, "the Owner ask goes in the report");
  assert.match(reason, /`## Needs you`/);
  assert.match(reason, /A Stop hook cannot retract the message already shown/);
  assert.doesNotMatch(reason, /earlier-ask|Compliance check|No change since my last message|nothing changed|Still working|numbers permanent|END the message with it|KIT GAP-ACTION NEEDED|\*\*DECISION NEEDED:\*\*|\*\*QUESTION:\*\*/i, "no retired text survives");
  // The "Send thread …" line names the thread even when only trigger (b) fired.
  const askOnly = [...start(), F.delegation(T1, F.ARCHITECT), F.sent(T1, F.ARCHITECT), F.asyncAsk(T1, CALL), F.asyncAck(T1, CALL)];
  assert.ok(blocks(stop(dir, askOnly, "Pending.")).includes(`Send thread ${F.ARCHITECT} one message`), "the send instruction names the thread");
  // The continuation's Stop carries stop_hook_active:true — never block again, even though every trigger still holds.
  allows(stop(dir, lines, "The question is pending.", { stop_hook_active: true }), "no loop");
  // …and the continuation, once it has done what was asked, passes.
  const done = [...lines, F.sent(T1, F.ARCHITECT), F.hookPrompt(T1, reason)];
  allows(stop(dir, done, "Notice sent.\n\n## Needs you\n\n1. **Authorize the scoped review?**"), "satisfied");
}));

test("trigger (a): the latest delegation's thread must receive a send this turn", () => withDir((dir) => {
  const base = [...start(), F.delegation(T1, F.ARCHITECT)];
  assert.ok(blocks(stop(dir, base, "Done.")).includes(F.ARCHITECT), "POSITIVE: delegation, no send");
  allows(stop(dir, [...base, F.sent(T1, F.ARCHITECT)], "Done."), "NEGATIVE: a completed send to that thread this turn");
  blocks(stop(dir, [...base, F.sent(T1, F.OTHER)], "Done."));                                  // a send to a different thread does not count
  blocks(stop(dir, [...base, F.sent(T1, F.ARCHITECT, "failed")], "Done."));                    // a failed send delivered nothing
  blocks(stop(dir, [...base, F.sent(T1, F.ARCHITECT, "completed", "read_thread")], "Done."));    // reading the thread is not notifying it
  blocks(stop(dir, [F.agentsMd(T0), F.taskStarted(T0), F.sent(T0, F.ARCHITECT), F.assistant(T0, "x"), F.taskStarted(T1), F.delegation(T1, F.ARCHITECT)], "Done."));   // a send in an EARLIER turn does not count
  blocks(stop(dir, [...base, F.execSendJs(T1, F.ARCHITECT)], "Done."));                        // the JS spelling is not a structured send
  allows(stop(dir, start(), "Done."), "NEGATIVE: no delegation anywhere");
  // the LATEST delegation decides
  const twoThreads = [...start(), F.delegation(T1, F.ARCHITECT), F.delegation(T1, F.OTHER, "create_thread")];
  assert.ok(blocks(stop(dir, [...twoThreads, F.sent(T1, F.ARCHITECT)], "Done.")).includes(F.OTHER));
  allows(stop(dir, [...twoThreads, F.sent(T1, F.OTHER)], "Done."));
  // F1: only a delegation that arrived IN THIS TURN counts. An Owner-initiated turn after an earlier delegation owes nothing.
  const afterDelegation = [F.agentsMd(T0), F.taskStarted(T0), F.delegation(T0, F.ARCHITECT), F.assistant(T0, "Working."), F.taskStarted(T1), F.envContext(T1)];
  allows(stop(dir, [...afterDelegation, F.ownerSays(T1, "where are we?\n")], "On track, building."), "NEGATIVE: Owner-initiated turn (Architect side, earlier delegation)");
  allows(stop(dir, [...afterDelegation, F.ownerSays(T1, "pause here and wait for me\n")], "Paused at a safe checkpoint."), "NEGATIVE: Owner-pause turn");
  assert.ok(blocks(stop(dir, [...afterDelegation, F.delegation(T1, F.ARCHITECT)], "Done.")).includes(F.ARCHITECT), "POSITIVE: the same thread, delegating again IN this turn");
}));

test("trigger (a): a notice owes no reply (STOP:, STATUS:), a CONSULT:, RULING NEEDED: or directive does", () => withDir((dir) => {
  const turn = (input, name) => [...start(), F.delegation(T1, F.ARCHITECT, name || "send_message_to_thread", input)];
  allows(stop(dir, turn("STOP: fourth-round dispatch held; next action: Principal decide; actor: Principal"), "Done."), "STOP: notice (real lead)");
  allows(stop(dir, turn("\n   STOP: indented after the tag, trimmed"), "Done."), "STOP: after whitespace");
  allows(stop(dir, turn("STATUS: build green at the frozen head"), "Done."), "STATUS: notice (D-109)");
  allows(stop(dir, turn("STOP: a notice sent through create_thread", "create_thread"), "Done."), "either tool name");
  assert.ok(blocks(stop(dir, turn("CONSULT: Builder readiness. My real thread ID is REDACTED."), "Done.")).includes(F.ARCHITECT), "CONSULT: owes a reply (real lead)");
  blocks(stop(dir, turn("RULING NEEDED on exact bookend seat/packet before dispatch"), "Done."));
  blocks(stop(dir, turn("ARCHITECT_STATUS_V1\nRead-only disposition: REDACTED"), "Done."));            // a real lead that is not STATUS:
  blocks(stop(dir, turn("Resume the approved build NOW."), "Done."));
  blocks(stop(dir, turn("stop: lowercase is not the notice lead"), "Done."));
  blocks(stop(dir, turn("Do NOT STOP: this is mid-text"), "Done."));
  blocks(stop(dir, turn(""), "Done."));
  // a directive plus a later notice from the same thread: the directive still owes its reply
  assert.ok(blocks(stop(dir, [...turn("Resume the approved build NOW."), F.delegation(T1, F.ARCHITECT, "send_message_to_thread", "STOP: ack")], "Done.")).includes(F.ARCHITECT));
  // the delegation filter requires the codex_app namespace
  allows(stop(dir, [...start(), F.delegation(T1, F.ARCHITECT, "send_message_to_thread", "Resume NOW.", "some_other_app")], "Done."), "NEGATIVE: another namespace is not a thread delegation");
  allows(stop(dir, [...start(), F.delegation(T1, F.ARCHITECT, "read_thread")], "Done."), "NEGATIVE: another tool name");
}));

// v2.50.0: trigger (b) is PRESENCE ONLY. After an unanswered async ask in this turn the final passes if it holds a divider line (name-agnostic) or a
// `## Needs you` heading ANYWHERE, fenced or not; it blocks once only when neither appears. No fence tracking, no bold parsing, no label test.
const DIV = "*******INFORMATION FOR JOSH********";
test("trigger (b): an async Owner ask with no recorded answer blocks once unless the final has a divider line or a `## Needs you` heading anywhere", () => withDir((dir) => {
  const ask = [...start(), F.asyncAsk(T1, CALL), F.asyncAck(T1, CALL)];
  const reason = blocks(stop(dir, ask, "The question is pending."));            // POSITIVE: the ack is not an answer
  assert.match(reason, /request_user_input_async/);
  assert.match(reason, /neither the Owner divider line nor a `## Needs you` heading/);
  assert.match(reason, /A Stop hook cannot retract the message already shown/);
  assert.doesNotMatch(reason, /Compliance check|No change since my last message|Still working|numbers permanent|rule-8 label/i, "no retired text");
  // PASS: a divider line in any accepted form, a Needs-you heading in any case or indentation, and either one inside a code fence.
  for (const [k, final] of Object.entries({
    divider: `${DIV}\nUpdate 2 · 9:00 · since\n\n- **Built.**`, "another name": "***** INFORMATION FOR ALEX *****\nx", "legacy two-line": "*********************\nINFORMATION FOR JOSH\nx", "legacy with blanks and heading": "****\n\n## **INFORMATION FOR JOSH**",
    "lower case": "*information for josh*", needs: "Status.\n\n## Needs you\n\nNothing.", "needs, other case and indent": "x\n   ## NEEDS  YOU  \n", "divider in a fence": "```\n" + DIV + "\n```", "needs in a fence": "~~~\n## Needs you\n~~~",
    "unterminated fence": "```\n" + DIV, "bare label alone is NOT enough": null,
  })) { if (final === null) continue; allows(stop(dir, ask, final), `passes: ${k}`); assert.ok(REPORT_MARK.test(final), k); }
  // BLOCK: no divider, no heading: prose, a label, a bold question, a heading that is not Needs you, a divider for nothing, a mid-line mention.
  for (const final of ["Working.", "", "**ACTION NEEDED:** run x", "1. **Should I merge it?**", "## Needs you now", "### Needs you", "*** INFORMATION ***", "INFORMATION FOR JOSH", "the *******INFORMATION FOR JOSH******** line", "***\n\ntext\nINFORMATION FOR JOSH", "## Needs your help"]) {
    blocks(stop(dir, ask, final)); assert.equal(REPORT_MARK.test(final), false, JSON.stringify(final));
  }
  allows(stop(dir, [...ask, F.questionReply(T1, CALL)], "Continuing."), "NEGATIVE: the Owner answered this call");
  allows(stop(dir, [...ask, F.ownerSays(T1, "yes, authorized\n")], "Continuing."), "NEGATIVE (F3): any later Owner message answers the ask");
  allows(stop(dir, [...ask, F.questionReply(T1, "call_someOtherCall")], "Continuing."), "NEGATIVE: a question reply is an Owner message");
  blocks(stop(dir, [...start(), F.ownerSays(T1, "go ahead\n"), F.asyncAsk(T1, CALL), F.asyncAck(T1, CALL)], "Pending."));   // an Owner message BEFORE the ask does not answer it
  blocks(stop(dir, [...ask, F.envContext(T1), F.openPage(T1), F.hookPrompt(T1, "x")], "Pending."));                           // host-injected user messages do not answer it
  allows(stop(dir, [F.taskStarted(T0), F.asyncAsk(T0, CALL), F.asyncAck(T0, CALL), F.assistant(T0, "x"), ...start()], "Continuing."), "NEGATIVE: the ask belongs to an earlier turn");
  allows(stop(dir, ask, "Working.", { stop_hook_active: true }), "a second stop passes");
  allows(stop(dir, start(), "Working."), "no async ask this turn: a waiting stop is never nudged for shape");
  allows(stop(dir, start(), "Status.\n\n**ACTION NEEDED:** run the build."), "a labeled ask with no async call is not checked");
}));

test("trigger (b): the pattern is linear on hostile input and (c) is gone: a waiting stop after an earlier labeled ask passes", () => withDir((dir) => {
  const ask = [...start(), F.asyncAsk(T1, CALL), F.asyncAck(T1, CALL)];
  for (const bad of ["*".repeat(100000), " ".repeat(100000) + "x", `*INFORMATION FOR X${"*".repeat(100000)}a`, `* INFORMATION FOR ${" ".repeat(100000)}x`, `***\n${"\n".repeat(100000)}x`, `${"***\n".repeat(30000)}x`, `## Needs${" ".repeat(100000)}x`, "*".repeat(50000) + " INFORMATION FOR " + "a".repeat(50000)]) {
    const t0 = Date.now(); REPORT_MARK.test(bad); assert.ok(Date.now() - t0 < 500, `pattern took ${Date.now() - t0} ms on ${JSON.stringify(bad.slice(0, 30))}`);
    const t1 = Date.now(); blocks(stop(dir, ask, bad)); assert.ok(Date.now() - t1 < 3000);
  }
  const earlier = [F.agentsMd(T0), F.taskStarted(T0), F.assistant(T0, "Reviews done.\n\n**DECISION NEEDED:** Authorize the review?"), F.taskStarted(T1), F.agentsMd(T1), F.envContext(T1)];
  for (const final of ["No change: the recorded authorization blocker remains.", "Working.", "", "Still waiting."]) allows(stop(dir, earlier, final), JSON.stringify(final));
  const src = readFileSync(HOOK, "utf8");
  assert.doesNotMatch(src, /C_REASON|earlierAsk|endsWithLabel|hasLabel|hasNeedsYouAsk|stopNudge|loadOwner|guard-owner-comms|session_meta|ownerContract/, "(c), (d) and the sibling loading are removed, not dormant");
}));

test("init registers the Stop entry exactly once; --force does not duplicate it; the installed hook is byte-identical", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-stop-init-"));
  const prompts = mkdtempSync(path.join(os.tmpdir(), "kit-stop-prompts-"));
  try {
    execFileSync("git", ["init", "-q", dir]);
    const initRun = (args = []) => spawnSync(process.execPath, [path.join(KIT, "bin", "init.mjs"), "--target", dir, "--repo-name", "adopter", "--codex-prompts-dir", prompts, ...args],
      { encoding: "utf8", env: { ...process.env, PATH: [path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter) } });
    const first = initRun();
    assert.equal(first.status, 0, first.stderr);
    const hooksJson = path.join(dir, ".codex", "hooks.json");
    const stopGroups = () => JSON.parse(readFileSync(hooksJson, "utf8")).hooks.Stop;
    const entries = () => stopGroups().flatMap((g) => g.hooks).filter((h) => /sensor-stop-notice\.mjs/.test(h.command));
    assert.equal(stopGroups().length, 1, "one Stop group");
    assert.equal(entries().length, 1, "one sensor-stop-notice entry");
    assert.equal("matcher" in stopGroups()[0], false, "Stop takes no matcher");
    assert.match(entries()[0].command, /\.codex\/hooks\/sensor-stop-notice\.mjs --project-dir/);
    for (const lane of [".claude", ".codex"]) assert.equal(readFileSync(path.join(dir, lane, "hooks", "sensor-stop-notice.mjs"), "utf8"), readFileSync(HOOK, "utf8"), `${lane} copy is the kit's, byte for byte`);
    for (let i = 0; i < 2; i++) {
      const again = initRun(["--force"]);
      assert.doesNotMatch(again.stdout + again.stderr, /RE-TRUST NOW/, "an unchanged registration owes no re-trust");
      assert.equal(entries().length, 1, `--force #${i + 1} leaves exactly one entry`);
      assert.equal(stopGroups().length, 1);
    }
    // A v2.39.x-shaped registration (no Stop group): --force adds it once and says to re-trust.
    const reg = JSON.parse(readFileSync(hooksJson, "utf8")); delete reg.hooks.Stop;
    writeFileSync(hooksJson, JSON.stringify(reg, null, 2) + "\n");
    const upgraded = initRun(["--force"]);
    assert.match(upgraded.stdout + upgraded.stderr, /RE-TRUST NOW: run `codex` in this repo interactively/);
    assert.match(upgraded.stdout + upgraded.stderr, /the v2\.40\.0 Stop entry is new/);
    assert.equal(entries().length, 1, "added once");
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(prompts, { recursive: true, force: true }); }
});
