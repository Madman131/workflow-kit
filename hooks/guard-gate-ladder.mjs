#!/usr/bin/env node
// .claude/hooks/guard-gate-ladder.mjs — PreToolUse(Bash). Tests: tests/gate-ladder-hook.test.mjs
// Design contract + gate record: docs/journal/workflow_v2_phase3_design.md
//
// WHY THIS EXISTS: the PM-disposition rule and the 3-round checkpoint were already in the framework
// on 2026-07-15, and a 20-round ladder blew through both — not from disagreement, but because the
// rule was read once at the start and never re-encountered at the moment of the decision. Prose that
// is not in front of you when you decide is not a control.
//
// WHAT IT DOES: on a gate-runner invocation it resolves the DECLARED tier from .claude/task-lane.json
// (FAIL-CLOSED to T3) and surfaces the ladder that tier owes plus the PM disposition contract.
// The declaration is that of the worktree of this repository holding the command's cwd (v2.48.0),
// else the project dir's: a session in the canonical clone that gates from a worktree used to be told
// "undeclared" about a declared lane.
//
// WHAT IT DELIBERATELY DOES NOT DO — it is a SENSOR, NOT AN ACTUATOR (core/OPERATE.md Garden §2:
// "a check reports / surfaces the cure, never enacts"). It NEVER denies, and it keeps NO durable
// state. Two things were built here and removed after review; both removals are load-bearing, so
// do not reintroduce either without re-reading the gate record:
//
//   1. A ROUND COUNTER (retired 2026-07-18, Owner ruling). It counted gate-runner invocations and
//      reported them as `GATE ROUND n/3`. Those are different quantities: an invocation is a TREE
//      fact, including --dry-run probes and reviewer subagents' probes. It read "ROUND 11/3"
//      against a real ladder of two. A hook must not assert a number it cannot observe. The
//      required emission FORMAT is still surfaced below — including the `GATE ROUND <n>` header,
//      because that line is the contract — but <n> is the aggregate ROUND (one frozen candidate +
//      one complete panel + one PM disposition), supplied by the PM here and walled by the ledger
//      for a RECORDED program; this hook still does not observe it. (The sentence above keeps the
//      old spelling deliberately — it is describing the retired counter, and history does not go
//      stale. What must track the doc is the CONTRACT string, and a test now pins that it does.)
//
//   2. A TIER PIN that denied a mid-task tier downgrade (built and removed in the same changeset,
//      2026-07-19, on a 4-seat NO-GO). It kept $HOME-global state keyed by taskId. Measured
//      failures: concurrent gate runs — which core/GATES.md and CLAUDE.md rule 6 explicitly allow —
//      lost the pin in 21/25 and 15/40 trials, silently permitting the exact downgrade it existed to
//      refuse; a pin-write failure failed OPEN with no warning; one corrupt read destroyed every
//      sibling task's pin and then self-healed, so the next downgrade passed unremarked; a bare
//      taskId key collided across repos and worktrees sharing one $HOME. Decisively, it also DENIED
//      a downgrade that core/WORKFLOW.md § Steer explicitly authorises ("Builder proposes T3 until
//      the Owner confirms a handle to downgrade") — a lower layer overriding the Owner, which is the
//      IO line. And it was bypassable in one step by a cooperative agent following its own deny
//      message. The rule it tried to enforce lives in core/WORKFLOW.md § Steer, where the PM and
//      Owner apply it — the same status it has in the Codex lane, which no hook binds at all.
//
// THE REVIEWER-INJECTION FIX (do not regress). This hook used to inject "YOU ARE THE PM. The
// reviewer advises; you decide" into additionalContext on EVERY matched Bash call, including calls
// made by reviewer seats. That is prompt injection: a reviewer that silently switches into PM mode
// stops being an independent seat (core/REVIEW.md § Decorrelation). Three independent guards now,
// because a reviewer seat is
// not one shape:
//   a. MEASURED, not assumed — a probe on 2026-07-19 dumped raw PreToolUse input from the main
//      thread and from a subagent: the subagent row carries `agent_id`/`agent_type`, the main-thread
//      row carries neither. Presence of `agent_id` suppresses the emission entirely.
//   b. A cold reviewer is often a fresh MAIN-THREAD session (core/BINDINGS.md), which carries no
//      `agent_id`. So the PM contract and the remediation are emitted ONLY to a seat holding a
//      valid, current, THIS-session declaration — the only seat we can positively identify. Every
//      other state is treated as possibly-a-reviewer. (A first version tested for `session-mismatch`
//      alone; the cross-family gate found that a reviewer where the file is merely ABSENT — the
//      common case — still got the PM contract plus an instruction to write the declaration with its
//      own session id. A reviewer that complied would have acted as PM and broken the real PM's
//      next gate.)
//   c. TEXTUAL — the emission assigns no role at all, so no combination of the above can deliver one.
// Guard (a) is a harness field and could change; (c) does not depend on any field. Do not describe
// (a) as fail-safe on its own — if `agent_id` ever stops being set, (a) fails toward EMITTING, and
// (b)+(c) are what hold.
//
// HONEST LIMITS (tripwire, not fortress):
//  - It binds gate commands run through Claude's Bash tool. A bare `codex exec` typed elsewhere, a
//    gate routed through a skill or MCP runtime, or a shell form the matcher does not recognise
//    (`timeout …`, `env …`, a loop or `if` body, command substitution) is simply not surfaced. That
//    costs ONE reminder — nothing is enforced here, so a miss disables nothing. Telling those forms
//    apart needs real shell parsing, an unbounded chase deliberately refused.
//  - It CANNOT verify a cold panel ran, that a verdict was returned, or that the declared tier is
//    the RIGHT tier. The tier is the PM's self-report; the emission says so rather than laundering
//    it into a resolved fact. Owner ratification (core/WORKFLOW.md § Steer) is what makes a T2/T3
//    tier trustworthy — not this hook.
//  - The declaration parse is intentionally duplicated from guard-lane-authoring.mjs rather than
//    shared: that hook guards every code write, and refactoring it would widen this changeset's
//    blast radius into a live control. Drift toward stricter only over-gates. Two shared quirks are
//    known and deferred to a joint changeset: a future mtime never goes stale, and a symlinked
//    declaration is honoured.

import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
// ONE answer to "which tree am I looking at", shared with the two write guards rather than a third
// hand-kept copy. This sensor registers in BOTH lanes (Codex normalizes its shell tool to the name
// `Bash` and passes `tool_input.command`, so its matcher and its command read work unchanged), and
// the Codex lane sets no CLAUDE_PROJECT_DIR.
import { declarationRootFor, resolveProjectRoot } from "./payload-targets.mjs";

const DECLARATION = join(".claude", "task-lane.json");
const TASK_ID_RE = /^[a-z0-9][a-z0-9-]{2,79}$/;
const TIERS = ["T0", "T1", "T2", "T3"];
// Mirrors the enum both ENFORCEMENT controls validate. This sensor still enforces nothing — it needs
// the set only so it does not call a declaration an exemption on a REASON the two controls that
// actually block would reject as malformed. Reporting a false cause is the defect corrected below;
// claiming `exempt` on an unsanctioned reason would reintroduce it one branch over.
// THE ALIGNMENT IS PER-FIELD, NOT TOTAL, and must not be read as more: this sensor still HONOURS a
// SYMLINKED declaration that both enforcement controls reject as malformed (see the header's list of
// known shared quirks, deferred to a joint changeset), so on that one input it will still describe a
// declaration the controls refuse. Narrowed rather than fixed here: making the sensor reject symlinks
// is a behaviour change to a live control, outside this changeset, and it is pinned by a
// characterization test so the divergence is visible rather than implied-absent.
const EXEMPT_REASONS = ["codex-down", "codex-quota", "trivial-edit"];
const STRICTEST = "T3";

// A gate INVOCATION — never a mere mention. `git diff -- scripts/codex-gate.sh`, `grep`, `cat`, `rg`
// talk ABOUT the runners constantly; firing on those would surface noise on ordinary work, which
// trains the reader to disable the hook — how controls actually die. So the runner must sit in
// COMMAND POSITION: at the start, or right after a separator (; && || | & newline) or an
// env-assignment / `bash` / `sh` / `exec` / `time` / `nohup` prefix.
// UNCHANGED as of 2026-07-19 and verified byte-identical — the Phase-1 claim that it "counts Bash
// invocations" was wrong; it already excludes mentions.
const CMD_START = String.raw`(?:^|[;&|\n]|\|\||&&)\s*`;
// Interpreter flags deliberately exclude anything containing `n`: `bash -n script` is a SYNTAX
// CHECK, not a run, and it is one of the most common things typed while editing these very files.
const PREFIX = String.raw`(?:(?:[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)\s+)*(?:(?:command|exec|time|nohup)\s+)?(?:(?:bash|sh|zsh)\s+(?:-[^n\s]+\s+)*)?)`;
const RUNNERS = String.raw`(?:codex\s+exec\b|\S*codex-gate\.sh\b|\S*cold-review-gemini\.sh\b)`;
const GATE_RE = new RegExp(CMD_START + PREFIX + RUNNERS);

// The ladder each tier owes — a transcription of core/WORKFLOW.md § Steer's tier table, not an
// inference. Concrete model families are a per-repo binding (core/BINDINGS.md § Roles → exact models), so
// this text stays family-neutral and points there.
const LADDER = {
  T0: "self-check → proceed",
  T1: "one blind cold reviewer → proceed",
  T2: "2 cold seats, different families, one the free adversary → fresh Owner remote GO (exact head + target); an action flag or declared stakes ADD ≥2 angles + free, a REQUIRED cross-family lens, the external gate and frontier · xhigh",
  T3: "HISTORICAL T3 only: cold panel (≥3 angle seats + 1 free adversary) → BOTH cross-family families (lens + external, lens REQUIRED) → fresh Owner remote GO (exact head + target)",
};

function isPlainObject(v) {
  return v !== null && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
}

// Resolve the DECLARED tier. Every failure path returns T3 — there is deliberately NO path that
// resolves to T0 by default. An over-eager default to T0 fails OPEN, the dangerous direction.
function resolveTier(projectRoot, sessionId) {
  const file = join(projectRoot, DECLARATION);
  if (!existsSync(file)) return { tier: STRICTEST, failClosed: "undeclared" };

  let raw;
  try { raw = readFileSync(file, "utf8"); } catch { return { tier: STRICTEST, failClosed: "unreadable" }; }

  let decl;
  try { decl = JSON.parse(raw); } catch { return { tier: STRICTEST, failClosed: "malformed" }; }
  if (!isPlainObject(decl)) return { tier: STRICTEST, failClosed: "malformed" };

  const maxAgeHours = decl.maxAgeHours === undefined ? 24 : decl.maxAgeHours;
  if (typeof maxAgeHours !== "number" || !Number.isFinite(maxAgeHours) || maxAgeHours <= 0 || maxAgeHours > 168) {
    return { tier: STRICTEST, failClosed: "malformed" };
  }
  try {
    const age = Date.now() - statSync(file).mtimeMs;
    // Checked in BOTH directions. A FUTURE mtime is not "fresh" — it is a broken clock or a touched
    // file — and honouring it is a route to a LOWER tier, i.e. fail-OPEN, which would falsify this
    // hook's headline claim that no input resolves below T3 by default. A small negative tolerance
    // absorbs filesystem/NTP jitter. (guard-lane-authoring.mjs still has the one-sided form; that
    // divergence is deliberate and toward STRICTER here — its joint fix is a separate changeset.)
    if (age > maxAgeHours * 3600_000 || age < -300_000) return { tier: STRICTEST, failClosed: "stale" };
  } catch {
    return { tier: STRICTEST, failClosed: "unreadable" };
  }

  if (typeof sessionId !== "string" || !sessionId) return { tier: STRICTEST, failClosed: "missing-session" };
  // session-mismatch is special: the declaration belongs to ANOTHER session, so the reader is very
  // likely a fresh reviewer seat rather than the declaring PM. See guard (b) in the header.
  if (decl.sessionId !== sessionId) return { tier: STRICTEST, failClosed: "session-mismatch" };
  if (typeof decl.taskId !== "string" || !TASK_ID_RE.test(decl.taskId)) return { tier: STRICTEST, failClosed: "bad-task-id" };

  // Every mode other than `in-thread` resolves to T3 here: OVER-gating rather than under-gating is
  // the correct direction to be wrong in. That includes the retired `lane` route (which the two
  // enforcement CONTROLS now refuse outright) and `exempt` — which since v1.5.0 does carry a tier,
  // deliberately NOT honoured here. Reading it would route to a LOWER tier, i.e. fail-OPEN, in a
  // SENSOR whose whole value is that it cannot under-gate; the cost is a noisier ladder on an
  // exemption, which is the safe direction. Because nothing is persisted, this stays corrigible:
  // declaring a real tier next call simply supersedes it.
  //
  // A well-formed TIERED exemption gets its OWN cause code. The resolution is unchanged — still T3,
  // still fail-closed — but the generic cause asserts "no valid tier declaration", which is FALSE of
  // a file visibly carrying one, and a sensor that misdescribes the input it just read teaches its
  // reader to discount it. The REASON is checked too, or this branch would describe a declaration as
  // a valid exemption while both enforcement controls reject it as malformed — the same false-cause
  // defect, one branch over. An unsanctioned reason falls through to the generic `no-tier`, which is
  // the honest answer there: this is not a usable declaration, whatever its tier says. (The reason
  // and tier are what this branch checks; a symlinked declaration is a known un-checked divergence —
  // see the EXEMPT_REASONS note above.)
  if (decl.mode === "exempt" && TIERS.includes(decl.tier) && EXEMPT_REASONS.includes(decl.reason)) {
    return { tier: STRICTEST, failClosed: "exempt-tier-not-honoured", taskId: decl.taskId };
  }
  if (decl.mode !== "in-thread") return { tier: STRICTEST, failClosed: "no-tier", taskId: decl.taskId };
  if (!TIERS.includes(decl.tier)) return { tier: STRICTEST, failClosed: "no-tier", taskId: decl.taskId };

  return { tier: decl.tier, taskId: decl.taskId, historicalUnproven: decl.tier === "T3" };
}

// EXPORTED (KO15 repair): a source-text regex over this declaration was the mechanism tests used to
// pin "what the hook prints", and it broke four independent ways — it never looked past this
// constant at all (SELF_REPORT's printed text sat outside every assertion), it truncated at the
// first `;` ending a line (a `;`-terminated comment inside the declaration cut the extraction
// short), a backtick INSIDE a JS comment read as live printed text, and `${}` interpolation
// extracted the source token rather than its resolved value. Exporting the real values and a real
// assembly function (`buildAdditionalContext` below) retires the regex entirely: a test now asserts
// on the actual string the hook emits, not a source-text approximation of it.
export const CONTRACT =
  `PM DISPOSITION CONTRACT (core/WORKFLOW.md § Gate) — after EVERY verdict and BEFORE any edit,\n` +
  `the changeset's PM record must carry this complete block:\n\n` +
  `GATE ROUND <n> · changeset <name> · verdict <GO|NO-GO> · HARM-PASSING <h> · NOTES <k> · ACTION-SCREEN <—|named per RULE #1>\n` +
  `  <finding> — <severity>\n` +
  `    HARM?     can you name the moment in an ordinary month of the Owner's use when this\n` +
  `              hurts (1) the Owner/user, (2) the usability of the product, or (3) the\n` +
  `              FUNCTIONALITY of the code — and by what mechanism?\n` +
  `              Blank => NOTE — but the strict list (money, someone else getting in,\n` +
  `              irreversible or an agent's prod write, unless the stakes line says that\n` +
  `              loss is fine) AND gate-ran-lighter-than-mandate screen FIRST;\n` +
  `              none of those exit here.\n` +
  `              A NOTE is RECORDED here and ships with the change. Dropping is not noting.\n` +
  `    REAL?     does it happen in that ordinary use, on the candidate as shipped?\n` +
  `              No => DEFER + the failed trigger. A strict-list failure skips this:\n` +
  `              REMEDIATE, or HOLD and escalate.\n` +
  `    SCOPE?    the FEATURE asked for, or machinery you wrote about yourself? A self-authored\n` +
  `              invariant whose keeping is the trouble => fix the SENTENCE, never the code.\n` +
  `    WORTH IT? does the harm named above outweigh the total spent so far plus this fix?\n` +
  `    → REMEDIATE | DEFER | DECLINE | ESCALATE (+ reason)\n` +
  `  LADDER: continue | STOP-AND-ESCALATE\n\n` +
  `Questions run IN ORDER, first exit wins. RULE #1: a finding BLOCKS only if you can name the\n` +
  `ordinary-month moment it hurts one of those three targets, and how.\n` +
  `Everything NOT screened out above is a\n` +
  `NOTE — recorded, shipped, never chased. Dropping a harmless finding is FREE; chasing one owes the\n` +
  `work. A NOTE on a reviewer-rated BLOCKER/HIGH owes the FAILED HARM: which targets you tested and\n` +
  `why each does not reach. Every\n` +
  `REMEDIATE — CODE, PROSE, DOCTRINE, EVERY class — carries HARM: and TRIGGER:.\n\n` +
  `No emission ⇒ no fix; an undispositioned fix is out-of-process. DECLINE and DEFER are first-class:\n` +
  `a ladder where everything was REMEDIATE means the PM never engaged. A ladder ends on a JUDGMENT,\n` +
  `never on reviewer silence — an adversarial reviewer never runs out of findings, so "no findings\n` +
  `left" is not reachable. Rounds continue only while each new one is warranted by NEW harm-passing\n` +
  `findings. A second failed review of the same thing stops the work before R3: ask the Owner first\n` +
  `whether to live with it. R4 ALWAYS runs once the work may continue; there each accepted blocker is\n` +
  `re-screened by RULE #1 (one that fails it now, or whose trigger no longer fires, is a named residual).\n` +
  `A NO-GO or successor names its ACTION-SCREEN, and its first option is always "leave it". One frozen candidate plus its precommitted\n` +
  `complete panel is one round. R1 may dispatch one bounded batch unless its mechanism repeated.\n` +
  `Harm-bearing R2 and repeated R1 require root replacement, simplification, or split plus a\n` +
  `root-exit with closure evidence. Consult the frontier at R2 for design/product tradeoffs or more\n` +
  `than one additional repair round; R3 tests the consolidated correction. A clean panel — zero accepted blockers — closes GO at ANY round,\n` +
  `and an accepted Critical/fail-open harm STOPS at any round: declared, never inferred.\n` +
  `Dispatch into R4 requires a fresh frontier process review bound to the latest frozen panel; only\n` +
  `finish_bounded_root permits the bounded finish. R4 is the final aggregate bookend: zero accepted blockers is GO;\n` +
  `any accepted blocker is STOP. ⚠ A STOP — and an Owner close after a collected panel — RESERVES\n` +
  `every path the changeset reviewed, permanently and repo-wide, in the shared ledger: no unrelated\n` +
  `program may open those paths again. The ONLY way to rework a reserved surface is a typed Owner\n` +
  `continuation (a parent-linked child changeset) whose own GO child repairs it. Declaring STOP is\n` +
  `not free — weigh that a Critical you STOP on locks its surface until a successor earns it back.\n` +
  `R4 has no outgoing dispatch; no R5, cycle, scope reset, or process-\n` +
  `audit window exists. A contaminated unclosed panel may be refrozen ONCE per round (never the\n` +
  `bookend, roster and scope pinned); refreezing grants nothing and resets nothing. "accepted" means\n` +
  `BLOCKING-accepted (changed-feature or contract-invariant harm); a real, non-blocking, separable\n` +
  `finding routes as a FOLLOWUP inside the disposition, each entry carrying its route (successor\n` +
  `changeset or named backlog). A REMEDIATE discharges only when the finding's\n` +
  `OWN trigger is re-run and no longer fires —\n` +
  `a new test passing is not discharge; the ORIGINAL reproduction, dead, is.\n\n` +
  `<n> is the aggregate ROUND — one frozen candidate plus its complete collected panel plus one\n` +
  `PM disposition is one round; seat verdicts are inputs to a round, never rounds. This hook does\n` +
  `not observe <n> and deliberately does not supply it; for a RECORDED program the ledger walls it.\n`;

// The self-report caveat. The hook's only input for "is this the right tier?" is the answer to that
// very question, so it must surface the question rather than answer it (IO). Without this line the
// emission reads as corroboration of a classification nothing checked.
export const SELF_REPORT =
  `This tier is the declaration's SELF-REPORT, not a verified fact — this hook cannot tell a\n` +
  `correctly-tiered changeset from a mis-tiered one. Re-derive it against core/WORKFLOW.md § Steer\n` +
  `before relying on the row above: an ADMITTED change touching live-path, chain/stateful, schema,\n` +
  `or deploy code is at least T2 — admission itself is § Steer step 0's four doors. New work uses T0/T1/T2;\n` +
  `T3 requires independently proven accepted historical lineage. This declaration cannot prove it. A tier\n` +
  `tier is settled under core/WORKFLOW.md § Steer authority; recorded Principal delegation covers ordinary\n` +
  `in-scope tier/wording, while Owner retains its listed reserved decisions. The tier may be escalated mid-task at any\n` +
  `time; lowering one mid-task needs the Owner's confirmation (§ Steer's reversibility handle) and\n` +
  `belongs in the PM disposition record.\n`;

// The pure assembly step — what the hook actually WRITES to stdout, given the resolved state.
// Exported so a test can import and call it directly instead of regexing this file's source (see
// the export comment on CONTRACT above). Behaviourally identical to the inline ternary this
// replaces; the only change is that the string is now reachable without piping stdin.
export function buildAdditionalContext(isDeclaredPM, head, body) {
  return isDeclaredPM ? `${head}${body}\n${SELF_REPORT}\n${CONTRACT}` : `${head}${body}`;
}

function main() {
let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => {
  let ev;
  try { ev = JSON.parse(input); } catch { process.exit(0); }          // never break the tool on parse
  const cmd = ev?.tool_input?.command ?? "";
  if (!GATE_RE.test(cmd)) process.exit(0);

  // Guard (a): subagent invocations carry `agent_id` (and `agent_type`); main-thread invocations
  // carry neither. Tested for KEY PRESENCE — `in`, not a value comparison — because ANY value under
  // that key marks a subagent-shaped event, including `null`. An earlier version excluded `null`
  // explicitly while its own comment claimed "presence"; the cold gate then produced
  // `{"agent_id":null,"agent_type":"general-purpose",...}` and got the full PM contract. `agent_type`
  // is checked too, so either marker alone suppresses.
  if (ev !== null && typeof ev === "object" && ("agent_id" in ev || "agent_type" in ev)) process.exit(0);

  const projectRoot = resolveProjectRoot(ev);
  let declarationRoot = projectRoot;
  try { declarationRoot = declarationRootFor(projectRoot, ev?.cwd); } catch { /* a sensor never breaks the tool: the project dir's declaration, as before */ }
  const { tier, failClosed, taskId, historicalUnproven } = resolveTier(declarationRoot, ev?.session_id);

  // Guard (b): PM material goes ONLY to a confirmed PM — a declaration that is valid, current, and
  // bound to THIS session. Any other state (foreign session, undeclared, malformed, stale, missing
  // session id) may be a fresh reviewer seat, which is a MAIN THREAD and so carries no `agent_id`.
  // An earlier version suppressed only on `session-mismatch`; a reviewer working where the file is
  // simply absent — the common case — still received the PM contract AND an instruction to write the
  // declaration with its own session id. A reviewer that complied would have acted as PM and broken
  // the real PM's next gate. So the test is now "is this provably the PM?", not "is this provably a
  // reviewer?" — the PM is the only seat we can positively identify, so it is the only one served.
  const isDeclaredPM = !failClosed;

  // The fail-closed head must name the REAL cause. A tiered `exempt` declaration is valid, current
  // and session-bound — saying "no valid tier declaration" of it is simply false, and a sensor that
  // misdescribes the file it just read teaches its reader to discount it.
  const head = isDeclaredPM
    ? `GATE LADDER — declared tier ${tier} · task ${taskId}\n` +
      (historicalUnproven ? "T3 is a self-report only: prove accepted historical lineage independently; this declaration grants no new T3 classification.\n" : "")
    : failClosed === "exempt-tier-not-honoured"
      ? `GATE LADDER — FAIL-CLOSED to ${tier}: this task is declared \`exempt\`, whose tier is deliberately NOT honoured here (${failClosed}).\n` +
        `The exemption excuses a review seat; it does not lower the ladder.\n` +
        // NO "declare `in-thread` instead" HERE. An earlier draft closed this branch with exactly
        // that, one sentence after "it does not lower the ladder" — and it IS the lowering: one word
        // in the declaration takes the surfaced ladder from T3 to the exemption's own tier, with no
        // seat consulted, on the mode chosen when a review seat is already down. A sensor must not
        // print the bypass of the fail-closed it just applied. The reviewer-protective line below is
        // kept for the same reason it exists on the generic branch (header guard (b)).
        `If you are a reviewer seat, no action is required — do NOT write ${DECLARATION}.\n`
      // "no valid tier declaration" is FALSE of several causes that reach this branch — a retired
      // `lane` route or an unsanctioned reason can carry a perfectly valid `tier`, and `bad-task-id`
      // names its true cause in the parenthetical while the sentence contradicts it. "No tier this
      // sensor can use" is true of every one of them, and stops the generic branch asserting a
      // specific falsehood about a file it just read.
      : `GATE LADDER — FAIL-CLOSED to ${tier}: no tier this sensor can use for THIS session (${failClosed}).\n` +
        `If you are a reviewer seat, no action is required — do NOT write ${DECLARATION}.\n` +
        `The declaring PM re-declares per core/MULTI_AGENT.md § Task-lane declaration.\n`;

  const body = `REQUIRED LADDER for ${tier} (families bound in core/BINDINGS.md):\n` +
    `  ${LADDER[tier]}\n` +
    `Every remote push or publication requires a fresh Owner GO for the exact head and target, regardless of tier or file type.\n`;

  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      additionalContext: buildAdditionalContext(isDeclaredPM, head, body),
    },
  }));
  console.error(failClosed
    ? `GATE LADDER: ${failClosed === "exempt-tier-not-honoured" ? "exempt tier not honoured" : "no usable tier declaration"} (${failClosed}) — FAIL-CLOSED to ${tier}; required ladder surfaced.`
    : `GATE LADDER: declared tier ${tier} · task ${taskId} — required ladder surfaced.`);
  process.exit(0);                                                     // continue normal permission flow
});
}

// realpathSync, not a bare argv[1]/import.meta.url string compare: a symlinked invocation path
// (e.g. macOS /tmp -> /private/tmp) would otherwise make this hook silently never run when invoked
// through the symlink — the same trap scripts/check-doc-size.mjs documents on its own isMain(). Run
// ONLY as the hook script; importing this module (a test pulling in CONTRACT/SELF_REPORT/
// buildAdditionalContext) must never wire up stdin listeners — a closed/EOF'd stdin in that context
// would reach the `catch { process.exit(0); }` above and kill the whole importing process.
function isMain() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}
if (isMain()) main();
