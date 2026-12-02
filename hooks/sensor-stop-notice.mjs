#!/usr/bin/env node
// workflow-kit — .codex/hooks/sensor-stop-notice.mjs. Stop (Codex lane; registered in .codex/hooks.json).
// Tests: tests/stop-notice.test.mjs · Doctrine: skills/orchestrate/SKILL.md "No silent stop", core/OWNER_COMMS.md rule 8
// Probe receipt (what the Stop payload and the transcript really look like): docs/journal/2026-09-30-codex-stop-probe-receipt.md
//
// WHY THIS EXISTS: a Codex PM ended turns with work owed and told nobody. Measured on one Codex thread in one
// day: it never sent its delegating Architect a notice, and an Owner ask it made only through the async question
// tool never surfaced. A rule an agent must remember at the moment it stops is the self-keyed trigger this kit
// keeps finding fails; this reads the transcript at the stop and forces the notice once.
//
// THIS IS A SENSOR THAT BLOCKS ONCE. It exits 0 on every path and FAILS OPEN: empty or non-JSON stdin, a missing,
// unreadable, symlinked or malformed transcript, no turn start in it, a turn id that disagrees with the payload —
// all produce silence. Silence proves nothing; only a block is evidence. It blocks at most once per turn
// (anything but an explicit `stop_hook_active:false` ⇒ allow, never repeats) and keeps no state, so it cannot wedge a session.
//
// OBSERVED SHAPES (codex-cli 0.159.2, 2026-09-30; every one below is copied from a real rollout, see the receipt):
//   NOT OBSERVED: whether Stop fires for a subagent turn, and any agent_id/agent_type on a Stop payload. The subagent
//     guard below is a guess; it fails open and block-once bounds it.
//   Stop payload: session_id, turn_id, transcript_path, cwd, hook_event_name:"Stop", model, permission_mode,
//     stop_hook_active, last_assistant_message. The final message is already in the transcript when the hook runs.
//   Transcript line: {timestamp, ordinal, type, payload}. Turn start: type "event_msg", payload.type "task_started",
//     payload.turn_id (equal to the Stop payload's turn_id).
//   A message FROM another thread: type "response_item", payload.type "function_call_output", namespace "codex_app",
//     name "create_thread" or "send_message_to_thread", output "<codex_delegation><source_thread_id>ID</source_thread_id>…".
//   A message this thread SENT: NEVER a function_call named send_message_to_thread. It is type "event_msg",
//     payload.type "item_completed", payload.item {type:"McpToolCall", server:"codex_app", tool:"send_message_to_thread",
//     status:"completed", arguments:{threadId, prompt}}. (The same send also appears as an `exec` custom_tool_call whose
//     input is JavaScript; this sensor does not parse that.)
//   An async Owner ask: type "response_item", payload.type "function_call", name "request_user_input_async", call_id.
//     Its function_call_output is only {"accepted":true} — an acknowledgement, NOT an answer. The answer arrives later
//     as a role:"user" message whose text is <send_user_message_question_reply> naming that call_id (an Owner message).
//   An Owner message: a role:"user" response_item message whose text does not open with "<" (environment context, hook
//     prompts, open-page markers, skill bodies) or "# AGENTS.md instructions"; a question reply counts as one.
//   A final message: response_item, role "assistant", payload.phase "final_answer".
//
// THE CHECKS: (a) and (b). (c), the "earlier ask stays last" check of v2.41.0-v2.49.0, and (d), the v2.46.0-v2.49.0 divider check, are REMOVED in
// v2.50.0 (not dormant): this sensor never shapes a report and never nudges a stop for its shape. One block, reasons combined:
//   (a) a delegation ARRIVED IN THIS TURN (an earlier turn's, or an Owner-initiated turn with none, never counts), it is
//       not a notice, and this turn sent nothing to its thread. A notice owes no reply: an <input> that, trimmed, opens
//       with `STOP:` or `STATUS:` (ping-pong breaker, D-108/D-109); `CONSULT:`, `RULING NEEDED:` and directives still owe
//       one. NOT CODED: the Owner-ended final close — no transcript shape for it was observed, so a final close is nudged
//       once like any stop, and block-once keeps that cheap. The delegating thread is NOT assumed to be an Architect: a
//       reply from a thread the PM itself messaged also names that thread.
//   (b) this turn has a request_user_input_async call with no recorded ANSWER (the observed output is only the
//       acknowledgement; ANY Owner message after the call answers it, a question reply included) and the final message
//       holds NEITHER a divider line (`*******INFORMATION FOR <anything>********`, or the earlier two-line form; name-agnostic, so no Owner
//       contract is read) NOR a `## Needs you` heading, ANYWHERE in the text, fenced or not (v2.50.0). PRESENCE ONLY: no fence tracking, no
//       bold parsing, no label test, no check that a report's parts are right. It exists because an ask made only through the async tool never
//       reached the Owner's report (the measured failure behind this sensor); the rule is that the ask goes in the report.
//   (c) REMOVED (v2.50.0): under rule 10 a "Working."-style final after an earlier labeled ask is the waiting stop the rule asks for.
//   NOT CHECKED, by design: a final that asks something with no report, and any report's shape. Rules 8 and 10 bind on the agent by their text.
//
// OFF SWITCH: WORKFLOW_KIT_STOP_NOTICE_SENSOR="false" (all of this file); an explicit string compare.

import { closeSync, lstatSync, openSync, readFileSync, readSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ALLOW = () => process.exit(0);
const MAX_BYTES = 64 * 1024 * 1024;   // a real day-long PM rollout is ~15 MB; a larger one is read from its tail, and a missing turn start fails open

// Trigger (b)'s ONE pattern (v2.50.0), name-agnostic and linear (every whitespace run is tied to a required token, no lazy tail, the name part cannot
// contain a star). Either a divider LINE (stars, `INFORMATION FOR <name>`, stars) or the earlier two-line form (a line of 3 or more stars, optional
// blank lines, then a line `INFORMATION FOR <name>`), or a `## Needs you` heading line (any case, any indentation). Fences are NOT looked at.
export const REPORT_MARK = /^[ \t]*\*+[ \t]*INFORMATION[ \t]+FOR[ \t]+\S[^\n*]*\*+[ \t]*$|^[ \t]*\*{3,}[ \t]*\n(?:[ \t]*\n)*[ \t]*(?:#{1,6}[ \t]+)?[*_]{0,3}[ \t]*INFORMATION[ \t]+FOR[ \t]+\S|^[ \t]*##[ \t]+Needs[ \t]+you[ \t]*$/im;

function readCapped(file) {
  const size = lstatSync(file).size;
  if (size <= MAX_BYTES) return readFileSync(file, "utf8");
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(MAX_BYTES);
    readSync(fd, buf, 0, MAX_BYTES, size - MAX_BYTES);
    const tail = buf.toString("utf8");
    return tail.slice(tail.indexOf("\n") + 1);
  } finally { closeSync(fd); }
}

const NOTICE_LEAD = /^(?:STOP|STATUS):/;
const textOf = (content) => Array.isArray(content) ? content.map((c) => (c && typeof c.text === "string" ? c.text : "")).join("") : "";
const isOwnerMessage = (text) => {
  const t = text.trimStart();
  if (t.startsWith("<send_user_message_question_reply>")) return true;
  return t.length > 0 && !t.startsWith("<") && !t.startsWith("# AGENTS.md instructions");
};

// EXPORTED for the test. Reads the transcript text into the few facts the triggers need, in file order.
export function scan(text) {
  const out = { turnStart: -1, turnId: null, delegations: [], sends: [], asks: [], owners: [] };
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    // Cheap pre-filters keep a 15 MB rollout fast: token and reasoning lines are never parsed.
    if (!(line.includes('"task_started"') || line.includes('"function_call_output"') || line.includes('"McpToolCall"') ||
          line.includes('"request_user_input_async"') || line.includes('"role":"user"'))) continue;
    let o; try { o = JSON.parse(line); } catch { continue; }
    const p = o && o.payload;
    if (!p || typeof p !== "object") continue;
    if (o.type === "event_msg") {
      if (p.type === "task_started") { out.turnStart = i; out.turnId = typeof p.turn_id === "string" ? p.turn_id : null; }
      else if (p.type === "item_completed" && p.item && p.item.type === "McpToolCall" && p.item.server === "codex_app" &&
               p.item.tool === "send_message_to_thread" && p.item.status === "completed" && p.item.arguments &&
               typeof p.item.arguments.threadId === "string") out.sends.push({ i, tid: p.item.arguments.threadId });
      continue;
    }
    if (o.type !== "response_item") continue;
    if (p.type === "function_call_output" && p.namespace === "codex_app" && (p.name === "create_thread" || p.name === "send_message_to_thread") && typeof p.output === "string") {
      const m = /<codex_delegation>[\s\S]*?<source_thread_id>\s*([^<\s]+)\s*<\/source_thread_id>/.exec(p.output);
      if (m) out.delegations.push({ i, tid: m[1], notice: NOTICE_LEAD.test((/<input>\s*([\s\S]{0,16})/.exec(p.output) || [])[1] || "") });
    } else if (p.type === "function_call" && p.name === "request_user_input_async" && typeof p.call_id === "string") {
      out.asks.push({ i, callId: p.call_id });
    } else if (p.type === "message" && p.role === "user") {
      const t = textOf(p.content);
      if (isOwnerMessage(t)) out.owners.push(i);
    }
  }
  return out;
}

// EXPORTED for the test. Returns the list of reasons the stop owes a notice (empty ⇒ allow). (c) is retired (v2.50.0, see the header).
export function evaluate(sc, finalText) {
  const reasons = [];
  const ts = sc.turnStart;
  const inTurn = sc.delegations.filter((d) => d.i > ts && !d.notice);
  const last = inTurn.length ? inTurn[inTurn.length - 1] : null;
  if (last && !sc.sends.some((s) => s.i > ts && s.tid === last.tid)) {
    reasons.push(`this turn received a message from thread ${last.tid} and sent it none`);
  }
  const unanswered = sc.asks.filter((a) => a.i > ts && !sc.owners.some((o) => o > a.i));
  if (unanswered.length && !REPORT_MARK.test(finalText)) {
    reasons.push("this turn asked the Owner through request_user_input_async (an acknowledgement is not an answer) and your final message has neither the Owner divider line nor a `## Needs you` heading, so the ask is in no report");
  }
  return { reasons, thread: last ? last.tid : null };
}

export function blockReason({ reasons, thread }) {
  const to = thread ? `thread ${thread}` : "your delegating Architect thread";
  return [
    "STOP NOTICE OWED (workflow-kit sensor; it fires once). Before you end this turn:",
    ...reasons.map((r) => `- ${r}.`),
    `- Send ${to} one message: \`STOP: <reason>; next action: <action>; actor: <who must act>\`, unless the work is fully closed and you say so.`,
    "- An Owner ask belongs in your report (core/OWNER_COMMS.md rules 8 and 10): the divider and the `Update <n> · <time> · everything since your message at <time>.` line, a short recap, then `---` and `## Needs you` with the ask as a bold plain question, never only in an async question tool. A Stop hook cannot retract the message already shown, so send ONE follow-up that stands on its own.",
    "Then end the turn.",
  ].join("\n");
}

async function main(raw) {
  if (process.env.WORKFLOW_KIT_STOP_NOTICE_SENSOR === "false") return ALLOW();
  let ev;
  try { ev = JSON.parse(raw); } catch { return ALLOW(); }
  if (ev === null || typeof ev !== "object") return ALLOW();
  if (ev.hook_event_name !== "Stop") return ALLOW();
  if ("agent_id" in ev || "agent_type" in ev) return ALLOW();       // never nag a subagent
  if (ev.stop_hook_active !== false) return ALLOW();                // block only on an explicit false: true means already continuing from a block (never loop); absent or non-boolean fails open
  const file = ev.transcript_path;
  const finalText = ev.last_assistant_message;
  if (typeof file !== "string" || !file || typeof finalText !== "string") return ALLOW();
  let text;
  try { if (!lstatSync(file).isFile()) return ALLOW(); text = readCapped(file); } catch { return ALLOW(); }   // symlinked transcript: out of model, not read
  const sc = scan(text);
  if (sc.turnStart < 0) return ALLOW();
  if (typeof ev.turn_id === "string" && sc.turnId && ev.turn_id !== sc.turnId) return ALLOW();   // the transcript is not at this turn: say nothing
  const verdict = evaluate(sc, finalText);
  if (!verdict.reasons.length) return ALLOW();
  process.stdout.write(JSON.stringify({ decision: "block", reason: blockReason(verdict) }));
  process.exit(0);
}

const isMain = (() => {
  try {
    if (!process.argv[1]) return false;
    const resolve = (p) => { try { return realpathSync(p); } catch { return path.resolve(p); } };
    return resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);
  } catch { return false; }
})();

if (isMain) {
  let raw = "";
  process.stdin.on("data", (c) => { raw += c; });
  process.stdin.on("end", () => { main(raw).catch(ALLOW); });
  process.stdin.on("error", ALLOW);
}
