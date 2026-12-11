#!/usr/bin/env node
// workflow-kit — .claude/hooks/sensor-context-pressure.mjs. PreToolUse on a write, UserPromptSubmit and Stop (Claude lane).
// Tests: tests/context-pressure.test.mjs · Doctrine: the thread-restart digest (commands/*/thread-restart.md)
//
// WHY THIS EXISTS: the thread-restart digest is the method's answer to a long thread — a verified
// extraction, written on purpose, instead of the lossy auto-summary compaction produces. But nothing
// says WHEN. It is judgment-triggered, and the standing diagnosis of controls that stopped working is
// that SELF-KEYED TRIGGERS FAIL WHILE EXTERNALLY-FORCED ONES WORK (sensor-sweep-owed.mjs). This is the
// external force: it reads the REAL context size of the session and says, at evidence-based points,
// that the digest is owed — before compaction writes one for you.
//
// THIS IS A SENSOR, NOT A CONTROL. It never denies, exits 0 on every path, and FAILS OPEN — an
// unreadable transcript, a missing field, a subagent payload all produce silence. Silence therefore
// proves nothing about the context; only a message is evidence.
//
// THE MEASUREMENT: the newest MAIN-session assistant `usage` record in the transcript (a subagent's
// turns land in the same file with their own context and possibly their own model, and are ignored
// here); input + cache_creation + cache_read tokens partition the prompt, so their sum is the context
// size of that turn (shared with the token ledger — one function, one fact). Only the transcript
// TAIL (4 MiB) is read, so the hook stays cheap on a large session — if more than that of subagent
// records follows the newest main turn, the sensor is silent until the next main turn writes a
// fresh record; it fails open, and a burst of subagent output is not the moment the digest is due.
//
// THE WINDOW is the denominator, and it is the least certain number here. Order of trust:
//   1. WORKFLOW_KIT_CONTEXT_WINDOW (tokens) — an operator's explicit override wins;
//   2. a `[1m]` marker in the model id;
//   3. a family known to ship a 1M window (KNOWN_1M below — a dated list, expected to lag; the
//      override exists because it will);
//   4. an observed size above 200k, which implies a larger window without saying which;
//   5. otherwise 200k, ASSUMED. The message says which of these it used, because a percentage
//      against a guessed denominator is a number that looks more exact than it is.
//
// WHEN IT SPEAKS: two kinds of message, each ONCE per compaction epoch.
//   · the percent LEVELS — a warning and a HARD STOP at WORKFLOW_KIT_CONTEXT_THRESHOLD_PCT (default 50) and
//     WORKFLOW_KIT_CONTEXT_HARD_PCT (default 70) of the window above. They are Owner banners and are enforced
//     as the first line of the next Owner message, as since v2.37.1. Those numbers are the Owner's.
//   · ONE absolute NOTE at 150000 tokens (WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS), whatever the window. WHY: probe of
//     1,042 desktop transcripts (2026-12-10): of 352 auto compactions, 334 came after 60+ idle minutes and none below
//     200,493 tokens on a 1M-window model. The note says: save or refresh the digest and KEEP WORKING. It never says
//     stop or restart, is not an Owner banner and is not enforced as a first line. WHY NOT STOP (v2.54.0): v2.52.0 told
//     a thread to stop at 180k, which is 18% of a 1M window; a busy thread was left idle all night at 11% context, and
//     idle is exactly what makes the app compact (334 of 352). The risk is a thread that goes IDLE large, not one that
//     works; the digest is the protection, and writing it needs no restart.
// A session that jumps straight past the hard percent line fires only the hard stop (and counts the warning as
// done). The note is independent of the levels: it fires once at 150k, in the same message when both are new.
// THE EPOCH: the newest `compact_boundary` record in the transcript tail (auto or manual; its uuid,
// else its timestamp, is its identity) starts a new epoch — when that identity differs from the one in
// state, the levels reset, so a regrown thread warns again; and only records AFTER that boundary measure the
// context (a boundary with no later main record is silence, never the stale pre-compact size). A boundary
// that has scrolled out of the tail resets nothing (the tail's first line is dropped only when it is PARTIAL).
// Zero-usage `<synthetic>` assistant records (the harness's own error notices) are skipped when measuring.
// History resets ONLY at a compaction or a new session — never at a window change — so a model switch (200k <-> 1M)
// never re-announces a level already fired in this epoch, and a HIGHER level always fires. A state file from v2.51.0
// (no `compact` field) resets at the first compact_boundary in the tail and otherwise its fired level stands. State is a tiny per-session file under the OS temp dir (WORKFLOW_KIT_CONTEXT_STATE_DIR
// overrides), shared by every event. Two processes handed the same state at once may both announce: a visible
// duplicate, never a silence, and not serialized here (NOTE, not a bug).
//
// STOP (Owner ruling D-50: alerts were being blown past unseen): Stop shares ONE read-reconcile-measure path with
// every other event (`observe`) and does two things, each at most ONCE per level per epoch, never when
// stop_hook_active, failing OPEN on any error: (1) a level NEWLY crossed (and the 150k note, when no earlier event gave it —
// a turn of reads fires no hook between two prompts, so a thread can cross the line and go IDLE unwarned) is announced
// by blocking once with the banner or the note; (2) a level that fired but whose banner the final message's first line is not is
// enforced the same way ({"decision":"block","reason":…}, exit 0). It does NOT fire on a waiting stop whose level
// has not changed. The boundary is reconciled before either check, so a compaction clears an owed banner.
// BEST EFFORT: whether the desktop writes the final assistant record before it runs Stop is UNPROVEN; if not, the
// measure is one turn behind and the next event catches up. The message text comes from last_assistant_message.
//
// HOW IT REACHES THE MODEL: `hookSpecificOutput.additionalContext` on stdout, which Claude Code
// feeds to the model on an exit-0 PreToolUse or UserPromptSubmit hook (hookEventName echoes the
// payload's hook_event_name; the level state is shared by every event); the same text also goes to stderr for the
// transcript view. (The kit's older sensors write stderr only; whether that text reaches the model
// is a harness fact this file does not assert about them.)
//
// CODEX LANE: the payload carries no transcript_path, so this exits silently there; it installs
// (the two hook trees stay byte-identical) and is not registered, like the Stop sensors.
//
// OFF SWITCH: WORKFLOW_KIT_CONTEXT_SENSOR="false" (explicit string compare).
//
// Origin: the transcript-tail read, the prompt-size sum, the window inference and the bucket
// re-reminder are ECC's scripts/lib/transcript-context.js + scripts/hooks/suggest-compact.js
// (affaan-m/ECC @ 22e8cf0, MIT); rewritten in this kit's hook idiom, pointed at the digest rather
// than at /compact, and defaulted to 50% rather than 80% because the digest is written BEFORE
// pressure, not at it.

import { closeSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, realpathSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { summarizeTranscript } from "./sensor-token-ledger.mjs";

const ALLOW = () => process.exit(0);
const TAIL_BYTES = 4 * 1024 * 1024;   // the newest usage record is what matters; a single record over 4 MiB is out of model
const STANDARD_WINDOW = 200_000;
const LARGE_WINDOW = 1_000_000;
// Families known to ship a 1M window as of 2026-09-03 (Anthropic's model docs). Matched on BOTH
// boundaries: the family must start the id or follow a non-alphanumeric character, and a `-mini` or
// other letter suffix does not match while a dated suffix (`-20260115`) does. EXPECTED TO LAG; the
// override exists because it will.
const KNOWN_1M = ["claude-opus-5", "claude-fable-5", "claude-mythos-5", "claude-sonnet-5"];

// The tail's first line is dropped only when it is PARTIAL: the byte before the cutoff is read, and when it is a newline the
// first line is whole (a boundary that starts exactly at the cutoff must survive).
// The harness's own zero-usage `<synthetic>` assistant records (an API error notice) are never the context size. Decided on the
// PARSED message's own model, so a tool call whose input merely contains that text keeps its record.
function isSynthetic(line) {
  if (!line.includes("<synthetic>")) return false;
  try { const e = JSON.parse(line); return !!(e && e.message && e.message.model === "<synthetic>"); } catch { return false; }
}

function readTail(file, maxBytes) {
  const size = statSync(file).size;
  if (size <= maxBytes) return readFileSync(file, "utf8");
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(maxBytes + 1);
    readSync(fd, buf, 0, maxBytes + 1, size - maxBytes - 1);
    if (buf[0] === 0x0a) return buf.subarray(1).toString("utf8");
    const tail = buf.subarray(1).toString("utf8");
    return tail.slice(tail.indexOf("\n") + 1);
  } finally { closeSync(fd); }
}

function familyMatch(model, family) {
  let from = 0;
  for (;;) {
    const i = model.indexOf(family, from);
    if (i === -1) return false;
    const before = i === 0 ? "" : model[i - 1];
    const rest = model.slice(i + family.length);
    if (!/[A-Za-z0-9]/.test(before) && !/^[A-Za-z0-9]/.test(rest) && !/^-[A-Za-z]/.test(rest)) return true;
    from = i + 1;
  }
}

// EXPORTED for the test. Returns { window, source } where source names which rule decided.
export function resolveWindow(tokens, model, env = process.env) {
  const override = /^\d+$/.test(env.WORKFLOW_KIT_CONTEXT_WINDOW || "") ? Number(env.WORKFLOW_KIT_CONTEXT_WINDOW) : NaN;
  if (Number.isInteger(override) && override > 0) return { window: override, source: "override" };
  const m = typeof model === "string" ? model : "";
  if (m.includes("[1m]")) return { window: LARGE_WINDOW, source: "model marker" };
  if (KNOWN_1M.some((f) => familyMatch(m, f))) return { window: LARGE_WINDOW, source: "known family" };
  if (Number.isFinite(tokens) && tokens > STANDARD_WINDOW) return { window: LARGE_WINDOW, source: "inferred from size (assumed 1M)" };
  return { window: STANDARD_WINDOW, source: "assumed 200k — set WORKFLOW_KIT_CONTEXT_WINDOW" };
}

function pct(env, key, dflt) {
  const raw = env[key] || "";
  const v = /^\d+$/.test(raw) ? Number(raw) : NaN;
  return Number.isInteger(v) && v > 0 && v <= 100 ? v : dflt;
}

// EXPORTED for the test: 0 below the warn threshold, 1 at/above it, 2 at/above the hard-stop threshold.
export function levelOf(tokens, window, warnPct, hardPct) {
  const p = (100 * tokens) / window;
  if (p >= hardPct) return 2;
  if (p >= warnPct) return 1;
  return 0;
}

function absTokens(env, key, dflt) {
  const raw = env[key] || "";
  const v = /^\d+$/.test(raw) ? Number(raw) : NaN;
  return Number.isSafeInteger(v) && v > 0 ? v : dflt;
}

// EXPORTED for the test: 0 below the absolute line, 1 at/above it. There is one line and no hard stop.
export function absLevelOf(tokens, line) {
  return tokens >= line ? 1 : 0;
}

// EXPORTED for the test: the newest compact_boundary record in the text — { id, end } where end is the
// offset just past its line — or null. Only lines that mention the subtype are parsed.
export function lastBoundary(text) {
  let found = null;
  let pos = 0;
  while (pos < text.length) {
    let nl = text.indexOf("\n", pos);
    if (nl === -1) nl = text.length;
    const line = text.slice(pos, nl);
    if (line.includes("compact_boundary")) {
      try {
        const e = JSON.parse(line);
        if (e && e.type === "system" && e.subtype === "compact_boundary") {
          const id = typeof e.uuid === "string" && e.uuid ? e.uuid : (typeof e.timestamp === "string" ? e.timestamp : "");
          if (id) found = { id, end: Math.min(nl + 1, text.length) };
        }
      } catch { /* not a record */ }
    }
    pos = nl + 1;
  }
  return found;
}

// EXPORTED for the test: the banner is the FIRST line of the message, exact text.
export function banner(level, percent) {
  return level === 2
    ? `**CONTEXT WINDOW — HARD STOP ~${percent}%: write the restart digest now and restart before further work**`
    : `**CONTEXT WINDOW WARNING — ~${percent}%: restart this thread at the next natural breakpoint (push / chip end)**`;
}

// EXPORTED for the test: the absolute NOTE. It names the line and why it exists, tells the thread to save or refresh its
// digest and carry on, and is NOT an Owner banner (no first-line rule). It never says stop or restart.
export function noteText(tokens, line, percent) {
  const k = (n) => `${Math.round(n / 1000)}k`;
  const lineText = line % 1000 === 0 ? `${line / 1000}k` : `${line}-token`;   // an override that is not a whole thousand is printed exactly
  return `CONTEXT NOTE — ~${k(tokens)} tokens (at or above the ${lineText} line; ~${percent}% of the window): the app can auto-compact a large thread that sits idle for about an hour. Save or refresh your digest now and keep working; this is not an Owner banner.`;
}

export function message({ tokens, window, source, percent, level, bannerText }) {
  const k = (n) => `${Math.round(n / 1000)}k`;
  return `${bannerText || banner(level, percent)}\nPut the line above VERBATIM as the FIRST line of your next message to the Owner.\n` +
    `(${k(tokens)} of ${k(window)} tokens; window: ${source}. This sensor only reports.)`;
}

function stateFileFor(ev) {
  const file = typeof ev.transcript_path === "string" ? ev.transcript_path : "";
  const key = (typeof ev.session_id === "string" && ev.session_id) || (file && path.basename(file));
  if (!key) return null;
  const stateDir = process.env.WORKFLOW_KIT_CONTEXT_STATE_DIR || os.tmpdir();
  return { stateDir, stateFile: path.join(stateDir, `workflow-kit-context-${key.replace(/[^A-Za-z0-9._-]/g, "_")}`) };
}
// State is JSON: { window, fired, surfaced, blocked, banner, note } — the highest level announced, the highest
// seen as an Owner-message first line, the highest a Stop block was spent on, the banner text to match, and 1 once the
// 150k note has been given in this epoch.
function readState(stateFile) {
  try {
    const st = JSON.parse(readFileSync(stateFile, "utf8"));
    if (st && typeof st === "object") return st;
  } catch { /* first time */ }
  return null;
}
// Returns true only when the state was persisted. The Stop BLOCK is gated on it (an unrecorded block would
// repeat as a forced continuation every turn); the level announcement is not (a repeat is merely visible).
function writeState(stateDir, stateFile, st) {
  try {
    mkdirSync(stateDir, { recursive: true });
    let lst = null; try { lst = lstatSync(stateFile); } catch { /* absent */ }
    if (lst && !lst.isFile()) return false;   // never through a symlink
    writeFileSync(stateFile, JSON.stringify(st));
    return true;
  } catch { return false; }
}

// THE ONE READ-RECONCILE-MEASURE PATH, shared by Stop and every other event so the two cannot drift: read the tail,
// find the newest compact_boundary, reset the state when it is a different one than on record, measure only the records
// after it (zero-usage <synthetic> records are skipped — they would mask the real size), resolve the window and the levels.
// Returns null when there is no readable regular-file transcript; { tokens: 0 } when nothing post-boundary can be measured.
function observe(ev) {
  const file = ev.transcript_path;
  if (typeof file !== "string" || !file) return null;             // Codex payloads land here
  let text;
  try { if (!lstatSync(file).isFile()) return null; text = readTail(file, TAIL_BYTES); } catch { return null; }   // symlinked transcript: out of model, not read
  const cb = lastBoundary(text);
  const loc = stateFileFor(ev);
  let st = loc ? readState(loc.stateFile) : null;
  if (cb && loc && st && st.compact !== cb.id) {          // a DIFFERENT boundary than the one on record ⇒ a new epoch
    st = { fired: 0, surfaced: 0, blocked: 0, compact: cb.id };
    writeState(loc.stateDir, loc.stateFile, st);          // persisted even when this call stays silent
  }
  const measured = (cb ? text.slice(cb.end) : text).split("\n").filter((l) => !isSynthetic(l)).join("\n");
  const sum = summarizeTranscript(measured);
  // The MAIN session's newest record. A subagent's turn lands in the same transcript with its own,
  // unrelated context size; measuring that would silence or fire this sensor on the wrong number.
  const tokens = sum.context_now_main;
  if (!(tokens > 0)) return { loc, st, cb, tokens: 0 };
  const { window, source } = resolveWindow(tokens, sum.model_main);   // the MAIN session's model sets the denominator
  const warn = pct(process.env, "WORKFLOW_KIT_CONTEXT_THRESHOLD_PCT", 50);
  const hard = pct(process.env, "WORKFLOW_KIT_CONTEXT_HARD_PCT", 70);
  const absLine = absTokens(process.env, "WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS", 150_000);
  const level = levelOf(tokens, window, warn, hard);
  const absLevel = absLevelOf(tokens, absLine);
  const percent = Math.round((100 * tokens) / window);
  return { loc, st, cb, tokens, window, source, level, absLevel, percent, bannerText: level > 0 ? banner(level, percent) : "", noteText: absLevel > 0 ? noteText(tokens, absLine, percent) : "" };
}
// The state this measurement counts against: the one on record, else a fresh one. History resets ONLY at a compaction (a new
// epoch, in `observe`) or a new session — never at a window change, so a model switch never re-announces a level already
// fired in this epoch, and a higher level always fires.
function stateOf(o) {
  return o.st || { fired: 0, surfaced: 0, blocked: 0, compact: o.cb ? o.cb.id : undefined };
}

// Stop. (1) A level NEWLY crossed in this epoch that no earlier event announced (a turn of reads fires no hook between two
// prompts) is announced here: block ONCE with the banner. (2) A level that fired but whose banner the Owner-facing message did
// not open with: block ONCE. Never when stop_hook_active; at most one block per level per epoch; fails OPEN. The boundary is
// reconciled BEFORE either check, so a compaction clears an owed banner. BEST EFFORT: whether the desktop writes the final
// assistant record before it runs Stop is unproven — then the measure is one turn behind, and the next event catches up.
function stopMain(ev) {
  const loc = stateFileFor(ev);
  if (!loc) return ALLOW();
  const o = observe(ev);
  if (!o) return ALLOW();                                   // no readable transcript ⇒ nothing can be reconciled or measured: silent
  let st = o.tokens > 0 ? stateOf(o) : o.st;
  const msg = ev.last_assistant_message;
  if (typeof msg !== "string") return ALLOW();
  const owed = (banner) => `The context-window banner is owed and your message did not open with it. Put this line VERBATIM as the FIRST line of your message to the Owner, then continue:\n${banner}`;
  // The 150k note rides on the first block this Stop makes, or is the block itself; once per epoch; never on a continuation.
  const noteOwed = o.tokens > 0 && o.absLevel > 0 && !ev.stop_hook_active && !(st && st.note);
  const tail = noteOwed ? `\n${o.noteText}` : "";
  const block = (reason) => { process.stdout.write(JSON.stringify({ decision: "block", reason })); process.exit(0); };
  if (o.tokens > 0 && o.level > 0 && !ev.stop_hook_active && o.level > ((st && st.fired) || 0)) {
    const next = { ...st, fired: o.level, banner: o.bannerText };
    if (msg.split("\n")[0].trim() === o.bannerText.trim()) { st = { ...next, surfaced: o.level }; writeState(loc.stateDir, loc.stateFile, st); }
    else {
      if (!writeState(loc.stateDir, loc.stateFile, { ...next, blocked: o.level, ...(noteOwed ? { note: 1 } : {}) })) return ALLOW();   // cannot record the block ⇒ never spend it
      return block(owed(o.bannerText) + tail);
    }
  } else if (st && st.fired > (st.surfaced || 0) && typeof st.banner === "string") {
    if (msg.split("\n")[0].trim() === st.banner.trim()) { st = { ...st, surfaced: st.fired }; writeState(loc.stateDir, loc.stateFile, st); }
    else if (!ev.stop_hook_active && (st.blocked || 0) < st.fired) {   // already continuing from a block — never loop; one block per level
      if (!writeState(loc.stateDir, loc.stateFile, { ...st, blocked: st.fired, ...(noteOwed ? { note: 1 } : {}) })) return ALLOW();
      return block(owed(st.banner) + tail);
    }
  }
  if (!noteOwed) return ALLOW();
  if (!writeState(loc.stateDir, loc.stateFile, { ...st, note: 1 })) return ALLOW();   // cannot record the block ⇒ never spend it
  return block(o.noteText);
}

function main(raw) {
  if (process.env.WORKFLOW_KIT_CONTEXT_SENSOR === "false") return ALLOW();
  let ev;
  try { ev = JSON.parse(raw); } catch { return ALLOW(); }
  if (ev === null || typeof ev !== "object") return ALLOW();
  if ("agent_id" in ev || "agent_type" in ev) return ALLOW();      // never nag a subagent
  if (ev.hook_event_name === "Stop") return stopMain(ev);
  const o = observe(ev);
  if (!o || !(o.tokens > 0) || (o.level === 0 && o.absLevel === 0) || !o.loc) return ALLOW();
  const st = stateOf(o);
  const levelNew = o.level > (st.fired || 0);                // each level fires once per epoch; a jump to 2 marks 1 done too
  const noteNew = o.absLevel > 0 && !st.note;                // the 150k note: once per epoch
  if (!levelNew && !noteNew) return ALLOW();
  const text2 = [levelNew ? message({ tokens: o.tokens, window: o.window, source: o.source, percent: o.percent, level: o.level, bannerText: o.bannerText }) : "", noteNew ? o.noteText : ""].filter(Boolean).join("\n");
  writeState(o.loc.stateDir, o.loc.stateFile, { ...st, ...(levelNew ? { fired: o.level, banner: o.bannerText } : {}), ...(noteNew ? { note: 1 } : {}) });   // an announcement never blocks: if it cannot be remembered it may repeat, and a repeat is visible — silence is not
  try { process.stderr.write(`sensor-context-pressure: ${text2}\n`); } catch { /* ignore */ }
  const hookEventName = ev.hook_event_name === "UserPromptSubmit" ? "UserPromptSubmit" : "PreToolUse";
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext: text2 } }));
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
  process.stdin.on("end", () => { try { main(raw); } catch { ALLOW(); } });
  process.stdin.on("error", ALLOW);
}
