#!/usr/bin/env node
// workflow-kit — .claude/hooks/guard-owner-comms.mjs. A Claude Code **Stop** hook: the mechanical
// half of rule 1 of `core/OWNER_COMMS.md` § "How to talk to <Owner> — Owner, not a developer".
//
// THIS IS A SENSOR, NOT A CONTROL. It **FAILS OPEN** — every parse error, missing field, unreadable
// transcript, absent or unfinished `core/OWNER_COMMS.md`, and every unrecognized shape ALLOWS. A
// clean run therefore proves NOTHING about a message. Do not describe it as enforcement anywhere
// (the kit's `PORTABILITY.md` § the Owner-comms sensor, in the workflow-kit repository; `core/INVARIANTS.md` epistemic rules 2 & 10 — a control
// believed to enforce something it does not is worse than no control).
//
// WHY IT EXISTS: rule 1 already said "answer first, in one sentence" when an Owner asked a three-word
// question and got ~500 words of unrequested inventory, then had to reply "give me the short
// version". The rule was in context and lost. A prompt is not a control, and an "acknowledge you read
// the rules" ritual is worse than nothing — an agent asked to acknowledge always acknowledges. So
// this does not ask whether the rules were read; it looks at what was actually produced.
//
// WHAT IT CANNOT DO — stated plainly. A Stop hook fires AFTER the final message has been generated
// and shown. Blocking does NOT retract it; it forces the agent to emit an ADDITIONAL message. So the
// Owner sees the over-long answer and then a corrected one — mechanically the "give me the short
// version" round-trip they were doing by hand, minus the asking. That is the real benefit and the
// honest limit. It is why the block text asks for a corrected FOLLOW-UP: an agent that believes the
// original was suppressed writes a replacement, which lands as a non-sequitur.
//
// WHAT IT CHECKS — the FINAL assistant message only, which is the ANSWER. Mid-turn preambles before a
// tool call ("let me check the config") are useful narration and are deliberately NOT inspected; the
// same words in the closing message mean the answer is narrating work instead of reporting it.
//   1. NARRATION in the final message — announcing work rather than stating the result.
//   2. SIZE MISMATCH — a short question answered at length.
//   3. THE REPORT NUDGE (v2.50.0, rule 10; `stopNudge`). Rule 10 keeps the Owner informed by the thread's checklist while work
//      runs and by ONE report when the thread stops for them, so a stop that only WAITS must pass: this hook never asks for a
//      divider on every final. It nudges once, and only in two cases, both read from the final message alone:
//        · ASK WITHOUT A REPORT: no divider, but the message asks the Owner for something (a rule-8 label line, or a
//          `## Needs you` section holding an ask). An ask belongs inside a report.
//        · REPORT INCOMPLETE: the divider `*******INFORMATION FOR <OWNER>********` is there (the legacy two-line form is
//          still accepted) but, below it, there is no `Update <n> · <time> · …` line or no `## Needs you` heading.
//      An empty message, "Working." and any prose with no ask and no divider are waiting stops and PASS; so does a complete
//      report. Presence only, never form: the recap, the numbers and the compliance lines are not read. KNOWN LIMIT: a question
//      asked in plain prose, with no label and no `## Needs you`, is not seen and passes in both lanes (fail-open by design; the
//      report rule binds on the agent). The report boundary is the last divider OUTSIDE a code fence (a report that shows the
//      opener in a paste block still passes; a wholly fenced report passes), and a quoted label in a fence is no ask. It reads the
//      payload's `last_assistant_message`, not the transcript, and the nudge runs BEFORE the transcript is read (an unreadable or
//      tool-rows-only transcript cannot hide an ask; the payload's message is also the final message for checks 1 and 2). It runs only when ALL hold:
//      `hook_event_name` is "Stop" (SubagentStop is its own event), the payload has no `agent_id`, and
//      `stop_hook_active` is an explicit `false`. It keys NEVER on `agent_type`: a main session started with
//      `--agent` sends `hook_event_name:"Stop"` WITH `agent_type` and no `agent_id` (observed, Claude Code
//      2.1.312), and that is the Owner's own session. A payload without a string `last_assistant_message`
//      skips it (a fenced report counts). A headless `claude -p` run in an adopter gets one nudge when it asks without
//      a report; so does a stop while background agents run. Off switch for this check alone:
//      WORKFLOW_KIT_OWNER_DIVIDER="false". The Codex lane runs the same predicate from `sensor-stop-notice.mjs`, which
//      loads `stopNudge` from this file. Two detectors are DUPLICATED here from that file (`hasLabel`, `hasNeedsYouAsk`),
//      because the sensor must not import this file statically; tests/owner-divider.test.mjs pins that the copies agree.
//
// WHY FAIL OPEN, when this kit's write guards fail CLOSED: those fail closed because the cost of a
// wrong write is unrecoverable. Here the cost of a wrong BLOCK is a wedged session that cannot finish
// a turn. A comms nudge must never be able to stop work.
//
// PARAMETERIZATION — the sensor is repo-agnostic; everything Owner-specific is READ FROM the
// generated `core/OWNER_COMMS.md` (a `[G]` doc), never baked in:
//   · the Owner's NAME, from the `## How to talk to <name> — Owner, not a developer` heading;
//   · the Owner's QUESTION SHORTHAND, from the `` `TOKEN` = gloss `` definitions — one per line or
//     inline in prose, both are real adopter formats. A token whose gloss contains "?" is one of the
//     Owner's questions (e.g. "AR = archive ready?"), so it counts as a short question even though
//     it carries no "?" and no opener word. A gloss without "?" is an INSTRUCTION (e.g. "MIS = make
//     it so"), and an instruction fairly earns a work report.
// DORMANT UNTIL NAMED: if `core/OWNER_COMMS.md` is absent, has no such heading, or still carries an
// unfilled `{{OWNER_NAME}}`, the sensor ALLOWS unconditionally. Run `init --owner-name <name>`, or
// fill the placeholder by hand, to arm it.
//
// LOOP SAFETY: `stop_hook_active` is true when the agent is already continuing because of this hook.
// Blocking again there would loop forever, so that state always allows — one block per turn, max.
//
// OFF SWITCH: WORKFLOW_KIT_COMMS_GUARD="false" (explicit string compare — the STRING "false" is
// truthy, so a truthiness read here would be a bug).

import { readFileSync, statSync, openSync, readSync, closeSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ALLOW = () => process.exit(0);

// Announcements of work, matched PER SEGMENT (see detectNarration) rather than by one regex sweeping
// the whole message. Anchored with ^ so it can only fire at the start of a sentence or list item —
// which also means no ambiguous `\s+`/`\s*` seam and therefore no backtracking blow-up on a long run
// of whitespace. "let me know" is excluded: that is an offer, not narration, and the single most
// common false positive.
const WORK_VERB = String.raw`(?:check|look|see|inspect|verify|confirm|run|start|begin|take a look|dig|trace|read|find|figure)`;
// UNCONDITIONAL narration: "Let me check…", "Checking now". There is no reading of these in a CLOSING
// message that is not announcing work instead of reporting it, so no escape hatch applies.
const NARRATION_ALWAYS_RE = new RegExp(
  String.raw`^(?:` +
  String.raw`(?:now\s+|first,?\s+|so\s+)?let(?:'s| us| me)\s+(?!know)(?:just\s+|quickly\s+|now\s+)?${WORK_VERB}` +
  String.raw`|(?:completing|finishing|starting) the (?:inventory|sweep|check|review)` +
  String.raw`|inspecting now|checking now|looking now` +
  String.raw`)`,
  "i",
);
// CONDITIONAL narration: "I'll check…". Identical words serve two opposite purposes — announcing work
// now, or committing to work later. Only this branch consults DEFERRAL_RE; applying that exemption to
// "Let me check…" as well let "Let me check the config, then I'll report back" through on the word
// "then", which is plainly narration.
const NARRATION_UNLESS_DEFERRED_RE = new RegExp(
  String.raw`^i(?:'ll| will| am going to| am about to)\s+(?:just\s+|now\s+|first\s+)?${WORK_VERB}`,
  "i",
);
// Markdown furniture at the head of a segment: list bullets, ordered markers, quotes, bold/italic.
// Without stripping these, "- Let me check the config" reads as mid-sentence and slips the anchor
// while "1. Let me check…" matches — an accidental split, not a deliberate scope choice.
const SEGMENT_LEAD_RE = /^[\s>]*(?:[-*+]\s+|\d+[.)]\s+)?[*_`]*\s*/;
// A FUTURE COMMITMENT is not narration. "I'll run the deploy once you approve" and "I'll check back
// tomorrow" are idiomatic, rule-1-compliant ways to close a message to a decision-maker; blocking
// them costs the Owner a redundant extra message, which is the exact noise this hook exists to cut.
// Consulted ONLY by the "I'll …" branch. "then" is included because on that branch it chains a
// commitment ("I'll check the logs, then send the summary" — still a promise about later work); on the
// "Let me …" branch it would have been a hole, which is exactly why that branch never consults this.
const DEFERRAL_RE = /\b(?:once|after|when|unless|then|tomorrow|later|next week|next time|before you|you approve|you say|you want|you'd like|on your go|say the word|if you)\b/i;
// An explicit NOW beats a deferral word elsewhere in the same sentence. "I'll check the config now;
// if you have questions, ask" is present-tense narration that the unrelated "if you" would otherwise
// excuse — the deferral test looks anywhere in the segment, so it needs this counterweight.
const IMMEDIACY_RE = /\b(?:now|right away|immediately|straight away|as we speak)\b/i;

// A SHORT question from the Owner: an explicit yes/no opener, a brief line ending in "?", or one of
// the Owner's own question tokens harvested from core/OWNER_COMMS.md.
const YES_NO_OPENER_RE = /^\s*(?:ready|should|shall|can|could|will|would|is|are|was|were|do|does|did|have|has|any|anything|anyway|ok|okay)\b/i;
// An explicit REQUEST FOR DETAIL is not a question that wants "a line or two and a stop" — it is a
// question whose correct answer is long. Without this, "can you give me the full inventory?" (7
// words, ends in "?") is flagged, and the block text tells the agent to withhold the very thing the
// Owner just asked for — the sensor actively working against rule 1 instead of for it.
// PHRASES, not bare quantifiers. An early version listed words like "all", "every", "list" and
// "summary" on their own, which quietly disabled the check for ordinary short questions — "Are all
// tests passing?" and "Is the summary ready?" are yes/no questions, not requests for elaboration.
// Every entry here has to read as "give me more", not merely contain a word that sometimes does.
// Requires an explicit REQUEST framing, not merely a detail-ish noun. A noun-phrase list still
// exempted "Are the details correct?" and "Is the full report ready?", which are yes/no questions —
// the exemption has to key on the Owner ASKING for elaboration, not on the topic being detailed.
const DETAIL_REQUEST_RE = new RegExp(
  String.raw`\b(?:` +
  String.raw`walk me through|deep dive|long version|in (?:full )?detail|spell (?:it|this) out|elaborate|everything you` +
  String.raw`|(?:give|send|show|share|list) me\b[^?]*\b(?:detail|everything|all|full|whole|list|inventory|breakdown|rundown)` +
  String.raw`|(?:can|could|would|will) you\b[^?]*\b(?:detail|everything|full|whole|breakdown|rundown|walk me)` +
  String.raw`)`,
  "i",
);
const SHORT_Q_WORDS = 12;
// Generous on purpose: only an egregious mismatch fires, so a short question that genuinely needs a
// real answer is never punished. The transcript that motivated this was ~500 words to 3 words.
const OVER_ANSWER_WORDS = 350;

// The `[G]` contract doc. Heading shape is fixed by templates/OWNER_COMMS.md.tmpl; the name is not.
const OWNER_COMMS_REL = path.join("core", "OWNER_COMMS.md");
const OWNER_HEADING_RE = /^##\s+How to talk to\s+(.+?)\s+—\s+Owner, not a developer\s*$/m;
// `TOKEN` = gloss — token is short + ALL-CAPS (the shorthand convention). UNANCHORED: adopters write
// their definitions one per line OR inline in prose ("Alex types `AR` = archive ready? when …"), and
// the line-anchored rule this replaces harvested ZERO tokens from an inline-prose doc — question
// coverage silently off (executed against a real adopter doc downstream). The gloss is therefore not
// captured here: it runs to the NEXT definition or blank line (see ownerContract).
const SHORTHAND_DEF_RE = /`([A-Z][A-Z0-9]{0,7})`\s*=\s*/g;
// The template QUOTES the row format in its prose as `` `TOKEN` = gloss `` — a double-backtick code
// span, OUTSIDE the fence. That is a format MENTION, not a definition: left in place, the unanchored
// harvest would read TOKEN as a real definition, which both defeats the empty-harvest warning below
// (the mention would count as a successfully parsed row) and plants a phantom token one prose edit
// away from gaining a "?". Same principle as stripFences: quoted format is not vocabulary.
const FORMAT_MENTION_RE = /``[^\n]*?``/g;
// The WARN's "does this doc even TRY to define shorthand?" detector — deliberately LOOSER than the
// harvester. It also matches a double-backtick row (a shape a human plainly wrote as a definition
// but the parser cannot read; single backticks are the documented format) and it runs on the RAW
// text, so the fenced format examples and a kept intro-paragraph mention count as section
// apparatus. Anything this shape with zero PARSED definitions means the sensor is blind to
// vocabulary the doc visibly carries — that state warns, it never runs silently.
const DEF_SHAPED_RE = /`{1,2}[A-Z][A-Z0-9]{0,7}`{1,2}\s*=\s*/;

// Fenced blocks are not prose. Used for BOTH the shorthand harvest (the template's EXAMPLE rows live
// in a fence, so an adopter who never replaced them does not get someone else's vocabulary treated as
// their own) and the message checks (quoted evidence is not narration, and a pasted diff is not an
// over-answer). Handles backtick AND tilde fences; both are valid CommonMark.
// LINEAR (v2.50.0). The three lazy regexes this replaces (`^[ \t]*```[\s\S]*?^[ \t]*```[ \t]*$`, its `~~~` twin and ```` ```[\s\S]*?``` ````)
// rescanned the rest of the text from every opener-like line that had no closer, so a 400,000-character final of "```x\n" repeated ran past the
// hook's 10 s timeout. Same results on well-formed input: a block fence is a line opening with optional spaces then the marker, closed by the
// next line of optional spaces, the same marker and optional spaces; the whole span becomes one space. An unterminated opener keeps its text, and
// once one search for a closer has failed no later opener of that kind can succeed, so none searches again. Inline ```...``` pairs follow.
function stripBlockFences(s, marker) {
  if (!s.includes(marker)) return s;
  const lines = s.split("\n"), out = [];
  const indent = (l) => { let k = 0; while (k < l.length && (l[k] === " " || l[k] === "\t")) k++; return k; };
  const isOpener = (l) => l.startsWith(marker, indent(l));
  const isCloser = (l) => {
    const k = indent(l);
    if (!l.startsWith(marker, k)) return false;
    for (let m = k + marker.length; m < l.length; m++) if (l[m] !== " " && l[m] !== "\t" && l[m] !== "\r") return false;
    return true;
  };
  let failed = false;
  for (let i = 0; i < lines.length; i++) {
    if (!failed && isOpener(lines[i])) {
      let j = i + 1;
      while (j < lines.length && !isCloser(lines[j])) j++;
      if (j < lines.length) { out.push(lines[j].endsWith("\r") ? " \r" : " "); i = j; continue; }
      failed = true;
    }
    out.push(lines[i]);
  }
  return out.join("\n");
}
function stripInlineFences(s) {
  let out = "", pos = 0;
  for (;;) {
    const a = s.indexOf("```", pos);
    if (a < 0) break;
    const b = s.indexOf("```", a + 3);
    if (b < 0) break;
    out += s.slice(pos, a) + " ";
    pos = b + 3;
  }
  return out + s.slice(pos);
}
export const stripFences = (s) => stripInlineFences(stripBlockFences(stripBlockFences(s, "```"), "~~~"));

// Read the Owner contract. Returns null (⇒ the sensor is DORMANT and allows) when there is no doc,
// no heading in the exact shape this hook parses, or an unfilled {{OWNER_NAME}}. Never throws.
//
// EXPORTED because `bin/init.mjs` reports the sensor's armed/dormant state to the adopter and MUST
// decide it with this exact predicate. Two hand-kept copies of "is it armed?" drifted once already:
// a heading whose em dash had been normalized, or retitled, or absent entirely, left init printing
// ARMED while this function returned null and the hook allowed unconditionally — a false statement
// about a control's state, which is the one thing this kit exists to prevent. One function, one
// answer. (init imports it from the kit; the copy installed into an adopter only ever runs as a
// script, guarded below.)
export function ownerContract(projectRoot) {
  let text;
  try { text = readFileSync(path.join(projectRoot, OWNER_COMMS_REL), "utf8"); } catch { return null; }
  const m = OWNER_HEADING_RE.exec(text);
  if (!m) return null;
  const ownerName = m[1].trim();
  if (!ownerName || ownerName.includes("{{")) return null; // generated but never completed
  // Harvest from the FENCE-STRIPPED doc: the template's EXAMPLE rows live in a fence, so an adopter
  // who never replaced them does not get someone else's vocabulary treated as their own. A
  // definition's gloss runs to the next definition or blank line; a gloss that asks ("?") marks a
  // question token, one that doesn't is an instruction.
  const src = stripFences(text).replace(FORMAT_MENTION_RE, " ");
  const defs = [...src.matchAll(SHORTHAND_DEF_RE)];
  const tokens = new Set();
  for (let i = 0; i < defs.length; i++) {
    const start = defs[i].index + defs[i][0].length;
    let gloss = src.slice(start, i + 1 < defs.length ? defs[i + 1].index : src.length);
    // A gloss never crosses a blank line — including a CRLF one. Without \r in the class, a doc
    // saved with Windows line endings never terminates a gloss ("\r\n\r\n" has \r between the two
    // \n), a "?" in unrelated later prose bleeds into an instruction's gloss, and the instruction
    // becomes a question token — a false block.
    const para = gloss.search(/\n[ \t\r]*\n/);
    if (para !== -1) gloss = gloss.slice(0, para);
    if (gloss.includes("?")) tokens.add(defs[i][1]);
  }
  // ZERO definitions parsed while the doc visibly CARRIES definition-shaped rows (per the LOOSE
  // detector above — fenced examples, a double-backtick row, a kept format mention all count):
  // question coverage is off, and this kit has no fallback vocabulary to fail toward — it knows no
  // Owner. main() surfaces that as a NON-BLOCKING stderr warning instead of running silently
  // uncovered. Zero definition-shaped text ANYWHERE is a legitimate no-shorthand doc: stay silent.
  // This keys on parsed DEFINITIONS, not question tokens — an all-instruction vocabulary (no "?"
  // in any gloss) parsed fine and warns about nothing.
  const shorthandUnharvested = defs.length === 0 && DEF_SHAPED_RE.test(text);
  return { ownerName, questionTokens: [...tokens], shorthandUnharvested };
}

// Narration detection, segment by segment. Returns the offending segment, or null.
function detectNarration(message) {
  for (const raw of stripFences(message).split(/(?<=[.!?])\s+|\n+/)) {
    const seg = raw.replace(SEGMENT_LEAD_RE, "").trim();
    if (!seg) continue;
    if (NARRATION_ALWAYS_RE.test(seg)) return seg;
    // "I'll check…" only counts as narration when it is NOT a deferred commitment — and an explicit
    // "now" in the same sentence overrides a deferral word that belongs to some other clause.
    if (NARRATION_UNLESS_DEFERRED_RE.test(seg) && (!DEFERRAL_RE.test(seg) || IMMEDIACY_RE.test(seg))) return seg;
  }
  return null;
}

function readTail(file, maxBytes = 2 * 1024 * 1024) {
  const size = statSync(file).size;
  if (size <= maxBytes) return readFileSync(file, "utf8");
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(maxBytes);
    readSync(fd, buf, 0, maxBytes, size - maxBytes);
    // Drop the leading partial line so JSON.parse never sees a fragment.
    const tail = buf.toString("utf8");
    return tail.slice(tail.indexOf("\n") + 1);
  } finally { closeSync(fd); }
}

// Text content of a transcript entry, tool calls excluded — only what the Owner actually reads.
function textOf(entry) {
  const content = entry?.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.filter((c) => c?.type === "text" && typeof c.text === "string").map((c) => c.text).join("\n");
}

function proseWordCount(s) {
  return stripFences(s).split(/\s+/).filter(Boolean).length;
}

// The harness injects <system-reminder> (and similar) blocks INTO the user's turn — routinely, e.g.
// the project-context block on a session's first message. STRIP them and keep what the Owner actually
// typed; do NOT discard the whole turn.
//
// Discarding was the original behavior and it silently disabled the size check on exactly the turns
// the feature exists for, in BOTH orderings: a LEADING block nulled `lastUser` outright, and a
// TRAILING one inflated the word count past the short-question ceiling and removed the final "?".
// Either way a one-word question answered with a 400-word inventory sailed through. Fail-open is the
// right posture for an ERROR; it is not an acceptable answer to a shape the harness produces on
// purpose. Returns "" when nothing the Owner typed remains, and the caller treats that as no question.
const HARNESS_TAGS = String.raw`system-reminder|task-notification|command-name|command-message|command-args|local-command-stdout`;
// BOTH strip rules are anchored to a LINE START (with /m): the harness injects its blocks as their
// own lines, so an opening tag mid-sentence is the Owner QUOTING the mechanism, not an injection.
// An earlier version anchored only the UNCLOSED rule below; this one, unanchored, erased Owner-typed
// words from "Is <system-reminder>…</system-reminder> fine?" — shrinking a long question below the
// short-question ceiling and arming the size check on an input it must ignore. A false BLOCK, the
// direction that costs the Owner most (executed downstream against a real adopter of this hook).
// KNOWN RESIDUAL (deferred): a NESTED block — a tag pair inside another block of the same tag — is
// beyond the lazy matcher; the strip ends at the inner closer, the residue keeps the Owner's text
// from standing alone, and the size check then skips (allows). The harness is not observed to nest
// these blocks, the miss fails OPEN, and a balanced scanner is new surface a fail-open sensor should
// not grow speculatively. Characterization test pins today's behavior:
// tests/kit-controls.test.mjs "DEFERRED … nested injected blocks".
const HARNESS_BLOCK_RE = new RegExp(String.raw`^[ \t]*<(${HARNESS_TAGS})\b[\s\S]*?<\/\1>`, "gim");
// An UNCLOSED block — a truncated tail, or a self-closing shape — drops from its opening tag to the
// end of the turn, WHEREVER it appears. Anchoring this to the start of the string (an earlier
// attempt) left a truncated TRAILING block in place, where it inflated the word count past the
// short-question ceiling and stripped the final "?" — silently disabling the size check again, just
// from the other end. Requiring one of the known tag names is what keeps a stray "<" in the Owner's
// prose from eating their words.
// Anchored to a LINE START (with /m). The harness injects these as their own block, so an unclosed one
// always begins a line; requiring that keeps the rule from eating an inline mention — "Is
// `<system-reminder>` supported?" would otherwise be truncated to "Is `", losing the "?" and silently
// disabling the size check on a genuine short question.
const HARNESS_OPEN_TAIL_RE = new RegExp(String.raw`^[ \t]*<(?:${HARNESS_TAGS})\b[\s\S]*$`, "mi");
function ownerTypedText(s) {
  if (typeof s !== "string") return "";
  // FIXPOINT, not a single pass: stripping one own-line closed block leaves a space where it stood,
  // and a SECOND closed block glued on the same line then sits at a (whitespace-led) line start. A
  // single pass left that second block for the unclosed rule below, whose to-end-of-turn sweep
  // erased the Owner's REAL text after it (executed: two glued blocks + a genuine question → "" —
  // the size check silently off, the exact class this hook exists to keep). Each pass removes at
  // least one block or changes nothing, so the loop terminates.
  let prev;
  do { prev = s; s = s.replace(HARNESS_BLOCK_RE, " "); } while (s !== prev);
  return s.replace(HARNESS_OPEN_TAIL_RE, " ").trim();
}

// ---- rule 10: the Owner divider (v2.46.0; the report's first line since v2.50.0). EXPORTED, side-effect free: `stopNudge` below builds on it. ----
// TRUE for EITHER form. (a) CANONICAL, one line: one or more asterisks, `INFORMATION FOR <name>`, one or more asterisks, nothing
// else (star counts are ignored and need not match; stars are REQUIRED on both sides; any case; flexible whitespace in the name and
// between stars and text). (b) LEGACY two-line form, accepted in v2.46.0 only so sessions already using it are not bounced: an
// asterisks-only line (3 or more) whose next NON-BLANK line is `INFORMATION FOR <name>` (optional `#` heading marks, `*`/`_` emphasis,
// one trailing colon, nothing else). Code fences are NOT stripped: Josh's own format shows the section fenced, and this
// checks presence, not form. A non-string text or an empty name fails OPEN (true).
const ASTERISK_LINE_RE = /^[ \t]*\*{3,}[ \t]*$/;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// EVERY pattern below is LINEAR: each whitespace run is tied to a required token, and the stars around a one-line divider are stripped by a
// loop, not matched lazily (a stacked `[ \t]*` run is polynomial, and a Stop hook that outruns its timeout is killed and loses the whole nudge).
// The name may also be spelled `ownerName.toUpperCase()` (the form the nudge texts teach), so names like Weiß or ﬁona always pass.
function nameSource(ownerName) {
  const spell = (n) => n.trim().split(/\s+/).map(escapeRe).join("[ \\t]+");
  const a = spell(ownerName), b = spell(ownerName.toUpperCase());
  return a === b ? a : `(?:${a}|${b})`;
}
// The index of the LAST divider line (the one-line divider itself, or the INFORMATION line of the legacy two-line form), or -1.
// EXPORTED for tests and for `stopNudge`.
export function lastDividerIndex(text, ownerName) {
  if (typeof text !== "string" || typeof ownerName !== "string" || !ownerName.trim()) return -1;
  const name = nameSource(ownerName);
  const mid = new RegExp(String.raw`^INFORMATION[ \t]+FOR[ \t]+${name}$`, "i");
  const info = new RegExp(String.raw`^(?:#{1,6}[ \t]+)?(?:[*_]{1,3}[ \t]*)?INFORMATION[ \t]+FOR[ \t]+${name}(?:[ \t]*[*_]{1,3})?(?:[ \t]*:)?(?:[ \t]*[*_]{1,3})?$`, "i");
  const lines = text.split(/\r?\n/);
  let last = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.length > 8 && t[0] === "*" && t[t.length - 1] === "*") {          // one-line form: stars on BOTH sides, counts ignored
      let a = 0, b = t.length;
      while (a < b && t[a] === "*") a++;
      while (b > a && t[b - 1] === "*") b--;
      if (mid.test(t.slice(a, b).trim())) { last = i; continue; }
    }
    if (!ASTERISK_LINE_RE.test(lines[i])) continue;                          // legacy two-line form
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    if (j < lines.length && info.test(lines[j].trim())) { last = j; i = j; }
  }
  return last;
}
export function hasOwnerDivider(text, ownerName) {
  if (typeof text !== "string" || typeof ownerName !== "string" || !ownerName.trim()) return true;
  return lastDividerIndex(text, ownerName) >= 0;
}
// ---- rule 8 / rule 10 detectors for stopNudge. DUPLICATED from sensor-stop-notice.mjs (hasLabel, hasNeedsYouAsk), which must not import this
// file statically (a missing sibling skips only the report check there). The copies are byte-for-byte the same patterns; tests/owner-divider.test.mjs
// runs both on a corpus and fails if they ever disagree. ----
// A rule-8 label opens a (possibly bulleted or numbered) line, and may follow a **NEW** / **open since <time>** tag span (rule 8 tags every ask).
// The two labels of v2.49.0 and the older ones. Fenced lines never count (a quoted `**ACTION NEEDED:**` in a code block is an example, not an ask).
const LABEL_LINE = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\*\*(?:NEW|open since[^*\n]*)\*\*[ \t]*)?\*\*[ \t]*(?:\d+[.)]?[ \t]*)?(?:AUTHORIZATION NEEDED|DECISION NEEDED|KIT GAP-ACTION NEEDED|ACTION NEEDED|QUESTION)\b/;
// GUARD ONLY (no copy in the sensor): the two CURRENT labels, which is all the no-divider ask test uses, so a waiting stop whose prose mentions
// `**QUESTION** of scope settled` is not forced into a report. Trigger (b) in Codex keeps the wide list through `hasLabel`.
const CURRENT_LABEL_LINE = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\*\*(?:NEW|open since[^*\n]*)\*\*[ \t]*)?\*\*[ \t]*(?:\d+[.)]?[ \t]*)?(?:AUTHORIZATION NEEDED|ACTION NEEDED)\b/;
const FENCE = /^(?:`{3,}|~{3,})/;
function labelIn(text, re) {
  if (typeof text !== "string") return false;
  let inFence = false;
  for (const raw of text.split("\n")) {
    if (FENCE.test(raw.trim())) { inFence = !inFence; continue; }
    if (!inFence && re.test(raw)) return true;
  }
  return false;
}
export const hasLabel = (text) => labelIn(text, LABEL_LINE);
const hasCurrentLabel = (text) => labelIn(text, CURRENT_LABEL_LINE);
// Does the text carry a `## Needs you` section with at least one ASK (a bold question, or an AUTHORIZATION NEEDED / ACTION NEEDED label)?
// Fenced code is ignored. The section runs from the LAST heading to the next `---` line, the next heading of any level, or the end. An ask is read
// over its PARAGRAPH (its line plus up to seven following lines, stopping at a blank line, a fence, a heading or `---`, the next list marker or the next
// line that opens with bold), so a bold question that wraps across source lines is one. A leading NEW / open since tag span is skipped. Linear: the
// paragraph is bounded and its lines are consumed.
const NEEDS_HEADING = /^##[ \t]+Needs[ \t]+you[ \t]*$/i;
const SECTION_END = /^(?:-{3,}|#{1,6}[ \t].*)$/;
const ASK_OPEN = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?\*\*[ \t]*[^*\s]/;
const ASK_TAG = /^(?:NEW|open since\b[^*]*)$/i;
const ASK_LABEL = /^(?:\d+[.)]?[ \t]*)?(?:AUTHORIZATION NEEDED|ACTION NEEDED)\b/;
const LIST_MARKER = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/;
export function hasNeedsYouAsk(text) {
  if (typeof text !== "string") return false;
  const lines = text.split(/\r?\n/);
  let inFence = false, inSection = false, found = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], t = raw.trim();
    if (FENCE.test(t)) { inFence = !inFence; continue; }
    if (inFence) continue;
    if (NEEDS_HEADING.test(t)) { inSection = true; found = false; continue; }
    if (!inSection) continue;
    if (SECTION_END.test(t)) { inSection = false; continue; }
    if (found || !ASK_OPEN.test(raw)) continue;
    let para = raw;
    for (let n = 1; n < 8 && i + 1 < lines.length; n++) {
      const next = lines[i + 1], nt = next.trim();
      if (!nt || FENCE.test(nt) || SECTION_END.test(nt) || LIST_MARKER.test(next) || ASK_OPEN.test(next)) break;
      para += " " + nt; i++;
    }
    let from = 0;
    for (let k = 0; k < 2 && !found; k++) {
      const open = para.indexOf("**", from) + 2, close = open >= 2 ? para.indexOf("**", open) : -1;
      if (open < 2 || close <= open) break;
      const span = para.slice(open, close).trim();
      from = close + 2;
      if (ASK_TAG.test(span)) continue;
      if (span.includes("?") || ASK_LABEL.test(span)) found = true;
      break;
    }
  }
  return found;
}

// ---- rule 10 (v2.50.0): the report nudge. EXPORTED, side-effect free: sensor-stop-notice.mjs loads `stopNudge` in the Codex lane. ----
// The `Update <n> · <time> · …` line: the word Update (any case), a number, one separator (· • | – — -), then text. One line, presence only. Linear:
// every whitespace run is tied to a required token.
const UPDATE_LINE = /^[ \t]*Update[ \t]+\d+[ \t]*[·•|–—-][ \t]*\S/i;
// What both nudges teach. Plain text with no layout rule of its own: it points at rule 10, it does not replace it.
function reportShape(who) {
  return "The report (rule 10) opens with the divider *******INFORMATION FOR " + who.toUpperCase() + "******** (7 asterisks, the name in capitals, 8 asterisks) " +
    "and the line `Update <n> · <time> · everything since your message at <time>.` (n counts the reports 1, 2, 3 in the thread; times come from the clock). " +
    "Then a recap in a layman's words: at most seven bullets, the point of each in bold, in three parts (What we're working on and why; What's done; Where we are). " +
    "Then a --- line and ## Needs you: every open ask once, NEW first, each tagged NEW or open since <time>, numbered 1, 2, 3 and starting again at 1 in every report, " +
    "each a bold plain question with the exact reply to type and one line of why with your recommendation, options lettered a), b), c), a command in its own code block; " +
    "with no asks write **Nothing needed from you.** Only an AUTHORIZATION NEEDED ask carries three one-sentence compliance lines under it (Rule #1, KISS / Root cause, Zoom Out); " +
    "the report has no other compliance section. Where a push tool exists (Claude: PushNotification), send one notification of under 200 characters with the report.";
}
const WAITING = "A stop that only waits on your own work (a builder, a review, a test run, another thread) needs none of this: keep the thread's checklist current " +
  "(Claude: the task list; Codex: the plan tool) and write nothing, or the one word Working.";
const CANNOT_RETRACT = "A Stop hook cannot retract the message already shown, so send ONE follow-up that stands on its own";
export function askWithoutReportReason(ownerName) {
  const who = String(ownerName);
  return `ASK WITHOUT A REPORT (core/OWNER_COMMS.md rules 8 and 10). Your final message asks ${who} for something, but it is not a report: ${who} reads only the newest report, and an ask belongs inside one. ` +
    `${CANNOT_RETRACT} and is that report. ${reportShape(who)} ${WAITING} This fires once per turn.`;
}
export function incompleteReportReason(ownerName, lacks) {
  const who = String(ownerName);
  return `REPORT INCOMPLETE (core/OWNER_COMMS.md rule 10). Your final message has the divider but lacks ${lacks.join(" and ")}. ` +
    `${CANNOT_RETRACT} and is the whole report. ${reportShape(who)} ${WAITING} This fires once per turn.`;
}
// null (pass) or the reason text. Never throws; a non-string text or an empty name passes (fail open).
//   no divider, no ask            -> null (a waiting stop: an empty message, "Working.", any prose)
//   no divider, an ask            -> ask without a report
//   divider, Update line + Needs  -> null
//   divider, either one missing   -> ONE combined reason
// The report's boundary is the LAST divider line that is not inside a fenced block (a report that quotes its own opener in a paste block still has
// the real one above); if every divider is fenced, the last one overall, so a wholly fenced report still passes. Below an UNFENCED boundary only
// unfenced lines count, so a quoted `Update 1 · …` cannot stand in for the real one; below a fenced fallback every line counts.
function fencedLines(lines) {
  const out = new Array(lines.length);
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (FENCE.test(lines[i].trim())) { inFence = !inFence; out[i] = true; continue; }
    out[i] = inFence;
  }
  return out;
}
export function stopNudge(text, ownerName) {
  if (typeof text !== "string" || typeof ownerName !== "string" || !ownerName.trim()) return null;
  const lines = text.split(/\r?\n/), fenced = fencedLines(lines);
  let at = lastDividerIndex(lines.map((l, i) => (fenced[i] ? "" : l)).join("\n"), ownerName), onlyUnfenced = true;
  if (at < 0) { at = lastDividerIndex(text, ownerName); onlyUnfenced = false; }
  if (at < 0) return hasCurrentLabel(text) || hasNeedsYouAsk(text) ? askWithoutReportReason(ownerName) : null;
  const below = lines.filter((_, i) => i > at && !(onlyUnfenced && fenced[i]));
  const lacks = [];
  if (!below.some((l) => UPDATE_LINE.test(l))) lacks.push("its `Update <n> · <time> · everything since your message at <time>.` line");
  if (!below.some((l) => NEEDS_HEADING.test(l.trim()))) lacks.push("its `## Needs you` section after a --- line");
  return lacks.length ? incompleteReportReason(ownerName, lacks) : null;
}


function main(raw) {
  if (process.env.WORKFLOW_KIT_COMMS_GUARD === "false") return ALLOW();
  let input;
  try { input = JSON.parse(raw); } catch { return ALLOW(); }
  if (input === null || typeof input !== "object") return ALLOW();
  if (input.stop_hook_active) return ALLOW();                // already continuing from a block — never loop

  const projectRoot = path.resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const contract = ownerContract(projectRoot);
  if (!contract) return ALLOW();                             // dormant: no completed Owner contract
  // A coverage warning, not a decision: the sensor still runs and still fails open. A sensor that
  // cannot say "I am blind here" reads as clean when a whole check is off — the exact false
  // statement about a control's state this kit exists to prevent.
  if (contract.shorthandUnharvested) {
    // Best-effort by construction: a closed or broken stderr must never turn a WARNING into a crash
    // (observed: Node exits 0 here with stderr closed; the guard pins that posture against the
    // async-pipe-error case too).
    try {
      process.stderr.on("error", () => {});
      process.stderr.write(
        "guard-owner-comms WARN: core/OWNER_COMMS.md carries `TOKEN` = gloss rows, but NONE parsed outside " +
        "the fenced format examples — the Owner's question-shorthand coverage is OFF. Write real rows " +
        "outside the fence (`TOKEN` = gloss, with \"?\" in the gloss marking a question), or delete the " +
        "shorthand section if this Owner has none. Non-blocking: every other check still runs.\n");
    } catch { /* fail open */ }
  }

  // Rule 10 (v2.50.0) FIRST, from the payload alone: ask-without-report or an incomplete report, never a missing divider on a waiting stop. It does not
  // depend on the transcript, so an unreadable transcript, or one holding only tool rows, cannot hide an ask. Only a real MAIN-session Stop payload
  // qualifies (see the header).
  const mainStop = process.env.WORKFLOW_KIT_OWNER_DIVIDER !== "false" &&
    input.hook_event_name === "Stop" && !("agent_id" in input) && input.stop_hook_active === false &&
    typeof input.last_assistant_message === "string";
  const nudge = mainStop ? stopNudge(input.last_assistant_message, contract.ownerName) : null;
  const blockWith = (reason) => { process.stdout.write(JSON.stringify({ decision: "block", reason })); process.exit(0); };

  const file = input.transcript_path;
  let entries = null;
  if (typeof file === "string" && file) {
    try { entries = readTail(file).split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { entries = null; }
  }
  if (!entries) return nudge ? blockWith(nudge) : ALLOW();   // no readable transcript: the rule-1 checks cannot run; the nudge still can

  // The FINAL message is the payload's `last_assistant_message` when the payload carries a string (a real Stop payload; empty means an empty final, so
  // no narration or size check), else the last assistant text in the transcript (a transcript-only payload).
  let finalAnswer = typeof input.last_assistant_message === "string" ? input.last_assistant_message.trim() : null, lastUser = null;
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    // Subagent turns land in the SAME transcript with isSidechain:true, and a subagent's PROMPT is a
    // user-role entry. Without this, any turn that spawned an agent (cold panels, gate ladders — this
    // method's normal workflow) picks up that long prompt as `lastUser`, the short-question test goes
    // false, and the size check silently disappears on exactly the turns most at risk of an inventory.
    if (e?.isSidechain) continue;
    const role = e?.message?.role ?? e?.type;
    const text = textOf(e).trim();
    if (!text) continue;
    if (finalAnswer === null && role === "assistant") { finalAnswer = text; continue; }
    if (finalAnswer !== null && role === "user") { lastUser = text; break; }
  }
  if (!finalAnswer) return ALLOW();                          // an empty final (or no assistant prose in a transcript-only payload): nothing to check; the nudge was null for it
  // Keep only what the Owner actually typed (harness-injected blocks removed, never the whole turn).
  lastUser = lastUser ? ownerTypedText(lastUser) : "";

  const reasons = [];
  const narration = detectNarration(finalAnswer);
  if (narration) {
    reasons.push(
      `Your FINAL message narrates the work instead of reporting it — "${narration.slice(0, 60)}". ` +
      `Mid-turn preambles before a tool call are fine; the closing answer must state the RESULT.`);
  }

  if (lastUser) {
    const qWords = proseWordCount(lastUser);
    // A "?" is REQUIRED on the opener branch. Without it the opener list (do/can/should/ok/will…) also
    // matches imperatives — "ok do it", "can you push it", "should be fine, proceed" — which are
    // INSTRUCTIONS. The natural reply to an instruction is a work report that can fairly exceed the
    // ceiling, and the block text would then claim a yes/no question that was never asked.
    const isOwnerQuestionToken = contract.questionTokens.length > 0 &&
      new RegExp(String.raw`^\s*(?:${contract.questionTokens.join("|")})\b[\s?.!]*$`).test(lastUser);
    const isShortQuestion = isOwnerQuestionToken
      || (qWords <= SHORT_Q_WORDS && lastUser.includes("?") && YES_NO_OPENER_RE.test(lastUser))
      || (qWords <= SHORT_Q_WORDS && lastUser.trim().endsWith("?"));
    // …but a short question that ASKS FOR the detail is not over-answered by giving it. Suppressing
    // here (rather than tightening isShortQuestion) keeps the Owner's own shorthand tokens working:
    // "AR" stays a short question, while "can you give me the full inventory?" is left alone.
    const wantsDetail = DETAIL_REQUEST_RE.test(lastUser);
    const aWords = proseWordCount(finalAnswer);
    if (isShortQuestion && !wantsDetail && aWords > OVER_ANSWER_WORDS) {
      reasons.push(
        `SIZE MISMATCH: ${contract.ownerName} asked ${qWords} words ("${lastUser.replace(/\s+/g, " ").slice(0, 70)}") and you answered with ~${aWords} words of prose. ` +
        `Rule 1: a yes/no question gets a line or two as its answer in the report's first bullet (rule 10), never an inventory. OFFER the detail, do not deliver it unasked.`);
    }
  }

  if (!reasons.length && nudge) {
    process.stdout.write(JSON.stringify({ decision: "block", reason: nudge }));
    process.exit(0);
  }
  if (!reasons.length) return ALLOW();
  process.stdout.write(JSON.stringify({
    decision: "block",
    reason:
      `guard-owner-comms (core/OWNER_COMMS.md § How to talk to ${contract.ownerName}, rule 1). ` +
      `${contract.ownerName} has ALREADY SEEN the message above — a Stop hook cannot retract it. ` +
      "Send a corrected FOLLOW-UP that stands on its own:\n" +
      reasons.map((r) => `  • ${r}`).join("\n") +
      "\nKeep every fact, caveat, risk and ask — a blocker is never 'detail'. Cut the narration and the " +
      "unrequested inventory; offer it in one clause. Do not apologise or explain the correction; just send the better answer." +
      (nudge ? `\n${nudge} Make it ONE follow-up that fixes both.`
        : `\nYour follow-up becomes the last message and is not re-checked, so it must follow rule 10: if this turn stops for ${contract.ownerName}, it is the report, opening with *******INFORMATION FOR ${contract.ownerName.toUpperCase()}******** and the Update line, then the recap and ## Needs you; if it only waits on your own work, update the checklist and write nothing, or the one word Working.`),
  }));
  process.exit(0);
}

// Run ONLY as a script. `bin/init.mjs` imports `ownerContract` from this file so init's report of the
// sensor's state and the sensor's own decision can never be two drifting copies of one predicate;
// without this guard that import would also attach stdin listeners and hang the installer.
//
// Compare REALPATHS. A naive `import.meta.url === pathToFileURL(argv[1]).href` is false whenever the
// invoked path differs from the resolved one by a symlink — on macOS `/tmp` and `/var` are symlinks
// to `/private/...`, which is where this method's own worktrees live. The mismatch would make the
// hook silently do nothing at all: a Stop hook that exits 0 having read no input is indistinguishable
// from one that deliberately allowed, so the sensor would be dead and every run would look clean.
// (`init.mjs` carries `realpathOrSelf` for exactly this macOS reason.)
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
