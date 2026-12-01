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
// SESSION SHAPE (v2.46.0, for check (d)). The FIRST line of every rollout is {"type":"session_meta","payload":{…,"originator":…,
//   "source":…,"thread_source":…}}. Measured over 129 rollouts under ~/.codex/sessions (2026-11-21, the probe receipt for (d)):
//     headless seat (scripts/codex-gate.sh, `codex exec -C <repo> -o OUT`):  originator "codex_exec",   source "exec",   thread_source "user"
//     Claude's codex plugin (its last message returns to a Claude session):  originator "Claude Code",  source "vscode", no thread_source
//     Codex Desktop:                                                           originator "Codex Desktop" or "codex_work_desktop", source "vscode", thread_source "user"
//   A Codex subagent's session_meta is UNOBSERVED; an unobserved thread_source fails toward silence (see (d)).
//
// THE FOUR CHECKS (one block, reasons combined; (a)-(c) are the original three):
//   (a) a delegation ARRIVED IN THIS TURN (an earlier turn's, or an Owner-initiated turn with none, never counts), it is
//       not a notice, and this turn sent nothing to its thread. A notice owes no reply: an <input> that, trimmed, opens
//       with `STOP:` or `STATUS:` (ping-pong breaker, D-108/D-109); `CONSULT:`, `RULING NEEDED:` and directives still owe
//       one. NOT CODED: the Owner-ended final close — no transcript shape for it was observed, so a final close is nudged
//       once like any stop, and block-once keeps that cheap. The delegating thread is NOT assumed to be an Architect: a
//       reply from a thread the PM itself messaged also names that thread.
//   (b) this turn has a request_user_input_async call with no recorded ANSWER (the observed output is only the
//       acknowledgement; ANY Owner message after the call answers it, a question reply included) and the final message
//       carries a rule-8 label NOWHERE (trigger (c) is stricter: the label must END the message). Since v2.49.0 (D-379) a bold question
//       (bold text holding a `?`) under a `## Needs you` section also clears it (`hasNeedsYouAsk`), because rule 8 gives a plain ask no label;
//       a section with no such line (only "Nothing needed", "None", a status line), a question only inside a code fence, or no section and
//       no label, still blocks.
//   (c) an earlier final message carried a labeled Owner ask, no Owner message has come since, and this final message does
//       not END with a rule-8 label that carries text (its last paragraph holds no label line with text after it; a bare
//       label does not count). A relayed Owner answer is NOT recognised (deferred until a Codex relay rollout is observed).
//       UNOBSERVED: how a scheduled heartbeat arrives; if one arrives as a plain user message it reads as an Owner message and
//       (c) stays silent for it.
//
//   (c) (v2.46.0, D-267) now applies ONLY to a final with NO divider: a final WITH one (the Owner's own, once a contract loads; else any name) is
//       governed by rule 10, which lays the whole message out (since v2.49.0 the asks sit under `## Needs you` and the message ends with its
//       Compliance check, so a correct final never "ends with a label"). The label forms below are the OLD and the new ones: a numbered ask (`1. **DECISION NEEDED:** …`,
//       `2) **ACTION NEEDED:** …`, `**1) DECISION NEEDED:**`) counts as a label line. When (d) blocks in the same stop, (c)'s reason is dropped;
//       (a) and (b) still combine with (d). (b) is unchanged: an async ask made this turn is a NEW ask.
//   (d) (v2.46.0, rule 10) the final message of an OWNER-FACING session has no `INFORMATION FOR <Owner>` divider. It runs only when: its own off
//       switch is unset; the transcript's first session_meta was found (the 64 MB tail read can drop it: silence); `source` is "vscode" or "cli"
//       (never exec, mcp or unknown); `originator` is neither "codex_exec" (a headless seat: `-o` keeps the LAST message, so a block would replace the verdict) nor
//       "Claude Code" (the plugin's last message returns to a Claude session, never to the Owner); `thread_source` is absent or "user" (a spawned
//       thread is unobserved and fails toward silence). The predicate and the Owner's name come from the sibling guard-owner-comms.mjs, loaded
//       dynamically: a missing sibling skips (d) only. No Owner contract in `cwd` (dormant) also skips it.
//
// OFF SWITCHES: WORKFLOW_KIT_STOP_NOTICE_SENSOR="false" (all of this file) and WORKFLOW_KIT_OWNER_DIVIDER="false" (check (d) only); explicit string compares.

import { closeSync, lstatSync, openSync, readFileSync, readSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ALLOW = () => process.exit(0);
const MAX_BYTES = 64 * 1024 * 1024;   // a real day-long PM rollout is ~15 MB; a larger one is read from its tail, and a missing turn start fails open

// A rule-8 label opens a (possibly bulleted) line. Since v2.49.0 rule 8 has only `**AUTHORIZATION NEEDED:**` and `**ACTION NEEDED:**`; this
// pattern still accepts the older rule-8 labels too (unchanged), so a transcript from before v2.49.0 reads as it did. AUTHORIZATION NEEDED
// carries no colon in its old form. KIT GAP-ACTION NEEDED (v2.41.0) was the label for a defect in the installed kit; a kit gap is now an ACTION NEEDED ask.
// v2.46.0: a numbered ask also opens one: an ordered marker before the bold (`1. **…`, `2) **…`) or a number inside it (`**1) …`).
const LABEL_LINE = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?\*\*[ \t]*(?:\d+[.)]?[ \t]*)?(?:AUTHORIZATION NEEDED|DECISION NEEDED|KIT GAP-ACTION NEEDED|ACTION NEEDED|QUESTION)\b/m;

export const hasLabel = (text) => typeof text === "string" && LABEL_LINE.test(text);

// v2.49.0 (D-379, tightened in R2): does the final carry a `## Needs you` section with at least one ASK? Trigger (b) accepts it in place of a
// label, because rule 8 gives a plain ask no label. An ask is a line (optionally bulleted or numbered) that opens with bold text that is
// `**AUTHORIZATION NEEDED:**` or `**ACTION NEEDED:**`, or WHOSE BOLD SPAN HOLDS A `?` (rule 8: an ask is a bold plain question), so `**None.**`, `**Nothing needed.**` and `**Waiting for your reply.**` are no ask.
// Fenced code blocks are ignored (a heading or an example ask inside one counts for nothing). The section runs from the LAST `## Needs you`
// heading to the next `---` line, the next markdown heading of any level, or the end.
// Linear: one pass over the lines; the bold span is found with indexOf, and every pattern ties its whitespace runs to a required token.
const NEEDS_HEADING = /^##[ \t]+Needs[ \t]+you[ \t]*$/i;
const SECTION_END = /^(?:-{3,}|#{1,6}[ \t].*)$/;
const FENCE = /^(?:`{3,}|~{3,})/;
const ASK_OPEN = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?\*\*[ \t]*[^*\s]/;
const ASK_LABEL = /^(?:\d+[.)]?[ \t]*)?(?:AUTHORIZATION NEEDED|ACTION NEEDED)\b/;
export function hasNeedsYouAsk(text) {
  if (typeof text !== "string") return false;
  let inFence = false, inSection = false, found = false;
  for (const raw of text.split(/\r?\n/)) {
    const t = raw.trim();
    if (FENCE.test(t)) { inFence = !inFence; continue; }
    if (inFence) continue;
    if (NEEDS_HEADING.test(t)) { inSection = true; found = false; continue; }
    if (!inSection) continue;
    if (SECTION_END.test(t)) { inSection = false; continue; }
    if (found || !ASK_OPEN.test(raw)) continue;
    const open = raw.indexOf("**") + 2, close = raw.indexOf("**", open);
    if (close > open) { const span = raw.slice(open, close).trim(); if (span.includes("?") || ASK_LABEL.test(span)) found = true; }
  }
  return found;
}
// The final must END with a label that CARRIES TEXT (v2.42.0): a bare label line ("**ACTION NEEDED:**" and nothing after it in the
// last paragraph) names no action and does not count. The text is whatever follows the label token, up to the next label line or the end
// of the last paragraph, and it must hold a letter or digit.
// A divider, name-agnostic here: the one-line form (asterisks, `INFORMATION FOR <anything>`, asterisks) or the legacy two-line form (an
// asterisks-only line, 3 or more, then as the next non-blank line `INFORMATION FOR <anything>`; accepted in v2.46.0 only).
const ASTERISK_LINE = /^[ \t]*\*{3,}[ \t]*$/;
const INFO_HEAD = /^(?:#{1,6}[ \t]+)?(?:[*_]{1,3}[ \t]*)?INFORMATION[ \t]+FOR[ \t]+\S/i;   // every pattern here is linear: no stacked whitespace runs, no lazy tails
const ONE_LINE_MID = /^INFORMATION[ \t]+FOR[ \t]+\S/i;
// The index of the LAST divider line, name-agnostic (used only when no Owner contract loads), or -1.
function agnosticLastDivider(lines) {
  let at = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.length > 8 && t[0] === "*" && t[t.length - 1] === "*") {
      let x = 0, y = t.length;
      while (x < y && t[x] === "*") x++;
      while (y > x && t[y - 1] === "*") y--;
      if (ONE_LINE_MID.test(t.slice(x, y).trim())) { at = i; continue; }
    }
    if (!ASTERISK_LINE.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    if (j < lines.length && INFO_HEAD.test(lines[j].trim())) { at = j; i = j; }
  }
  return at;
}
// Does the final hold a divider? With a contract (ownerName and the sibling's lastDividerIndex) it must be the OWNER's, so
// `***** INFORMATION FOR JOSH now *****` or `*Information for context*` is no divider; without one, any name.
function hasDividerLine(text, ownerName, lastIdx) {
  if (typeof ownerName === "string" && typeof lastIdx === "function") { try { return lastIdx(text, ownerName) >= 0; } catch { /* fall through */ } }
  return agnosticLastDivider(text.split(/\r?\n/)) >= 0;
}
export function endsWithLabel(text) {
  if (typeof text !== "string") return false;
  const paragraphs = text.trim().split(/\n[ \t]*\n/);
  const last = paragraphs[paragraphs.length - 1];
  const starts = [...last.matchAll(new RegExp(LABEL_LINE.source, "gm"))];
  return starts.some((m, k) => {
    const from = m.index + m[0].length;
    const to = k + 1 < starts.length ? starts[k + 1].index : last.length;
    return /[\p{L}\p{N}]/u.test(last.slice(from, to));
  });
}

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
  const out = { turnStart: -1, turnId: null, meta: null, delegations: [], sends: [], asks: [], owners: [], finals: [] };
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    // Cheap pre-filters keep a 15 MB rollout fast: token and reasoning lines are never parsed.
    if (!(line.includes('"task_started"') || line.includes('"function_call_output"') || line.includes('"McpToolCall"') ||
          line.includes('"request_user_input_async"') || line.includes('"role":"user"') || line.includes('"final_answer"') || line.includes('"session_meta"'))) continue;
    let o; try { o = JSON.parse(line); } catch { continue; }
    const p = o && o.payload;
    if (!p || typeof p !== "object") continue;
    if (o.type === "session_meta") {   // the FIRST one is the session's own; a later mention never replaces it
      if (!out.meta) out.meta = { originator: p.originator, source: p.source, thread_source: p.thread_source };
      continue;
    }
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
    } else if (p.type === "message" && p.role === "assistant" && p.phase === "final_answer") {
      out.finals.push({ i, text: textOf(p.content) });
    }
  }
  return out;
}

// EXPORTED for the test. Returns the list of reasons the stop owes a notice (empty ⇒ allow).
// (c) applies ONLY to a final with NO divider: a final WITH one is governed by rule 10 (D-267).
export const C_REASON = "an earlier labeled Owner ask is still unanswered and your final message carries no Owner divider (rule 10) and does not end with a rule-8 label";
export function evaluate(sc, finalText, ownerName, lastIdx) {
  const reasons = [];
  const ts = sc.turnStart;
  const inTurn = sc.delegations.filter((d) => d.i > ts && !d.notice);
  const last = inTurn.length ? inTurn[inTurn.length - 1] : null;
  if (last && !sc.sends.some((s) => s.i > ts && s.tid === last.tid)) {
    reasons.push(`this turn received a message from thread ${last.tid} and sent it none`);
  }
  const unanswered = sc.asks.filter((a) => a.i > ts && !sc.owners.some((o) => o > a.i));
  if (unanswered.length && !hasLabel(finalText) && !hasNeedsYouAsk(finalText)) {
    reasons.push("this turn asked the Owner through request_user_input_async (an acknowledgement is not an answer) and your final message has neither a bold question (its bold text holds a question mark) under `## Needs you` nor a line opening with a rule-8 label (**AUTHORIZATION NEEDED:** or **ACTION NEEDED:**, or an older one)");
  }
  const earlierAsk = [...sc.finals].reverse().find((f) => f.i < ts && hasLabel(f.text));
  if (earlierAsk && !sc.owners.some((o) => o > earlierAsk.i) && !hasDividerLine(finalText, ownerName, lastIdx) && !endsWithLabel(finalText)) {
    reasons.push(C_REASON);
  }
  return { reasons, thread: last ? last.tid : null };
}

export function blockReason({ reasons, thread }, extra = []) {
  const to = thread ? `thread ${thread}` : "your delegating Architect thread";
  return [
    "STOP NOTICE OWED (workflow-kit sensor; it fires once). Before you end this turn:",
    ...reasons.map((r) => `- ${r}.`),
    `- Send ${to} one message: \`STOP: <reason>; next action: <action>; actor: <who must act>\`, unless the work is fully closed and you say so.`,
    "- Put any Owner ask in your FINAL message, under `## Needs you` in the rule-10 layout, never only in an async question tool. What clears a reason above: the async-ask reason clears with a bold question under `## Needs you` (its bold text holds a \"?\"; \"Nothing needed from you\" does not count) or a line opening with a rule-8 label; the earlier-ask reason clears with the Owner divider (rule 10) or a final that ends with a rule-8 label. The message ends with its Compliance check, not with the ask; the one exception is a turn where nothing changed, which is the divider and the single line **No change since my last message.**",
    ...extra,
    "Then end the turn.",
  ].join("\n");
}

// The sibling modules, loaded ONCE per Stop. Dynamic, so a missing file skips only what needs it ((d), and the Owner-specific (c) divider).
// `stale` is a sibling that loaded but lacks a function this file calls (a v2.45.0 guard-owner-comms.mjs has no hasOwnerDivider).
async function loadOwner(ev) {
  const out = { g: null, contract: null, stale: false };
  try {
    const g = await import(new URL("./guard-owner-comms.mjs", import.meta.url).href);
    const t = await import(new URL("./payload-targets.mjs", import.meta.url).href);
    if (typeof g.hasOwnerDivider !== "function" || typeof g.dividerReason !== "function" || typeof g.ownerContract !== "function") { out.stale = true; return out; }
    // The Owner contract lives at the PROJECT root: `--project-dir` (the registration passes it) → CLAUDE_PROJECT_DIR → ev.cwd → process.cwd(),
    // never the session cwd alone, which is a subdirectory in a monorepo.
    out.contract = g.ownerContract(t.resolveProjectRoot(ev));
    out.g = g;
  } catch { /* a missing or broken sibling: skip */ }
  return out;
}
// Check (d). Returns the divider block text, or null (owed nothing / cannot tell). Never throws: every doubt is silence.
function dividerOwed(ev, sc, o) {
  if (process.env.WORKFLOW_KIT_OWNER_DIVIDER === "false") return null;
  const m = sc.meta;
  if (!m) return null;                                   // no session_meta (a tail read dropped it, or an odd rollout): cannot tell
  // A DECLARED NARROWING toward silence: only `vscode` (observed in Codex Desktop) and `cli` (the TUI, Owner-facing by construction) are checked.
  // `exec` is a headless seat (`-o` keeps the LAST message, so a block would replace the verdict); `mcp` and any other or missing source are
  // unobserved, and their returned message could be replaced the same way.
  if (m.source !== "vscode" && m.source !== "cli") return null;
  if (m.originator === "codex_exec") return null;        // the headless seat, spelled by originator
  if (m.originator === "Claude Code") return null;       // Claude's codex plugin: the last message returns to a Claude session, never to the Owner
  if (m.thread_source !== undefined && m.thread_source !== "user") return null;   // a spawned thread: unobserved, fails toward silence
  if (o.stale) {
    try { process.stderr.on("error", () => {}); process.stderr.write("sensor-stop-notice WARN: the sibling guard-owner-comms.mjs is stale (no hasOwnerDivider/dividerReason/ownerContract); the Owner divider check is SKIPPED. Byte-copy the v2.46.0 hooks.\n"); } catch { /* best effort */ }
    return null;
  }
  try {
    if (!o.g || !o.contract) return null;                // missing sibling or dormant (no completed Owner contract)
    return o.g.hasOwnerDivider(ev.last_assistant_message, o.contract.ownerName) ? null : o.g.dividerReason(o.contract.ownerName);
  } catch { return null; }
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
  const o = await loadOwner(ev);   // once, before evaluate: (c) uses the Owner-specific divider when a contract loads
  const verdict = evaluate(sc, finalText, o.contract ? o.contract.ownerName : undefined, o.g ? o.g.lastDividerIndex : undefined);
  const divider = dividerOwed(ev, sc, o);
  // When (d) blocks too, drop (c): the divider instruction governs where the ask goes (rule 10). (a) and (b) still combine with (d).
  if (divider) verdict.reasons = verdict.reasons.filter((r) => r !== C_REASON);
  if (!verdict.reasons.length && !divider) return ALLOW();
  // Only (d): its text alone, with no "send thread X a STOP notice" lines. (a)-(c) as well: today's lines unchanged plus the divider instruction.
  process.stdout.write(JSON.stringify({ decision: "block", reason: verdict.reasons.length ? blockReason(verdict, divider ? [`- ${divider}`] : []) : divider }));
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
