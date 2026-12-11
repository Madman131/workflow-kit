// tests/gating-doctrine.test.mjs — the v2.2 settled-gating-doctrine port.
//
// ⚠ HOW THESE ASSERTIONS ARE BUILT, AND WHY IT MATTERS (lesson: a doc-pinning grep is DECORATIVE
// when its spelling occurs innocently elsewhere in scope). Every assertion below names a PHRASE
// long enough to be unique to the clause it pins, and each was proven by STRIKING THAT EXACT PHRASE
// from the document and watching this file go red. A pin on a single word — "frontier", "sweep",
// "cap" — would pass against a document that had lost the rule entirely, because those words occur
// innocently in a dozen other sentences. Pin the SENTENCE, never the word.
//
// What these DO and DO NOT prove: they prove a clause is PRESENT and reachable in the shipped text.
// They cannot prove it is followed — no test can, and `core/GATES.md` § Retired before shipping
// records the control that tried and was discarded.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, readFileSync, readdirSync, existsSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { governedFiles } from "../scripts/check-skill-budgets.mjs";
import { buildAdditionalContext } from "../hooks/guard-gate-ladder.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Whitespace-FLATTENED on purpose. A clause that wraps across a line still matches, so these pins
// survive a reflow — and a pin that broke on rewrapping would be pinning typography, not the rule.
// (This is a measured trap: a grep once returned zero on a correct document purely because the
// phrase had wrapped, which — believed — would have had an agent "fix" a file that was already right.)
const raw = (rel) => readFileSync(path.join(ROOT, rel), "utf8");
// Line-leading blockquote markers are stripped for the same reason: `> ` is how a callout is
// TYPED, not part of the rule, and a clause that wraps inside a blockquote would otherwise read as
// "Do > not read it…".
const read = (rel) => raw(rel).replace(/^\s*>\s?/gm, "").replace(/\s+/g, " ");

// What a `.mjs` decision-time surface PRINTS, as opposed to how it is TYPED.
//
// ⚠ KO15 REPAIR (H1-H4): this used to regex `raw(rel)` for a `const CONTRACT =…;\n` declaration and
// extract backtick segments — a SOURCE-TEXT approximation of what the hook prints, and it broke four
// independent ways:
//   H1 — it only ever looked inside the CONTRACT declaration. The hook also prints `SELF_REPORT`
//        (550 characters) ahead of it; that text sat outside every assertion built on this helper.
//   H2 — the declaration-end regex (`;\n`) stopped at the FIRST such pair anywhere in the slice,
//        including one inside a `//` comment — a `;`-terminated comment line truncated extraction.
//   H3 — backtick-delimited text inside a `/* … */` comment is not different, to a regex, from a
//        live template literal — a retired rule quoted in a comment satisfied every presence pin.
//   H4 — `${TOKEN}` interpolation extracted the literal source characters `${TOKEN}`, never the
//        runtime value substituted in.
// The honest fix per the repair brief: stop regexing source, and assert on the STRING THE HOOK
// ACTUALLY EMITS. `hooks/guard-gate-ladder.mjs` now exports `buildAdditionalContext(isDeclaredPM,
// head, body)` — the exact function the hook's own runtime path calls to build what it writes to
// stdout — and `printed()` CALLS it and reads its return value.
//
// ⚠ KO15 ROUND 3 (B1, custodian order): a first cut here imported `CONTRACT`/`SELF_REPORT` and
// RECONSTRUCTED `${SELF_REPORT}\n${CONTRACT}` by hand instead of calling the builder — a THIRD
// MIRROR of the emission, the exact defect class (a hand-kept copy of what a `.mjs` surface prints,
// free to drift from what it actually prints) this whole changeset exists to delete, reintroduced
// by the fix meant to cure it. Proven by mutation: a retired rule planted INSIDE
// `buildAdditionalContext`'s own body was invisible to the reconstruction, which only ever read the
// two constants and never the function — suite green, 35/35, while the builder's real output
// carried the retired text. Calling the builder directly closes that gap by construction: there is
// no second path left to drift from the first, because there is only one path.
//
// `head`/`body` are per-session tier/task announcements, not doctrine, so they carry nothing this
// file needs to pin — passed as empty strings, which is a legitimate call shape (the hook's own
// runtime path supplies real ones; this file cares about the DOCTRINE half only).
const printed = (rel) => {
  if (!rel.endsWith("guard-gate-ladder.mjs")) {
    throw new Error(`printed(${rel}): only the gate-ladder hook exports what it prints`);
  }
  return buildAdditionalContext(true, "", "").replace(/\\n/g, " ").replace(/\s+/g, " ").trim();
};

// Unlike the shared doctrine assembled by `printed()`, the tier-specific ladder body is constructed
// only after the hook has accepted a real gate invocation. Exercise that emitted decision
// path in an isolated declared-PM fixture rather than pinning a source-text approximation of it.
const emittedLadder = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "workflow-kit-publication-go-"));
  try {
    mkdirSync(path.join(dir, ".claude"), { recursive: true });
    writeFileSync(path.join(dir, ".claude", "task-lane.json"), JSON.stringify({
      mode: "in-thread", sessionId: "publication-go-test", taskId: "publication-go-test", tier: "T2",
    }) + "\n");
    const result = spawnSync(process.execPath, [path.join(ROOT, "hooks", "guard-gate-ladder.mjs")], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
      input: JSON.stringify({
        session_id: "publication-go-test",
        tool_input: { command: "bash scripts/codex-gate.sh --design" },
      }),
    });
    assert.equal(result.status, 0, `gate-ladder emitted hook exits 0: ${result.stderr}`);
    return JSON.parse(result.stdout).hookSpecificOutput.additionalContext.replace(/\s+/g, " ").trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

// ---------------------------------------------------------------- routing reversal

test("GATES routes Gemini to DESIGNS and states the coverage REDUCTION instead of glossing it", () => {
  const g = read("core/GATES.md");
  assert.match(g, /GEMINI REVIEWS DESIGNS, NOT DIFFS/);
  // ⚠ PIN THE TABLE ROWS, NOT ONLY THE PROSE AROUND THEM. The routing decision LIVES in the table;
  // a future edit could reverse or delete either row while every explanatory sentence below stayed
  // intact, and a prose-only pin would pass against a document that had lost the actual routing.
  // (An earlier cut of this test named the rule and asserted everything except it.)
  assert.match(g, /\| \*\*Claude\*\* \| \*\*Gemini\*\* \(`--design`\) \| \*\*Codex\*\*/,
    "Claude-built: design gate → Gemini in DESIGN mode, code gate → Codex");
  assert.match(g, /\| \*\*Codex\*\* \| \*\*Gemini\*\* \(`--design`\) \| \*\*Claude Code\*\*/,
    "Codex-built: Gemini STILL design-mode, and the code gate moves to Claude — Codex cannot gate itself");
  // The honesty clause is the load-bearing half. A routing change that quietly calls the new shape
  // "equivalent" is the failure this sentence exists to prevent.
  assert.match(g, /THIS IS A REDUCTION IN CROSS-FAMILY COVERAGE OF THE CODE — say so, do not call it equivalent/);
  assert.match(g, /Accepted because an unreliable seat is not coverage/);
  // …and it must say WHAT the reduced lens can no longer catch, or "reduction" is an empty word.
  assert.match(g, /it cannot catch an implementation defect with no design-level shadow/);

  // The precondition. Without it the route collapses to one family with every box ticked.
  assert.match(g, /PRECONDITION — the Codex COLD PANEL must be hijack-proofed, or this route collapses to one family/);
  assert.match(g, /MUST run through a guarded site/);

  // Code mode survives only as a bounded escape, not as the standing route.
  assert.match(g, /is DEMOTED to a documented escape — no longer the standing route/);
  assert.match(g, /only within the INLINE envelope/);

  // The superseding is EXPLICIT: the old blocks stay for their evidence but must not read as live.
  assert.match(g, /SUPERSEDED 2026-07-28 — read the ruling above first/);
  assert.match(g, /Do not read it as licence to run a code-mode gate/);
});

// ---------------------------------------------------------------- the frontier cap

test("the one-frontier-firing cap names its default consumer, its carve-outs, and its own weak point", () => {
  const g = read("core/GATES.md");
  assert.match(g, /THE FRONTIER TIER IS CAPPED AT ONE DISCRETIONARY FIRING PER CHANGESET/);
  // "Changeset" must be pinned to the TASK, or re-freezing after a fix mints a fresh allowance.
  assert.match(g, /the task, not the file version/);
  assert.match(g, /Default consumer: the fold-check on a remediation delta/);
  // Competition, not addition — the sentence that stops the cap being read as "one EACH".
  assert.match(g, /compete for that one budget and are never additive/);
  assert.match(g, /requesting is not authorizing/);
  // The carve-outs, each of which would otherwise be unreachable or double-counted.
  assert.match(g, /the cap governs REVIEW and CONSULT firings, and a decider is neither/);
  // A cap nobody counts is not a control — the sentence that keeps this from being decorative.
  assert.match(g, /A cap with no recorded count is not a control/);
});

test("execution roles, legacy slice provenance, and closeout preserve their authority boundary", () => {
  const foundations = read("core/FOUNDATIONS.md");
  const orchestrate = read("skills/orchestrate/SKILL.md");
  const protocols = read("skills/orchestrate/PROTOCOLS.md");
  const rootReadme = read("README.md");
  const gates = read("core/GATES.md");
  const closeout = read("skills/closeout/SKILL.md");
  assert.match(foundations, /PM independently inspects its bytes and may commit\/integrate them, but does not replace its authoring role/);
  assert.match(foundations, /Frontier planning or a critical consult hands its approved plan to the active workhorse PM for implementation/);
  assert.match(orchestrate, /PM may inspect\/integrate Builder bytes; never author designated T2 or historical T3 source/);
  // v2.34.0 (C-DOC O2/O3): the Owner-vs-Principal completion-child scope and the closed STOP surface
  // left the skill body for their homes — PROTOCOLS (pinned just below) and core/WORKFLOW.md:100.
  // The body keeps a POINTER to them and the controller-identity limit, which has no other home.
  assert.match(orchestrate, /R4 STOP completion children: `core\/WORKFLOW\.md` § Gate and\s+`\.agents\/skills\/orchestrate\/PROTOCOLS\.md`/);
  assert.match(orchestrate, /controller binds typed\s+`owner_decision`\/`successor` review and exact continuation proposal.*runtime model\/effort is\s+procedure, not controller-authenticated identity/s);
  assert.match(protocols, /Owner terminal children use fixed authorized scope and bounded T2 Principal children opened-only scope;\s+this controller-record ceiling never narrows the Principal's broader delegated program authority/,
    "protocols retain the Owner-versus-Principal path distinction");
  assert.match(protocols, /terminal R4 STOP.*one Owner- or T2 Principal-evidenced completion child.*Owner-authorized or Principal-opened-only paths\/proof.*one verified batch and one real final full review.*final STOP, second batch, scope growth, repeat\/reset\/relabel STOP.*failed\/STOP surface stays closed.*Genuinely new Owner-approved work starts separately only on disjoint surfaces/s);
  assert.match(rootReadme, /Its failed\/STOP surface remains closed; separately approved genuinely new work begins only on disjoint surfaces/);
  assert.match(gates, /`frontier-pm` is a legacy mechanical manifest token, not a model identity/);
  assert.match(closeout, /finish \/ wrap up \/ close this.*safe local closeout only.*not a fresh push, deploy, merge, activation, or prod-write GO/s);
  assert.match(closeout, /Do not push, open\/update a PR, merge a remote PR, deploy, or claim remote publication complete until that GO is explicit; eligible local merge and read-only remote inspection\/verification remain allowed/);
});

test("remote publication, endpoint, routing, and discovery claims retain one authority source", () => {
  const operate = read("core/OPERATE.md");
  const workflow = read("core/WORKFLOW.md");
  const multiAgent = read("core/MULTI_AGENT.md");
  const agents = raw("templates/AGENTS.md.tmpl");
  const rungZero = read("skills/orchestrate/RUNG_ZERO.md");
  const orchestrate = read("skills/orchestrate/SKILL.md");
  const portability = read("PORTABILITY.md");
  const readme = raw("core/README.md");
  const architectDesign = raw("docs/journal/architect_consult_routing_design.md");
  const claudeCloseout = raw("skill-shims/claude/closeout.md");
  const claudeOrchestrate = raw("skill-shims/claude/orchestrate.md");
  const codexCloseout = raw("skill-shims/codex/closeout.md");
  const claudeTemplate = raw("templates/CLAUDE.md.tmpl");
  const rootReadme = read("README.md");
  const hookPrinted = emittedLadder();
  for (const [name, text] of [["OPERATE", operate], ["WORKFLOW", workflow], ["MULTI_AGENT", multiAgent],
    ["AGENTS template", agents], ["RUNG_ZERO", rungZero]]) {
    assert.match(text, /every remote push or publication needs a fresh Owner\s+GO/i,
      `${name} never grants a docs-only remote publication exception`);
    assert.doesNotMatch(text, /docs-only[^.]{0,100}(GO-free|without a GO|push is free)/i,
      `${name} contains no T0 docs-only remote push autonomy`);
  }
  assert.match(operate, /Owner's explicit.*local\/abandon endpoint.*intentionally retained artifact.*intentionally discarded artifact/i);
  assert.match(orchestrate, /primary clone.*clean, on the target branch.*pure fast-forward.*Owner decision/i);
  assert.match(orchestrate, /core\/OWNER_COMMS\.md` rules 8 and 10, not mirrored here/i);
  assert.match(portability, /active workhorse PM coordinates, a designated Builder retains raw source/i);
  assert.match(portability, /rules 8 and 10 as the sole source/i);
  assert.match(claudeCloseout, /local checkpoint, fresh remote-GO boundary/);
  assert.match(claudeOrchestrate, /active workhorse PM, designated Builder/);
  assert.match(codexCloseout, /safe local closeout and an explicit remote boundary/);
  assert.match(claudeTemplate, /needs a\s+fresh Owner GO for the exact head and target/);
  assert.match(workflow, /Tier table = local build\/run depth; every remote push or publication is a separate axis/,
    "the tier summary cannot narrow the universal remote-publication GO to code pushes");
  assert.doesNotMatch(workflow, /wording sign-off also stands as its push-GO/,
    "core-document wording sign-off is never equivalent to a remote-publication GO");
  assert.match(workflow, /the Principal decides tier, wording and intermediate steps through PM/,
    "tier classification grants the Principal completion authority without an Owner-ratification mirror");
  assert.match(workflow, /Owner alone: push\/deploy\/publication GO; irreversible or live acts; money; credentials\/access; change of direction or scope/,
    "Owner retains the exact reserved actions without reclaiming ordinary review approval");
  assert.doesNotMatch(workflow, /review\/publication GO/,
    "the superseded combined Owner review/publication reservation cannot return");
  assert.match(readme, /classify \(Builder proposes → ratification under WORKFLOW § Steer\)/,
    "the live pipeline map defers ratification to WORKFLOW's authority rule");
  assert.match(architectDesign, /implementation is under final review[\s\S]*receipt did not review code/,
    "the design record preserves the pre-code receipt without claiming it reviewed implementation");
  assert.match(architectDesign, /advice alone authorizes neither execution nor a tier change; a recorded Principal directive may authorize[\s\S]*ordinary in-envelope execution, tier, or wording through the PM/,
    "the design distinguishes advisory input from recorded Principal in-envelope authority");
  assert.match(architectDesign, /Principal is the Owner's project agent\/general contractor:[\s\S]*all ordinary in-scope completion work through the PM[\s\S]*not an allowlist/,
    "the design makes the Principal's completion authority broad while keeping examples illustrative");
  assert.match(hookPrinted, /Every remote push or publication requires a fresh Owner GO for the exact head and target, regardless of tier or file type/,
    "the actual decision-time ladder must emit the universal remote-publication boundary");
  assert.match(hookPrinted, /tier is settled under core\/WORKFLOW\.md § Steer authority; recorded Principal delegation covers ordinary\s+in-scope tier\/wording/,
    "the emitted ladder projects delegated tier authority instead of an Owner-only ratification stop");
  assert.doesNotMatch(hookPrinted, /only settled once the Owner has RATIFIED/i,
    "the emitted ladder cannot retain the retired Owner-only ratification instruction");
  assert.doesNotMatch(hookPrinted, /Any push containing code additionally requires/,
    "the emitted ladder must not retain the code-only publication-GO limitation");
  assert.match(rootReadme, /Superseded in v2\.31\.0:\*{0,2}\s+wording sign-off remains a core-document gate, never a remote-publication GO; every remote push or publication requires a fresh Owner GO for the exact head and target/,
    "README history must mark its former wording-signoff-as-push-GO rule superseded");
  assert.ok(readme.includes("read the repository-root [`VERSION`](../VERSION) file, the single source"),
    "core README derives its current release identity from repository-root VERSION");
  assert.doesNotMatch(readme, /v2\.31\.0/);
});

test("same-class recurrence enters root cause; material R2 process consults stay bounded", () => {
  const g = read("core/GATES.md");
  const f = read("skills/frontier-review/SKILL.md");
  assert.match(g, /Same-class recurrence or a repair-introduced harm enters `core\/WORKFLOW\.md`'s root-cause queue/);
  assert.match(g, /does \*\*not by itself\*\* mint a frontier firing or fresh authority/);
  assert.match(g, /After Round 2, the PM must consult the frontier reviewer when the correction requires a design change, a product tradeoff, or more than one additional repair round/);
  assert.match(g, /checkpoint outside the discretionary cap below and grants no repair authority/);
  assert.doesNotMatch(g, /same-class-recurrence firing per changeset/);
  assert.match(f, /Same-class recurrence enters the root-cause queue; it never mints a firing/);
  assert.doesNotMatch(f, /same-class-recurrence escalation/);
});

// ---------------------------------------------------------------- the alias-entitlement trap

test("an entitlement error is not a verdict, and the retry branches on WHICH id failed", () => {
  const g = read("core/GATES.md");
  assert.match(g, /AN ENTITLEMENT ERROR IS NOT A REVIEWER VERDICT/);
  assert.match(g, /WHICH ID FAILED DECIDES WHETHER YOU RETRY AT ALL. THERE IS NO BLANKET RETRY/);
  // The concrete-id branch is the one that gets this wrong in practice: a re-run cannot discriminate.
  assert.match(g, /an identical re-run cannot discriminate and only manufactures the appearance of a second data point/);
  // And the whole clause is worthless without this: an error is never a pass.
  assert.match(g, /no verdict still means no pass/);
  assert.match(g, /Always pass the effort flag explicitly/);
});

test("the model·effort matrix names capability TIERS, not vendor model ids", () => {
  const g = read("core/GATES.md");
  assert.match(g, /MAP THE TIERS BY CAPABILITY, NOT BY ROLE NAME/);
  assert.match(g, /Standing effort is `high`/);
  // A portable kit must not bind an adopter to one vendor's lineup in a [P] doc. The matrix rows
  // are the place that regresses first, so pin the rows themselves.
  assert.match(g, /\*\*Ordinary new T2, or routine historical T3\*\*.*\|\s*\*\*workhorse · high\*\*\s*\|\s*\*\*workhorse · high\*\*\s*\|/);
  assert.match(g, /\*\*Action flag: irreversible · money\/ledger · auth\/credential\*\*.*\|\s*\*\*frontier · xhigh\*\*\s*\|\s*\*\*frontier · xhigh\*\*\s*\|/);
});

test("new T0/T1/T2 depth and historical T3 preserve separate action authority", () => {
  const w = read("core/WORKFLOW.md");
  const a = read("core/ARTIFACT_CLASS.md");
  const g = read("core/GATES.md");
  const o = read("core/OPERATE.md");
  const r = read("core/REVIEW.md");
  const bindings = raw("templates/BINDINGS.md.tmpl");
  assert.match(w, /\*\*T0\*\* \| pre-flight → self-check/);
  assert.match(w, /New work is never T3: it is T2 plus its action flags/);
  assert.match(w, /Historical T3.*Owner obligations through closure and descendants/);
  assert.match(a, /controlling instructions are never T0/);
  assert.match(a, /controlling-doc restructure = \*\*T2\*\*/);
  assert.match(r, /new\s+controlling-document restructure receives the normal T2 review/);
  assert.match(g, /rare cell follows the actual action, not the T2 label/);
  assert.match(o, /irreversible write requires its own GO \*\*per write\*\*/);
  assert.match(w, /unbounded production read.*Otherwise hold execution/s);
  assert.match(bindings, /\{\{OWNER_RESERVED_ACTIONS\}\}/);
  assert.doesNotMatch(bindings, /\{\{T3_SET\}\}/);
});

// ---------------------------------------------------------------- the entry rule (§ Steer step 0)

// ⚠ KO15 REPAIR (H13): the entry rule shipped with ZERO assertion coverage — the only major
// doctrine block in core/WORKFLOW.md with no pin at all, including its fail-closed clause and its
// write-GO guard — and H10 (above) proves a byte-hunt deletion in this exact file is not
// hypothetical. This test also lands the Owner ruling on H8/H9 (the step-0-vs-decision-tree
// conflict, and door 2's scope), verbatim-class.
test("the entry rule (step 0) is a real ADMISSION test, and the doors do not set their own depth", () => {
  const w = read("core/WORKFLOW.md");
  assert.match(w, /a change is born UNGATED and earns its ladder/);
  assert.match(w, /Four questions, before any gate is assumed/);

  // ⚠ H8/H9 RULING, LANDED VERBATIM-CLASS (Owner-ruled 2026-08-13, delivered through the
  // orchestrator to this repair session): the doors decide ADMISSION only; the decision tree sets
  // DEPTH for an admitted change. "enter the ladder at that class's row" was retired because no
  // class→tier mapping table exists — the only reachable path under the old wording sent a
  // class-4 skill/template edit to T0.
  assert.match(w, /The doors decide ADMISSION; the decision tree sets DEPTH for admitted changes — it is not an entry test/);
  assert.match(w, /any YES ⇒ ADMITTED — the tree's matching row is the depth/);
  assert.doesNotMatch(w, /enter the ladder at that class's row/i,
    "the retired 'class's row' wording must not survive — no class→tier table exists to enter");

  // ⚠ CORRECTED (orchestrator ruling on the round-3 message): door 1 stays the RULED form — money
  // moved, corpus written, a send sent; reversibility only. A first pass here widened door 1 to
  // ALSO test live-behavior-path/chain-stateful directly, which reads as an improvement but is an
  // UNRULED reversal of the Owner's explicit decline of a floor: "most production code is
  // live-path, so a floor re-gates nearly everything and the rule's economics die." Under that
  // widening, a loud, cheaply-revertible ranking tweak — the exact case the rule exists to free —
  // would have re-entered the ladder at door 1. The b-lite ruling puts that case correctly on door 2
  // instead: SUBTLY wrong ships broken looking fine (door 2 catches it); LOUDLY wrong is cheap to
  // revert (no door catches it, by design). Pin the RULED text, not an improved one.
  assert.match(w, /\*\*1 · IRREVERSIBLE \/ LIVE\*\* — money moved, corpus written, a send sent: can I \*\*not\*\* revert my way out\?/);
  assert.doesNotMatch(w, /live-behavior-path or chain\/stateful logic/,
    "door 1 must not test live-path/chain-stateful directly — that widening was ruled OUT, not in");

  // Door 2 (H8/H9 ruling, verbatim-class): widened beyond named instruments to any failure that
  // would not announce itself, including state/chain logic — not just controls/gates/checks/alarms.
  // This is the ONLY door the ruling widened; it is what catches a chain/stateful change now.
  assert.match(w, /could this ship broken while looking fine\? A failure that would not announce itself: controls, gates, checks, alarms, state\/chain logic/);

  // The fail-closed clause and the write-GO guard (H13's two explicitly-named gaps).
  assert.match(w, /The four doors are the ONLY doors — nobody re-derives their own entry test, and unsure whether a class applies ⇒ that IS a yes/);
  assert.match(w, /The write-GO does not move, ever/);
  assert.match(w, /The answer is RECORDED — one line in the commit body/);
  assert.match(w, /`entry: none` \/ `entry: class-N`/);

  // H11: "the per-round audit" named a control defined nowhere else in the corpus. Fixed by
  // dropping the invented proper noun and stating plainly what actually catches an ungated change
  // that should have gated — a later human reading the record, never a mechanism you can wait for.
  assert.doesNotMatch(w, /the \*\*per-round audit\*\*/i,
    "the invented 'per-round audit' name must not return — no such control is defined anywhere");
  assert.match(w, /There is no audit and no cadence — this is the only catch/);
  assert.match(w, /gate-ran-lighter-than-mandate carve-out's case, raised when someone next reviews it, never a firing you can wait for/);
});

// ⚠ KO15 REPAIR (H8/H9, § 4's cross-surface check, TWICE-CORRECTED — orchestrator's second
// round-3 message). The first fix here widened WORKFLOW's door 1 to match the hook's old floor
// line, achieving "agreement" by moving the wrong surface: H8 required the hook's floor line to
// AGREE WITH THE RULED STEP 0 — the doc it cites may not refute it — not the other way round. The
// hook now defers to the doors on ADMISSION and states its floor only for an ADMITTED change:
// "an ADMITTED change touching live-path, chain/stateful, schema, or deploy code is at least T2 —
// admission itself is § Steer step 0's four doors." That is agreement in the ruled direction. Door
// 2's widening (not door 1) is what admits a chain/stateful touch — the tree's row 2 then sets its
// T2 depth. Pinned via `printed()`, the same mechanism H1-H4 fixed: what an agent acts on is what
// the hook PRINTS, not the doc, so the check reads the real runtime string.
test("the hook's floor line defers to the doors on admission, and agrees with the RULED step 0", () => {
  const hookPrinted = printed("hooks/guard-gate-ladder.mjs");
  assert.match(hookPrinted,
    /an ADMITTED change touching live-path, chain\/stateful, schema, or deploy code is at least T2/,
    "the hook must state its floor for an ADMITTED change, not for any touch — admission is the doors' call");
  assert.match(hookPrinted,
    /admission itself is § Steer step 0's four doors/,
    "the hook must name WHERE admission is decided, or the deferral is only implied");
  const w = read("core/WORKFLOW.md");
  assert.match(w, /state\/chain logic/,
    "door 2's widening — not a door-1 change — is what admits a chain/stateful touch under the ruled form");
  // The decision tree's own T2 row is what makes the floor line true for the chain/stateful case
  // once door 2 admits it — without this row an admitted chain/stateful change would land nowhere.
  assert.match(w, /\*\*live-behavior-path\*\* code, or \*\*chain\/stateful control logic\*\* → \*\*T2 Major\*\*/);
});

// ---------------------------------------------------------------- rung order (WORKFLOW)

test("rung ORDER binds, and says WHICH of its two rules is mechanically checkable", () => {
  const w = read("core/WORKFLOW.md");
  assert.match(w, /Rung ORDER binds — two rules, wherever a tier has that rung/);
  // The honesty half: claiming both rules are covered when only one is recorded would be exactly
  // the "manufactured assurance" this corpus keeps paying for.
  assert.match(w, /they are NOT equally checkable — say which is which rather than implying both are covered/);
  assert.match(w, /so it is \*\*self-report only\*\*/);
  assert.match(w, /The BUDGET-FREE rungs run FIRST/);
  assert.match(w, /before any code exists/);
  // The rule that stops a cheap green from buying a lighter panel.
  assert.match(w, /"The budget-free rungs cleared it, so the panel can be lighter" is FORBIDDEN/);
  // The tier table must actually carry the rungs the block governs, or the rule points at nothing.
  assert.match(w, /\*\*T2\*\*\s*\|\s*pre-flight → contract lens, PRE-CODE \*\(new design only; not fixes or ports\)\* → \*\*2 cold seats, different families, one the free adversary\*\*/);
  assert.match(w, /\*\*T1\*\*\s*\|\s*pre-flight → one blind cold reviewer \(\*\*cross-family by default\*\*\)/);
});

// ---------------------------------------------------------------- RULE #1 (the harm screen)

test("RULE #1 ships with all THREE harm targets, on every surface that applies it", () => {
  // WHY THIS IS PINNED THREE-WAYS. The rule was first relayed with ONE target ("harm to the user"),
  // and under that narrow form a crash nobody is watching hits nothing and banks. The Owner's own
  // wording carries three, and the third is the one that keeps crashes blocking. A pin on "harm"
  // alone would pass against the narrow form — which is the exact regression that matters — so each
  // assertion names the code-functionality target explicitly.
  const f = read("core/FOUNDATIONS.md");
  assert.match(f, /RULE #1 — fix what the Owner will meet; list the rest/);
  assert.match(f, /\(1\) the Owner, \(2\) the usability of the product or \(3\) the FUNCTIONALITY of the code, and how/);
  assert.match(f, /blocks only if you can name the moment in an ordinary month of the Owner's use when it hurts/);
  assert.match(f, /a crash nobody is watching, or a silently wrong number, counts/,
    "the unseen-harm regression must be named, not merely avoided");
  // v2.53.0 — the Owner's own words, the stakes, and the two-failed-reviews stop (D-450).
  assert.match(f, /The wording below was approved by the Owner 2026-12-11/);
  assert.ok(!f.includes("A problem stops the work only if it hurts you"), "the approved wording is not quoted as the Owner's own speech");
  // The fine-to-lose exception reaches every surface a seat or the ladder reads (Lifty: a lost set is fine).
  for (const surface of ["core/REVIEW.md", "agents/cold-reviewer.md", "templates/codex-cold-reviewer.toml.tmpl", "skills/orchestrate/RUNG_ZERO.md"]) {
    assert.match(read(surface).replace(/\s+/g, " "), /unless the stakes line says that loss is fine/, `${surface} must carry the fine-to-lose exception`);
  }
  assert.match(read("hooks/guard-gate-ladder.mjs").replace(/\\n`\s*\+\s*`\s*/g, " ").replace(/\s+/g, " "), /unless the stakes line says that loss is fine/);
  // The bookend re-screens by RULE #1, and the two-failed-reviews stop is in the ladder too.
  assert.match(f, /one that fails RULE #1 now, or whose trigger no longer fires, is a named residual/);
  assert.match(read("core/WORKFLOW.md"), /one that fails RULE #1 now, or whose trigger no longer fires, is a named residual/);
  assert.match(read("core/WORKFLOW.md"), /A second failed review of the same thing stops the work before R3: ask the Owner first whether to live with it/);
  assert.match(read("core/ARTIFACT_CLASS.md"), /a finding that passes RULE #1 folds by default/);
  // Codex gate fix pass: a strict-list failure is never deferred as 'rare'; a printed contract carries the screen slot, the two-review stop and the leave-it option.
  assert.match(read("core/WORKFLOW.md"), /a strict-list failure skips this question: `REMEDIATE`, or `HOLD` and escalate/);
  const printedHook = read("hooks/guard-gate-ladder.mjs").replace(/\\n`\s*\+\s*`\s*/g, " ").replace(/\s+/g, " ");
  for (const t of ["ACTION-SCREEN <—|named per RULE #1>", "A strict-list failure skips this", "A second failed review of the same thing stops the work before R3",
                   "its first option is always \"leave it\"", "re-screened by RULE #1"]) {
    assert.ok(printedHook.includes(t), `the printed contract must carry "${t}"`);
  }
  assert.match(read("core/GATES.md").replace(/\s+/g, " "), /an invariant the Owner set \(an agent-written one is dropped/);
  assert.match(read("core/OPERATE.md"), /FAIL, where its failure would be a HARM \(`core\/REVIEW\.md`\), until proven by execution/);
  assert.doesNotMatch(read("core/ARTIFACT_CLASS.md"), /in the declared threat model/);
  assert.match(f, /Strict list: a reachable harm blocks however rare/);
  assert.match(f, /What the Owner has said is fine to lose is off the list/);
  assert.match(f, /A promise an agent wrote\*\* \(an invariant, a threat model, a contract line\) \*\*is not the Owner's/);
  assert.match(f, /Two failed reviews on the same thing: stop and ask the Owner first whether to live with it/);
  assert.match(f, /its first option is always "leave it"/);
  for (const dead of ["no harm to the end product ⇒ no NO-GO, no chase", "FIRES on the candidate forbids DEFER",
                      "a confirmed invariant", "narrow form is wrong"]) {
    assert.ok(!f.includes(dead), `FOUNDATIONS must not carry the retired "${dead}"`);
  }
  // Instruction artifacts are the class this kit IS, so its own harm mapping must ship.
  assert.match(f, /an ambiguity admitting the harmful reading counts, because the implementer picks/);
  // The misreading that would make this rule harmful: cutting seats instead of repairs.
  assert.match(f, /It reduces the number of REPAIRS; review weight follows stakes/);

  // The ladder's emission is where the rule is actually EXECUTED, so the funnel and its ratio pin here.
  const w = read("core/WORKFLOW.md");
  // ⚠ KO15 REPAIR (H10): this guard clause was deleted from § Steer's own RULE #1 restatement to buy
  // bytes, and the ONLY pin on it was bound to core/FOUNDATIONS.md above — so the deletion shipped
  // with every test green (see scripts/check-doc-size.mjs's 2026-08-13 cap-record entry for the
  // full incident, corrected alongside this pin). Restored in § Steer, and now pinned on BOTH
  // surfaces that carry it, not only the one that happened to already have a pin.
  assert.match(w, /Review weight follows stakes: a standard T2 is two cold seats; a flag or declared stakes keeps the full depth/);
  assert.match(w, /can you name the moment in an ordinary month of the Owner's use when this hurts \*\*\(1\) the Owner\/user, \(2\) the usability of the product, or \(3\) the FUNCTIONALITY of the code\*\*/);
  assert.match(w, /\*\*Blank ⇒ NOTE\*\* \*\(the strict list — money · someone else getting in · irreversible or an agent's prod write, unless the stakes line in `core\/BINDINGS\.md` says that loss is fine; blank ⇒ ask once — and gate-ran-lighter-than-mandate screen FIRST; none exit here\)\*: recorded here/);
  assert.match(w, /does it happen in that ordinary use, on the candidate \*\*as shipped\*\*\?/);
  assert.match(w, /the total spent so far plus this fix/);
  assert.match(w, /Precedence applies only to the strict list/);
  for (const dead of ["a confirmed invariant", "it already HAS both", "declared** threat model? No"]) {
    assert.ok(!w.includes(dead), `WORKFLOW must not carry the retired "${dead}"`);
  }
  assert.match(w, /The pricing flip: dropping a harmless finding is FREE; chasing one owes the work/);
  // The RATIO is the self-policing half — a principle without a reported number is not checkable.
  assert.match(w, /HARM-PASSING <h> · NOTES <k>/);
  assert.match(w, /The ratio is not optional — a round without it is unscreened/);
  // HARM+TRIGGER must bind EVERY artifact class — binding only CODE is the defect that let every
  // prose nit through the old contract owing nothing.
  assert.match(w, /Every `REMEDIATE` — CODE, PROSE, DOCTRINE, EVERY class — carries `HARM:` \*and\* `TRIGGER:`/);
  assert.match(w, /for prose \*\*who reads it and what wrong action follows\*\*/);
  // A self-authored invariant costs a sentence, not a round — three of four NO-GOs in the measured
  // instance were the changeset breaking invariants it had written about itself.
  assert.match(w, /fix the SENTENCE, never the code/);

  // ⚠ THE EXECUTION AXIS. Without this sentence the chip ships a licence to loosen a DATA gate:
  // some readers hold no code/data separation, and "gates got cheaper" reads as "all gates".
  assert.match(w, /Review weight follows stakes.*New work is never T3: it is T2 plus its action flags/);
  // v2.34.0: the frontier·xhigh gate and Owner GO now ride on the action flag (pinned in release-v2340-docs K1).
  assert.match(w, /irreversible: \*\*named Owner GO per write\*\*/);

  // The seat contract must apply the threshold WITHOUT inviting seats to self-censor: a suppressed
  // finding is deleted, not noted, and under-reporting is the failure mode this rule creates.
  const r = read("core/REVIEW.md");
  assert.match(r, /a finding that blocks must name the moment in an ordinary month of the Owner's use when it hurts the Owner\/user, the usability of the product, or the FUNCTIONALITY of the code, and how/);
  assert.match(r, /The packet opens with the stakes line/);
  assert.ok(!r.includes("FIRES on the candidate forbids DEFER"), "REVIEW must not carry the retired DEFER ban");
  assert.match(r, /Report everything you find anyway: the DISPOSITION applies the threshold, not the seat/);
  assert.match(r, /under-reporting is the failure mode this rule creates/i);

  // v2.19.0 — RULE #1 binds the RECOMMENDATION, not only the findings. The ACTION-SCREEN is an
  // EMITTED, EVIDENCE-BOUND field with pass-type teeth (a NO-GO/successor is VOID without it); the
  // two defaults turn on the candidate AS-SHIPPED, not on labels. Field slot in WORKFLOW's emission
  // line, teeth in REVIEW (parallel to the free-pass rule), the rule + evidence-binding in FOUNDATIONS.
  assert.match(f, /The recommendation is screened too/);
  assert.match(f, /The screen is \*\*evidence-bound\*\*/);
  assert.match(f, /A defect reachable in ordinary use is REMEDIATE whatever its framing/);
  assert.match(f, /proportionate fix for a \*\*located\*\* defect/);
  assert.match(f, /ADDS machinery against a hypothetical or unlocated target/);
  assert.match(f, /narrowed, deleted or escalated, never grown/);
  assert.match(w, /· ACTION-SCREEN <—\|named per RULE #1>/); // the emission line reserves the slot + points to the rule
  assert.match(r, /VOID without its `ACTION-SCREEN`/);       // pass-type-style teeth in REVIEW

  // v2.20 — the terminal bookend re-screens EVERY accepted blocker once before it closes, on the
  // strict as-shipped trigger-fires test: GO iff zero survive, STOP iff any survive. A firing trigger
  // SURVIVES and is never routed to GO (no harm-axis re-litigation of an exhibited blocker — that
  // would be a forbidden audit window); a STOP carries a per-defect narrow-continuation-or-abandon rec.
  assert.match(w, /Once before closing, it re-screens every accepted blocker against the candidate \*as-shipped\*/);
  assert.match(w, /Zero survivors closes `GO`/);
  assert.match(f, /The terminal bookend re-screens every accepted blocker once/);
  assert.match(f, /one that passes RULE #1 and still fires survives and closes STOP, never GO/);
  assert.match(f, /GO iff zero survive, STOP iff any survive/);
  assert.match(f, /a narrow continuation scoped to exactly those defects/);
});

test("the retired chase machinery is gone and the finite aggregate controller replaces it", () => {
  // A ladder doc that carries BOTH contracts is worse than one carrying the old one: the reader
  // meets whichever comes first. These are absence pins, so each names a spelling the OLD text
  // actually used — an absence pin whose phrase never appeared would be green by construction.
  const w = read("core/WORKFLOW.md");
  assert.doesNotMatch(w, /Soft stop after 3 NO-GO rounds/i, "the 3-round soft stop is retired");
  assert.doesNotMatch(w, /PAST-SOFT-STOP/, "the round-4 justification emission is retired");
  assert.doesNotMatch(w, /GATE ROUND <n>\/3/, "the emission header no longer promises three rounds");
  assert.doesNotMatch(w, /BOUNDED\?/, "BOUNDED? is retired — HARM? screens before it");
  assert.doesNotMatch(w, /what breaks if you DECLINE\?/i,
    "the open-referent WORTH IT? is retired: it let the process answer about itself");
  // …and the replacement is present, or the assertions above pass on a gutted file.
  assert.match(w, /Rounds continue only while each new one is warranted by NEW HARM-passing findings/);
  assert.match(w, /`panel_open` binds the frozen commit\/tree/);
  assert.match(w, /R1 permits one bounded batch unless repeated/);
  assert.match(w, /Harm-bearing R2 and repeated R1 require one shared-cause/);
  assert.match(w, /R3 tests the consolidated correction/);
  assert.match(w, /R4 is the final bookend and has no outgoing dispatch/);
  assert.match(w, /No R5, cycle, reset, or audit window/);
  // THE TIER ROW, Owner-ruled at v2.9.0 after two seats independently flagged the T1-for-all-core-docs
  // row as the seat cut FOUNDATIONS calls the misreading. The SPLIT is the rule — depth follows
  // whether anything is built from the text — so pin both halves, not the prose around them.
  assert.match(w, /Text something follows — gate machinery, seat definitions, designs and plans code will implement, binding templates → T2: its two cold seats \+ wording approval under above authority/);
  assert.match(w, /the Principal decides tier, wording and intermediate steps through PM/);
  assert.match(w, /Owner alone: push\/deploy\/publication GO; irreversible or live acts; money; credentials\/access; change of direction or scope/);
  assert.match(w, /Text nothing follows — records, history, README-class description → ONE blind cold reviewer/);
  // The one-round rule became a warrant test at v2.9.0; the Owner gate moved to round 3 and is
  // HARD. Pinned in the amended test above — this older pin named the retired sentence.
});

test("failure-mode evidence promotes mechanisms instead of accumulating a diary", () => {
  const o = read("core/OPERATE.md");
  assert.match(o, /Log only demonstrated failures or near-misses/);
  assert.match(o, /Count is a sensor, never an automatic rule/);
  assert.match(o, /test\/control for mechanics, binding rule for behavior, architecture for product invariants/);
  assert.match(o, /gitignored local log aids continuity but is never authority in a fresh clone/);
});

test("Precedence screens BEFORE the NOTE exit, and the carve-outs survive the rule", () => {
  // WHY THIS EXISTS, and it is the defect the panel caught. Making HARM? the first question with
  // "first exit wins" created a FOURTH exit — NOTE — that owes nothing. Every brake the design kept
  // is keyed to a disposition NAME (DEFER/DECLINE for the symmetric brake and Precedence,
  // all-REMEDIATE for the self-audit), and NOTE is none of them. Precedence protects ten classes;
  // the carve-out list names three. Left unscreened, "the deploy script prints the API token"
  // is blank on all three targets and ships as a NOTE. The repair is a SCREEN, not a longer list:
  // a list has to be maintained at ten and drifts; a screen composes.
  const w = read("core/WORKFLOW.md");
  assert.match(w, /the strict list — money · someone else getting in · irreversible or an agent's prod write, unless the stakes line in `core\/BINDINGS\.md` says that loss is fine; blank ⇒ ask once — and gate-ran-lighter-than-mandate screen FIRST; none exit here/,
    "the NOTE exit must not outrank the strict list OR the gate-ran-lighter carve-out — the credential-leak hole and its second key");
  // THE KEYSTONE of round 2: the brake binds to the NOTE exit itself. Round 1 patched surfaces;
  // this binds the exit once, so a reviewer-rated BLOCKER screened to NOTE leaves an auditable
  // record instead of nothing. It is also what reconciles the funnel with the final-gate rule.
  assert.match(w, /Symmetric brake — a `NOTE`, `DEFER` or `DECLINE` of a reviewer-rated BLOCKER\/HIGH owes the failed case: for a NOTE the FAILED HARM/);
  // The carve-outs are acceptance-critical and were entirely unpinned until now.
  const f = read("core/FOUNDATIONS.md");
  assert.match(f, /an act that cannot be undone \(a send, a delete, an agent's production write\)/,
    "RULE #1 must not swallow the escalation path");
  assert.match(f, /A gate that ran lighter than its mandate still goes to the Owner/);
  // The self-audit must fire on an all-NOTE round too. It previously triggered only on
  // over-blocking (all-REMEDIATE, >1 finding), so the direction this rule actually creates —
  // under-blocking — was the one direction nothing watched, and single-finding rounds were exempt.
  // "a round with NO notes" caught the clean round too, taxing the success path in a changeset
  // built to cut gate cost. It must mean "found things, screened them all out".
  assert.match(w, /A round with findings but NO notes, or whose findings are \*every\* `REMEDIATE`, pauses/);
});

test("the rule's surfaces DERIVE from its canonical home, so drift reddens instead of accumulating", () => {
  // WHY THIS SHAPE. Round 1 repaired the NOTE-exit hole by patching prose on two surfaces, and the
  // bookend found the identical hole on four more — because a rule stated in six places with
  // nothing binding them regenerates the defect faster than patching removes it. That is this
  // repo's own invariant ("a rule lives in one place and other files point at it") arriving as a
  // measured cost. Until the restatements are reduced, this test is the binding.
  const canon = read("core/FOUNDATIONS.md");
  // ⚠ THIS BLOCK ONCE LIED, AND THE LIE IS WHY IT IS WRITTEN THIS WAY NOW. The previous cut
  // captured the canonical enumeration into a variable, NEVER USED IT, and checked a hand-written
  // list — under a comment claiming it derived. A bookend proved it by renaming the targets in the
  // canon and watching this test stay GREEN, which is worse than not deriving: after a rename it
  // would have enforced the RETIRED names against the new canon. The mutation battery missed it
  // because it mutated the SURFACES and never the CANON. Mutate the source of truth, not only its
  // copies. The keys below are now COMPUTED from the capture groups — rename a target in
  // FOUNDATIONS and this list changes with it, which is the entire point.
  const m = /\(1\) ([^,]+), \(2\) ([^,]+) or \(3\) ([^,]+), and how/.exec(canon);
  assert.ok(m, "the canonical three-target enumeration must be findable in FOUNDATIONS");
  const keys = [1, 2, 3].map((i) =>
    m[i].replace(/[*_`]/g, "").split(/[^A-Za-z/]+/).filter(Boolean)
        .sort((x, y) => y.length - x.length)[0]);
  assert.equal(keys.length, 3, `expected three derived target keys, got ${keys.join(", ")}`);
  assert.ok(keys.every((k) => k && k.length > 3),
    `each target must yield a distinctive noun, got: ${keys.join(", ")}`);

  // ⚠ WHY THESE SURFACES KEEP FULL TEXT INSTEAD OF BECOMING POINTERS — the bound on the cure, and
  // it is measured rather than chosen. The general fix for a rule on N surfaces is one canon and
  // N−1 pointers. It does NOT apply to a surface whose reader is a FRESH CONTEXT, because a fresh
  // context provably does not follow the pointer: the test below records that reducing the
  // Claude-lane seat to a pointer to fit a word cap left every panel seat with exactly one
  // available definition of harm — the SUPERSEDED one-target form, injected by the harness. The
  // pointer did not fail to be read; it failed to be FOLLOWED, and the fallback was the regression.
  //
  // So each copy below is kept because something LOADS it into a context that cannot be assumed to
  // leave, and each claim is verified rather than assumed:
  //   core/WORKFLOW.md                       the ladder's own emission block — where the rule RUNS.
  //   core/REVIEW.md                         agents/cold-reviewer.md tells the seat to read it FIRST.
  //   agents/cold-reviewer.md                the Claude-lane cold seat's own definition.
  //   templates/codex-cold-reviewer.toml.tmpl  generated by bin/init.mjs to
  //                                          .codex/agents/cold-reviewer.toml as the seat's
  //                                          developer_instructions (see init's install table).
  //   skills/orchestrate/RUNG_ZERO.md        read before any gate, per skills/orchestrate/SKILL.md.
  //   hooks/guard-gate-ladder.mjs            PRINTED at decision time by a PreToolUse hook
  //                                          (registered in templates/settings.json).
  // The copies are the concession; the DERIVATION above is what keeps them honest — every one of
  // them is checked against canon's own words, so a copy that drifts reddens instead of shipping.
  //
  // (a) Every surface that STATES the rule carries all three targets.
  for (const surface of ["core/WORKFLOW.md", "core/REVIEW.md", "agents/cold-reviewer.md",
                         "templates/codex-cold-reviewer.toml.tmpl",
                         "skills/orchestrate/RUNG_ZERO.md", "hooks/guard-gate-ladder.mjs"]) {
    const t = read(surface);
    for (const k of keys) {
      assert.ok(new RegExp(k.replace(/[/]/g, "\\/"), "i").test(t),
        `${surface} states rule #1 and must carry the canonical target "${k}"`);
    }
  }

  // (b) Every surface that describes the NOTE EXIT carries the SCREEN. A seat file describes a
  // REPORTING threshold and already tells the seat to report regardless, so it owes no screen —
  // that distinction is deliberate, and collapsing it would demand text those files cannot hold.
  for (const surface of ["core/WORKFLOW.md", "core/FOUNDATIONS.md",
                         "skills/orchestrate/RUNG_ZERO.md", "hooks/guard-gate-ladder.mjs"]) {
    const t = read(surface);
    assert.match(t, /screen(s)? (FIRST|BEFORE)/i,
      `${surface} describes the NOTE exit, so it must carry the screen — an unscreened exit is the hole`);
    assert.match(t, /gate-ran-lighter-than|ran lighter than its mandate/i,
      `${surface} must name the carve-out that the strict list does not cover — it was the second key`);
  }
});

test("the round controller is stated in one shape everywhere it is stated at all", () => {
  // THIRD RECURRENCE OF ONE CLASS, and this pin is the answer to it. The rounds rule was amended
  // in core/WORKFLOW.md and left standing in its retired form on three other surfaces — the hook
  // (printed at decision time), core/OPERATE.md (BINDING, citing § Gate as its authority) and
  // core/REVIEW.md. All three AGREED before the amendment; the amendment broke the agreement and
  // 161 green tests shipped over it. Patching the statements is what kept regenerating this; the
  // rule still lives on too many surfaces (banked as its own chip), so until that is fixed THIS
  // is the binding that makes drift red instead of silent.
  // ⚠ KO15 REBASE (Owner ruling (b), base-drift split, custodian order): the rounds-specific
  // derive-pin that lived here (canon-derived stop number, `atRound` proximity, the warrant/
  // harm-passing component checks) is BANKED to a follow-on chip — its subject left this changeset
  // when the Owner's own root-cause controller replaced the hard-stop rounds policy on main. What
  // survives the split is the READING MECHANISM, which is non-rounds: for the hook, pin what it
  // PRINTS via `printed()` (the real `buildAdditionalContext()` output), never a source-text regex
  // extraction — the exact defect class (H1-H4) this changeset exists to delete. Main's own
  // `contractOf` still used the old regex extraction below, because the controller was authored
  // from the pre-repair base, not because anyone re-decided the extraction question — a naive
  // "rounds content wins" would have silently reverted the extraction fix along with the banked
  // policy text, so the mechanism is kept and only the rounds-specific assertions are banked.
  //
  // ⚠ THE TWO LISTS ARE THE CURE AND ITS BOUND. A surface either STATES the rule, or it POINTS and
  // carries NO component of it. Those are the only two legal shapes, and a surface moves between
  // them by a deliberate edit HERE, which is the point: the conversion is what a reviewer should
  // have to see.
  //
  // The RETIRED shapes of the rounds rule — kept post-split, because these are not the banked
  // CURRENT policy, they are dead spellings from a rule retired before the Owner's own root-cause
  // controller even existed. A NEITHER surface owes the same absence a STATES surface owes: holding
  // the OLD rule is not "carrying no component", it is carrying the WRONG one, silently, on a
  // surface nothing checks. Scoped to the two multi-word phrases unique to a live restatement of
  // the retired rule — "BOUNDED?"/"PAST-SOFT-STOP" alone are too broad: core/GATES.md § Retired
  // legitimately quotes "REAL?/SCOPE?/BOUNDED?/WORTH IT?" as HISTORY (this repo's own rule: history
  // does not go stale), and a bare-word ban would redden that narrative rather than a live drift.
  const RETIRED_ROUNDS_SHAPES = [
    /ONE remediation round; a second is the Owner's call/i,
    /Soft stop after 3 NO-GO rounds/i,
    // Retired by KO16: the LINEAR absolute-round ladder the circular cadence replaced. Verified
    // absent from every NEITHER surface at retarget time; these are unique to a live restatement of
    // that ladder, not the enforcement's own round-threshold deny strings (guard-brief-rung), whose
    // reconciliation the successor chip owns.
    /Rounds 1[–-]3 are ordinary/i,
    /unlocks Rounds 7[–-]8/i,
  ];
  //
  // NOT derived from the tree, deliberately. A list computed by scanning for surfaces that mention
  // the rule would go VACUOUS the moment a surface lost it entirely — the surface drops out of its
  // own denominator and the pin passes by finding nothing, which is this repo's named fail-open
  // (a blind verification tool returns success). A maintained list cannot fail that way.
  // PROTOCOLS, SKILL and CHIP_BRIEF became STATING surfaces in the terminal-round-breaker
  // changeset (each restates a cadence component in the reference layer) — moved here by the
  // deliberate edit this comment block demands, so the conversion is visible to a reviewer.
  const STATES = ["core/WORKFLOW.md", "hooks/guard-gate-ladder.mjs",
    "skills/orchestrate/PROTOCOLS.md", "skills/orchestrate/SKILL.md",
    "skills/orchestrate/CHIP_BRIEF.md"];
  const POINTS = ["core/OPERATE.md"];

  const contractOf = (rel) => rel.endsWith(".mjs") ? printed(rel) : read(rel);
  for (const rel of STATES) {
    const t = contractOf(rel);
    assert.ok(t, `${rel}: nothing extracted to pin — re-point this test`);
    // root[- ](cause|exit|replacement|kind): the root boundary's live spellings across the five
    // stating surfaces — SKILL says "root exit", CHIP_BRIEF "root-kind dispatch", PROTOCOLS
    // "root-replacement/simplification/split".
    assert.match(t, /root[- ](?:cause|exit|replacement|kind)/i, `${rel} states the round controller and must carry the root boundary`);
    // The retired shape must be GONE from every one of them, or a reader meets whichever they open.
    assert.doesNotMatch(t, /ONE remediation round; a second is the Owner's call/i,
      `${rel} still prints the retired rounds rule`);
  }

  // A POINTER NAMES WHERE THE RULE LIVES AND NO COMPONENT OF IT — that is the whole reason a
  // pointer cannot go stale when the rule changes, and a pointer that restates is the defect
  // wearing the cure's name. core/OPERATE.md is the measured instance: it cited § Gate as its
  // authority AND restated both components, so the v2.9.0 amendment left it contradicting canon
  // while every test stayed green. Citing an authority is not pointing at it.
  //
  // ⚠ KO15 ROUND 3 (H6/B2a/B2b, custodian order — a FORM check replaces THREE successive CONTENT
  // checks that each fell to a fresh paraphrase). History: a ban on three exact spellings ("hard
  // stop", "round <n>", "rounds continue only while") fell to a paraphrase restating both
  // components in different words. Two COMPONENT bans (numeric ceiling near round/ceiling
  // vocabulary; warrant condition via further/another/additional+round+justification-word) fell to
  // a THIRD: "no more than a triplet of gate-review passes is allowed; a later pass needs fresh
  // blocking evidence" re-acquires both concepts in vocabulary neither ban's word list covered.
  // Enumeration cannot close a paraphrase space — a grep proves a spelling, never a claim (this
  // file's own header) — so the fix stops enumerating: **a POINTS surface carries its citation and
  // nothing else — prose beyond the citation is itself the violation, whatever it says.**
  //
  // This is a FORM check, not a content check: it reads WHERE the pointer's bold span begins and
  // ends relative to its citation, never WHAT any surrounding prose means. The discriminator that
  // proves it: an innocuous, unrelated sentence inserted at either spot ("the weather in Lisbon is
  // agreeable this time of year") must redden exactly as readily as a re-acquiring paraphrase — if
  // only the paraphrase catches, the check is still reading content and has only narrowed the
  // paraphrase space, not closed it.
  //
  // ⚠ KO15 ROUND 4 (custodian order — the SAME fix, the HALF that was missed). The tail assertion
  // below constrains what follows the citation; nothing constrained what PRECEDES it, so the head
  // was wide open — proven by mutation (B2c/B2d): planting the SUPERSEDED rounds policy ("stop at
  // round 3 unless the Owner authorises another…") immediately before "governed in full by" left
  // the suite green, the exact defect class (a component restated where only a citation belongs)
  // this check exists to close, just on the other side of the citation. core/OPERATE.md's own head
  // — "use the root-cause controller, governed in full by" — was ALSO non-conforming under this
  // chip's own criterion (a pointer names WHERE, never WHICH MECHANISM — naming the controller is a
  // component that can go stale exactly as the round number did), so the fix is two-sided: the head
  // is reduced to a citation lead-in with no named mechanism, AND the check constrains it exactly
  // the way the tail is already constrained.
  for (const rel of POINTS) {
    const t = read(rel);
    assert.match(t, /`core\/WORKFLOW\.md` § Gate/,
      `${rel} must name WHERE the round policy lives`);
    // The pointer's own bold span, captured whole — `[^*]*` cannot cross a `**` boundary, so this
    // is exactly the bold run the citation sits inside, never the paragraph around it (which may
    // legitimately discuss unrelated things, like OPERATE's own neighbouring 3-attempt cap).
    const span = /\*\*([^*]*`core\/WORKFLOW\.md` § Gate[^*]*)\*\*/.exec(t);
    assert.ok(span,
      `${rel}: the citation must sit inside its own bold pointer span, or there is nothing to check the FORM of`);
    const leadIn = "Gate-review rounds are a different quantity, governed in full by";
    const beforeCitation = span[1].slice(0, span[1].indexOf("governed in full by") + "governed in full by".length);
    // The HEAD: nothing may precede the fixed, mechanism-free lead-in — naming a controller, a
    // stop condition, or anything else here is a component restated, in ANY wording.
    assert.match(beforeCitation, new RegExp(`^\\s*${leadIn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`),
      `${rel}: nothing may precede "governed in full by" beyond the fixed lead-in — any prose before the citation, on ANY topic, restates a component of the rule this surface must only point at`);
    const afterCitation = span[1].slice(span[1].indexOf("§ Gate") + "§ Gate".length);
    // The TAIL: "and not restated here" is this repo's own spelling of "nothing else lives here" —
    // the citation names the rule's home; this clause names that the pointer carries no more of it.
    // Anything beyond it, in ANY wording, is a component restated — form, not content.
    assert.match(afterCitation, /^\s*and not restated here\s*$/,
      `${rel}: nothing may follow "and not restated here" inside the bold pointer span — any trailing prose, on ANY topic, restates a component of the rule this surface must only point at`);
  }

  // ⚠ KO15 REPAIR (H7): STATES + POINTS is a hand-maintained ALLOW-list (deliberately — see the
  // comment above, "NOT derived from the tree"), and an allow-list's unlisted complement is an
  // UNDECLARED NARROWING unless the complement is made loud (`allow-list-is-an-undeclared-narrowing`
  // — scan everything and declare every disposition). Five gate-doctrine surfaces sat on neither
  // list with no signal at all — three of which ("the rule's surfaces DERIVE from its canonical
  // home", above) this same file already treats as surfaces a fresh context cannot be assumed to
  // leave. NEITHER is now a third, explicit, REASONED list — and each reason is verified, not just
  // asserted: a NEITHER surface must actually carry no component of the rounds rule, or it is
  // misclassified, not merely undocumented.
  const NEITHER = {
    "core/REVIEW.md": "governs how a review is BUILT and judged, never the round-count policy that gates it",
    "skills/orchestrate/RUNG_ZERO.md": "the budget-free PRE-gate rungs; round count is a Gate-time fact this rung set never reaches",
    "agents/cold-reviewer.md": "a reviewer seat definition — it is handed a round number by the PM, never the rule that sets one",
    "templates/codex-cold-reviewer.toml.tmpl": "generated seat instructions — same reason as agents/cold-reviewer.md above",
    "core/GATES.md": "CLASS: REFERENCE (invocation only, never a rule per its own header); its one \"hard stop\" mention is the escalation-rung's own trigger, not this rule, and carries neither the round number nor the warrant condition",
  };
  for (const [rel, reason] of Object.entries(NEITHER)) {
    assert.ok(reason && reason.length > 10, `${rel}: a NEITHER entry needs a real reason or it is the same silent omission`);
    // A NEITHER surface must be silent on the RETIRED shape — a surface holding the old, dead rule
    // is not "carrying no component", it is carrying the WRONG one, silently, where nothing checks.
    const t = raw(rel).replace(/\s+/g, " ");
    for (const retired of RETIRED_ROUNDS_SHAPES) {
      assert.doesNotMatch(t, retired,
        `${rel} is classified NEITHER but carries a RETIRED rounds shape — an unlisted surface is exactly where this goes unnoticed`);
    }
  }
  // Completeness: every gate-doctrine surface this repair named must be accounted for SOMEWHERE —
  // STATES, POINTS, or NEITHER-with-a-reason — never silently absent from all three.
  for (const rel of ["core/REVIEW.md", "skills/orchestrate/RUNG_ZERO.md", "agents/cold-reviewer.md",
                     "templates/codex-cold-reviewer.toml.tmpl", "core/GATES.md"]) {
    assert.ok(STATES.includes(rel) || POINTS.includes(rel) || rel in NEITHER,
      `${rel} is a named gate-doctrine surface and must be classified STATES, POINTS, or NEITHER — never silently absent from all three`);
  }
  // core/REVIEW.md must not re-assert the seat count the tier split replaced.
  assert.doesNotMatch(read("core/REVIEW.md"), /which since v2\.9\.0 is every core-doc amendment/,
    "REVIEW.md restored the seat cut the tier split closed");
  // The discharge clause, on both the capped doc (short) and the uncapped decision-time surface (full).
  assert.match(read("core/WORKFLOW.md"),
    /A REMEDIATE discharges only when the finding's OWN trigger is re-run and no longer fires/);
  assert.ok(printed("hooks/guard-gate-ladder.mjs").includes("the ORIGINAL reproduction, dead, is"),
    "the decision-time surface carries the full discharge sentence — it is uncapped, so it can");
});

test("the hook's printed contract tracks WORKFLOW's emission block, or drift reddens", () => {
  // WHY. This string is what an agent is HANDED at gate time — the LOUDER surface, because the doc
  // is read when someone opens it and the hook arrives unprompted at the moment of decision. It is
  // a hand-maintained mirror of core/WORKFLOW.md § Gate and NOTHING kept the two synchronised: it
  // had already gone stale, printing a retired funnel and a retired round count while the doc said
  // otherwise, and every existing hook test checks registration or firing, never the text. The
  // staleness was the symptom; the unpinned mirror was the defect. Fixing the text without pinning
  // it re-arms the identical failure for whoever changes the contract next.
  // ⚠ SCOPED TO WHAT THE HOOK PRINTS, on both counts, and the previous cut was scoped to neither.
  //   (1) These presence checks read the WHOLE FILE — the exact defect the sibling ROUNDS test
  //       warns about two tests above ("a first cut checked the whole file and passed while the
  //       printed contract had lost the rule entirely"). The hook's comments discuss the funnel and
  //       name the harm targets, so every assertion below could have been satisfied by the file's
  //       own history narrative while the CONTRACT shipped without them.
  //   (2) Raw text is reflow-blind: this contract is concatenated template literals, so a clause
  //       wrapping across two of them is not a substring of the source. See `printed()`.
  // The agent acts on the printed string, so the printed string is what must be pinned.
  const hook = printed("hooks/guard-gate-ladder.mjs");
  assert.ok(hook, "the CONTRACT constant must be findable — re-point this test");
  const w = read("core/WORKFLOW.md");
  // DERIVED from the doc rather than hand-listed here — a hand-listed copy would be a third mirror.
  const emission = /GATE ROUND[\s\S]*?LADDER: continue/.exec(w)?.[0] ?? "";
  assert.ok(emission, "the emission block must be findable in core/WORKFLOW.md — re-point this test");
  const questions = [...emission.matchAll(/\*\*([A-Z][A-Z ]*\?)\*\*/g)].map((m) => m[1]);
  assert.ok(questions.length >= 4,
    `expected the funnel's questions in the emission line, parsed: ${questions.join(", ")}`);
  for (const q of questions) {
    assert.ok(hook.includes(q),
      `the hook must print "${q}" — an agent acts on what the hook hands it, not on the doc`);
  }
  for (const t of ["the Owner/user", "the usability of the product", "the FUNCTIONALITY of the code"]) {
    assert.ok(hook.includes(t), `the hook's contract must name the harm target "${t}"`);
  }
  assert.ok(hook.includes("A NOTE on a reviewer-rated BLOCKER/HIGH owes the FAILED HARM"),
    "the decision-time surface must carry the brake binding, or the NOTE exit prints as free");
  assert.ok(/the strict list[\s\S]*?screen FIRST/.test(hook),
    "the decision-time surface must carry the strict-list screen, or it prints the hole");
  assert.ok(hook.includes("ordinary month of the Owner's use"),
    "the decision-time surface must ask the ordinary-month question");
  // The retired contract must be GONE from what the hook PRINTS. Both shipping is worse than
  // either alone: the reader meets whichever arrives first, and the hook arrives first.
  // These are the ABSENCE pins, so they are the ones the reflow gap failed OPEN on — `printed()`
  // is what makes a wrapped re-add visible to them.
  for (const dead of ["GATE ROUND <n>/3", "Soft stop after 3 NO-GO rounds", "PAST-SOFT-STOP", "BOUNDED?"]) {
    assert.ok(!hook.includes(dead), `the hook must not print the retired "${dead}"`);
  }

  // …and the canary, because the four assertions above are decoration if the extractor cannot see
  // a wrapped re-add. This is the planted mutation that proved the gap: the retired rule split
  // across two template literals exactly as the surrounding contract is typed. It must be VISIBLE
  // to `printed()` — if this ever stops matching, the extractor has regressed and the absence pins
  // above are green for the wrong reason.
  const wrapped = "const CONTRACT =\n"
    + "  `Soft stop after 3 NO-GO\\n` +\n"
    + "  `rounds applies.\\n`;\n";
  const decl = /const CONTRACT =[\s\S]*?;\n/.exec(wrapped)?.[0] ?? "";
  const flat = [...decl.matchAll(/`([^`]*)`/g)].map((m) => m[1]).join("")
    .replace(/\\n/g, " ").replace(/\s+/g, " ").trim();
  assert.ok(flat.includes("Soft stop after 3 NO-GO rounds"),
    "the extractor must see a retired rule wrapped across two literals — the fail-open this closes");
  assert.ok(!wrapped.includes("Soft stop after 3 NO-GO rounds"),
    "…and a RAW scan must NOT see it, or this canary is not reproducing the gap it documents");
});

test("the finite aggregate cadence agrees between every live surface", () => {
  // WHY THIS IS ITS OWN PIN. "the round controller is stated in one shape everywhere" (above) checks
  // each STATES surface IN ISOLATION — carries /root-cause/, lacks a retired spelling — but never
  // that the doc and the hook AGREE on the cadence. That is exactly the gap the KO16 reconciliation
  // could have shipped through: a circular § Gate beside a still-linear hook, each individually
  // fine, silently handing the agent two different walls. This binds the agreement itself.
  // printed(), because the hook is concatenated template literals and a token wrapping a seam is not
  // a source substring — the reflow-blind fail-open its sibling two tests up documents.
  const w = read("core/WORKFLOW.md");
  const hook = printed("hooks/guard-gate-ladder.mjs");
  // Derive the controller ¶ from the doc rather than re-listing it here — a hand-listed copy would
  // be the third mirror this file exists to delete. `[\s\S]*?` stops at the first sentence end so
  // the capture is the cadence body, not the zoom-out/KISS tail that follows it.
  const ctrl = /\*\*Round\/root-cause controller[\s\S]*?dominant defect source\.\*\*/.exec(w)?.[0] ?? "";
  assert.ok(ctrl, "the controller ¶ must be findable in core/WORKFLOW.md — re-point this test");
  // The circular cadence as CONCEPTS, hand-maintained for the SAME reason the sibling one-shape
  // lists are (a tree-derived list goes vacuous the moment a surface drops the rule). Each must
  // appear in the doc AND in what the hook prints, or the two hand the agent divergent cadences.
  const FINITE_CADENCE = [
    /R1 (?:permits|may dispatch) one bounded batch unless (?:(?:it|its mechanism|the mechanism) )?repeated/i,
    /harm-bearing R2 and repeated R1 require/i,
    /R3 tests (?:that|the) consolidated correction/i,
    /R4(?:,| is| closes)? the final (?:aggregate )?(?:GO\/STOP )?bookend/i,
    /no R5/i,
    /refr(?:ee|o)ze[^.]{0,80}(?:grants nothing|grants no batch|never grants a batch)/i,
  ];
  // PROTOCOLS.md restates the cadence in the reference layer, so it is a STATING surface and is
  // pinned with the rest — a co-edit of one surface and its own literal pin must not pass while
  // the surfaces disagree.
  const protocols = read("skills/orchestrate/PROTOCOLS.md").replace(/\s+/g, " ");
  // SKILL.md restates the same cadence in its step 5, so it joins the agreement loop with the
  // same four concept tokens — the changeset's own stated reason for pinning PROTOCOLS applies
  // to it verbatim (a literal-phrase pin proves a spelling, never the agreement).
  const skill = read("skills/orchestrate/SKILL.md").replace(/\s+/g, " ");
  for (const tok of FINITE_CADENCE) {
    assert.match(ctrl, tok, `core/WORKFLOW.md § Gate must state the finite cadence token ${tok}`);
    assert.match(hook, tok, `the hook must PRINT the same finite cadence token ${tok}`);
  }
  for (const tok of FINITE_CADENCE.slice(0, 5)) {
    assert.match(protocols, tok, `PROTOCOLS.md restates the cadence, so it must carry the token ${tok}`);
    assert.match(skill, tok, `SKILL.md restates the cadence, so it must carry the token ${tok}`);
  }
  // CHIP_BRIEF states one cadence COMPONENT — the root-exit binding of a dispatch — and its pin
  // once reinforced the wrong rule ("the R3 root-exit ID"): a brief-writer composing an R1
  // root-kind repair brief omitted the field and met a deny text describing a state they were not
  // in. Both surfaces must agree the binding is ROOT-KIND-keyed, any round — never R3-keyed.
  const chipBrief = read("skills/orchestrate/CHIP_BRIEF.md").replace(/\s+/g, " ");
  const denyTexts = raw("hooks/guard-brief-rung.mjs").replace(/\s+/g, " ");
  for (const [rel, t] of [["skills/orchestrate/CHIP_BRIEF.md", chipBrief], ["hooks/guard-brief-rung.mjs", denyTexts]]) {
    assert.match(t, /root[- ]kind dispatch/i, `${rel} must key the root-exit binding to the DISPATCH KIND`);
    assert.doesNotMatch(t, /R3 root-exit ID|post-R3 root_exit/i, `${rel} still keys the root-exit binding to R3`);
  }
  // The any-round terminal rules joined the STATED cadence at R3: they were mechanism-only
  // (T4/T5) and their absence produced a doctrine deadlock a panel executed — a PM with a clean
  // R1 panel read "R4 always runs" with no license to close GO, chasing redundant panels or
  // wedging the ladder. WORKFLOW and the decision-time hook state both; the early-root trigger
  // set carries BOTH its triggers on every surface that names it.
  assert.match(ctrl, /Critical\/fail-open harm may STOP at any round; zero accepted harm may GO/,
    "WORKFLOW states both any-round terminal rules");
  assert.match(hook, /closes GO at ANY round/, "the hook prints GO-at-any-round");
  assert.match(hook, /Critical\/fail-open harm STOPS at any round/i, "the hook prints the STOP carve-out");
  for (const [rel, t] of [["core/WORKFLOW.md", ctrl], ["hooks/guard-gate-ladder.mjs", hook],
    ["skills/orchestrate/SKILL.md", skill]]) {
    assert.match(t, /(?:mechanism repeated|repeated mechanism)/,
      `${rel} keeps the declared repeated-mechanism trigger for an early root`);
  }
  // The <n> definition survived only on the hook after WORKFLOW's parenthetical retired; it now
  // defines the aggregate ROUND, and the retired verdict-count meaning must be GONE — a PM
  // numbering rounds by verdicts reads a first 4-seat panel as the terminal bookend.
  assert.match(hook, /<n> is the aggregate ROUND/, "the hook defines <n> as the ROUND");
  assert.match(hook, /seat verdicts are inputs to a round, never rounds/, "…and severs the verdict-count reading");
  assert.doesNotMatch(hook, /the number of reviewer verdicts dispositioned/,
    "the retired verdict-count definition of <n> must not survive anywhere in the printed contract");
  // The retired LINEAR ladder must be GONE from BOTH — a reader/agent meets whichever they get, and
  // both shipping is worse than either. These are the shapes THIS chip retired.
  const RETIRED = [/Rounds 1[–-]3 are ordinary/i, /Rounds 4[–-]6/i, /two-cycle window/i, /process audit on (?:the|those) exact bytes/i];
  for (const dead of RETIRED) {
    assert.doesNotMatch(ctrl, dead, `core/WORKFLOW.md still states the retired linear ladder ${dead}`);
    assert.doesNotMatch(hook, dead, `the hook still prints the retired linear ladder ${dead}`);
  }
  // Canary: an absence check is decoration unless its regex can actually match the thing it forbids.
  // Prove each against the exact retired spelling, so a regex that silently never matches (the
  // fail-open) is caught HERE instead of passing the absence checks above for free.
  const RETIRED_SAMPLE = "Rounds 1–3 are ordinary; Rounds 4–6 require its exit packet; a process audit on the exact bytes buys a two-cycle window.";
  for (const dead of RETIRED) {
    assert.match(RETIRED_SAMPLE, dead, `the retired-ladder regex ${dead} must match the spelling it forbids, or it is a dead absence pin`);
  }
});

test("every surface that APPLIES rule #1 states all three targets, not a pointer", () => {
  // The three-target pin previously covered FOUNDATIONS/WORKFLOW/REVIEW while the test claimed
  // "every surface that applies it". Three more apply it. This gap was not theoretical: to fit a
  // 500-word cap the Claude-lane seat had been reduced to a pointer, and all three panel seats
  // reported the harness injecting the SUPERSEDED one-target form — so a seat that did not follow
  // the pointer had exactly one available definition of harm and it was the regression.
  for (const surface of ["agents/cold-reviewer.md",
                         "templates/codex-cold-reviewer.toml.tmpl",
                         "skills/orchestrate/RUNG_ZERO.md"]) {
    const t = read(surface);
    assert.match(t, /Owner\/user/, `${surface} must name harm target 1`);
    assert.match(t, /usability of the product|product's usability/i, `${surface} must name harm target 2`);
    assert.match(t, /FUNCTIONALITY of the code|code's FUNCTIONALITY/i,
      `${surface} must name target 3 — the one the narrow form drops, and the one that keeps crashes blocking`);
  }
  // A NOTE is RECORDED. Compression once cut that word here to save four words against the cap,
  // leaving "dropping is free" on the one surface that runs before any gate record exists —
  // where a dropped finding is deleted, not noted, and nobody downstream can tell the difference.
  assert.match(read("skills/orchestrate/RUNG_ZERO.md"), /\*\*recorded\*\*, never dropped/);
});

test("WORKFLOW describes the gate-ladder sensor as it ACTUALLY behaves since v2.1", () => {
  const w = read("core/WORKFLOW.md");
  // Two claims that were stale: the exempt tier, and "Claude lane only".
  assert.match(w, /including a tiered `exempt`, whose tier it deliberately does \*\*not\*\* honour/);
  assert.match(w, /Since kit v2\.1 it registers in \*\*both\*\* lanes/);
  assert.match(w, /the Codex-lane registration is inert until a human grants hook trust/);
  assert.doesNotMatch(w, /Claude lane only\./,
    "the sensor has registered in both lanes since v2.1 — this claim shipped stale for one release");
});

test("the pre-fold sweep is stated as a CEREMONY, never as a proof", () => {
  const w = read("core/WORKFLOW.md");
  assert.match(w, /Amending a `CLASS: BINDING` document owes a dependency sweep before the edit is folded/);
  // The half that keeps a sweep report from being read as a clear.
  assert.match(w, /It is a ceremony, not a proof: the sweep's file list is chosen by whoever runs it, so a report closes nothing on its own/);
  // The skill it names must exist in BOTH lanes, or the instruction dead-ends.
  assert.match(w, /`\/sweep`/);
  for (const p of ["skills/sweep/SKILL.md", "skill-shims/claude/sweep.md", "skill-shims/codex/sweep.md"]) {
    assert.ok(existsSync(path.join(ROOT, p)), `${p} must exist or /sweep dead-ends`);
  }
});

// ---------------------------------------------------------------- REVIEW

test("REVIEW bounds a code-mode cross-family run by TRANSPORT, not by assembly limits", () => {
  const r = read("core/REVIEW.md");
  assert.match(r, /those are assembly limits, not an ingestion budget/);
  assert.match(r, /an ESCAPE bounded by the transport's inline envelope or an approved slice plan/);
  // The substitution path is where this is most often forgotten.
  assert.match(r, /A design-mode lens substituting into a CODE seat is bounded by transport/);
  assert.match(r, /never an unqualified swap/);
});

test("REVIEW names contract OMISSION as the residual only the free adversary defends against", () => {
  const r = read("core/REVIEW.md");
  assert.match(r, /The residual only the free adversary defends against is contract OMISSION/);
  // The argument, not just the label: every other seat is pointed at something that EXISTS.
  assert.match(r, /Every other seat is pointed at something that EXISTS/);
  assert.match(r, /A clause the contract never wrote has no line to review, no spelling to match and no finding to fold/);
  // …which is WHY the free adversary owns no dimension. Without this the two facts look unrelated.
  assert.match(r, /owning one would point it at something that exists/);
});

test("REVIEW's single-reviewer seat keeps the cross-family default and names the authorized availability exception", () => {
  const r = read("core/REVIEW.md");
  assert.match(r, /that seat is CROSS-FAMILY by default/);
  assert.match(r, /the escape is unavailable on any `core\/` file except the recorded required-review availability route below/);
  // The named gap — an accepted weakness must never read as a cleared one.
  assert.match(r, /"T1 passed" must never be read as "T1 was decorrelated"/);
});

test("required Claude-seat availability routes Gemini then cold Astra without false coverage", () => {
  const r = read("core/REVIEW.md");
  const g = read("core/GATES.md");
  const w = read("core/WORKFLOW.md");
  const b = read("templates/BINDINGS.md.tmpl");
  for (const phrase of ["Capacity, outage, or unavailable supported runtime is **no", "supported Gemini only when its verified binding and transport cover them all, otherwise fresh cold", "Never wait for reset, re-ask Owner, relax version/size/slice/tool/identity/permission controls", "Free input is the actual change plus contract mechanisms, criteria and invariants", "Astra on a Codex build is **same-family-only**", "do not duplicate a running/completed seat or repeat it"])
    assert.ok(r.includes(phrase), `REVIEW retains ${phrase}`);
  assert.match(g, /when Claude is exhausted, apply `core\/REVIEW\.md`'s required-review.*supported full-coverage Gemini first, otherwise cold Astra/s);
  assert.match(w, /Unavailable: no verdict; use REVIEW fallback/);
  assert.match(w, /Cross-family except REVIEW fallback/, "core-doc branch names the authorized exception");
  assert.match(r, /outside the recorded availability route, dropping below the tier's cross-family mandate/, "family floor keeps its default outside the route");
  assert.match(r, /if no different family can be seated, the recorded availability route governs/, "T3 branch uses the standing route");
  assert.doesNotMatch(r, /cross-family mandate .* is a floor breach, escalated to the Owner|if no different family can be seated the artifact is \*\*not gradable at T3\*\* → escalate to the Owner/s,
    "no unconditional family-floor Owner reask remains");
  assert.match(b, /For a seat concretely bound to \*\*Claude\*\*/, "binding scopes fallback to Claude-bound seats");
  assert.match(b, /wording approval under recorded authority/, "generated bindings honor delegated Principal wording approval");
  const protocols = read("skills/orchestrate/PROTOCOLS.md");
  assert.match(protocols, /a verbatim edit requires reviewed scoped replacement, or force only when every differing file may be replaced/);
  assert.doesNotMatch(protocols, /Verbatim-\s*file edits make a forced re-install mandatory/,
    "upgrade protocol does not contradict scoped reconciliation");
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-availability-"));
  try {
    assert.equal(spawnSync("git", ["init", "-q", dir]).status, 0);
    const args = [path.join(ROOT, "bin", "init.mjs"), "--target", dir, "--repo-name", "adopter", "--skip-codex-prompt", "--skip-codex-lane"];
    assert.equal(spawnSync(process.execPath, args, { encoding: "utf8" }).status, 0);
    assert.match(readFileSync(path.join(dir, "core", "REVIEW.md"), "utf8"), /Required-review availability route/);
    assert.match(readFileSync(path.join(dir, "core", "GATES.md"), "utf8"), /Availability route/);
    const base = "060a055f695fa0523d88e56f735fa0256f5d1109";
    const mechanisms = [
      ["core/REVIEW.md", "core/REVIEW.md"],
      ["core/GATES.md", "core/GATES.md"],
      ["core/WORKFLOW.md", "core/WORKFLOW.md"],
      ["skills/orchestrate/SKILL.md", ".agents/skills/orchestrate/SKILL.md"],
      ["skills/orchestrate/PROTOCOLS.md", ".agents/skills/orchestrate/PROTOCOLS.md"],
      ["skills/architect-build/ROUTING.md", ".agents/skills/architect-build/ROUTING.md"],
    ];
    for (const [source, installed] of mechanisms) {
      const old = spawnSync("git", ["show", `${base}:${source}`], { cwd: ROOT, encoding: null });
      assert.equal(old.status, 0, `frozen availability base exists for ${source}`);
      writeFileSync(path.join(dir, installed), old.stdout);
    }
    const local = path.join(dir, "core", "BINDINGS.md");
    const localFacts = "# local binding\nPM model: sol\nPM effort: high\nAstra model: astra\nAstra effort: xhigh\nTransport: claude companion\nCore documents: Owner sign-off\n";
    writeFileSync(local, localFacts);
    const stale = spawnSync(process.execPath, args, { encoding: "utf8" });
    assert.equal(stale.status, 1, "ordinary upgrade rerun fails on stale mechanism bytes");
    assert.match(stale.stderr, /KEPT BUT STALE/, "ordinary upgrade names the stale keep");
    for (const [source, installed] of mechanisms) {
      const target = path.join(dir, installed);
      assert.notEqual(readFileSync(target).equals(readFileSync(path.join(ROOT, source))), true,
        `ordinary upgrade retains stale ${installed}`);
      copyFileSync(path.join(ROOT, source), target);
      assert.equal(readFileSync(target).equals(readFileSync(path.join(ROOT, source))), true,
        `scoped update installs accepted ${installed} bytes`);
    }
    writeFileSync(local, `${localFacts.replace("Owner sign-off", "wording approval under recorded authority")}\n## Required-review availability binding\nreviewed local route\n`);
    for (const fact of ["PM model: sol", "PM effort: high", "Astra model: astra", "Astra effort: xhigh", "Transport: claude companion"])
      assert.match(readFileSync(local, "utf8"), new RegExp(fact), `scoped reconciliation preserves ${fact}`);
    assert.match(readFileSync(local, "utf8"), /Required-review availability binding/, "scoped reconciliation adds availability binding");
    assert.match(readFileSync(local, "utf8"), /wording approval under recorded authority/, "scoped reconciliation updates delegated wording authority");
    assert.doesNotMatch(readFileSync(local, "utf8"), /Owner sign-off/, "scoped reconciliation removes stale Owner-only shorthand");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("REVIEW's packet rules survive the two ways they are usually broken", () => {
  const r = read("core/REVIEW.md");
  assert.match(r, /A filename blocklist is not exclusion; only packet CONTENTS are/);
  assert.match(r, /The packet MUST carry every new or changed file in full/);
  // The counter-intuitive one, and the reason it is stated at all.
  assert.match(r, /Do not answer a leak risk by taking the seat's tools away/);
  assert.match(r, /trades a bounded leak for an unbounded blind spot/);
  assert.match(r, /No unproven universals/);
});

// ---------------------------------------------------------------- the retired-adjudication lesson

test("the retired commit-time adjudication control is recorded as DO NOT REBUILD, with its reason", () => {
  const g = read("core/GATES.md");
  assert.match(g, /Retired before shipping: commit-time gate-adjudication records/);
  assert.match(g, /Round counting is a \*\*conversation\*\* fact, not a \*\*tree\*\* fact/);
  // The measured result is what makes this a finding rather than an opinion.
  assert.match(g, /8 consecutive code commits, all accepted, 1 permit in history, zero dispositions recorded/);
  // The generalisation that bounds what the kit's own commit floor may claim.
  assert.match(g, /A commit-time hook is a tripwire for \*forgetting\*, never a boundary/);
  // …and it must connect to the mechanism that superseded the retired control, or the two drift
  // apart. The old anchor was WORKFLOW's "`<n>` … no hook infers it" parenthetical; the aggregate
  // controller retired that claim's premise (recorded rounds ARE walled), so the lesson now cites
  // the record-not-infer boundary directly and WORKFLOW pins the surviving half: automation checks
  // shape, never semantics.
  assert.match(g, /This is why no hook INFERS rounds/);
  assert.match(g, /never deriving a round from the tree/);
  assert.match(read("core/WORKFLOW.md"),
    /automation checks shape and surfaces candidates, never semantic sameness/);
});

test("the shipped gate runner's DEFAULT effort agrees with the matrix it serves", () => {
  // A runner whose default contradicts the doctrine it serves is the sharpest form of a doc lie:
  // an adopter who simply runs it gates at the RARE-cell effort believing they are at the norm.
  // This shipped `xhigh` while the matrix names `high` as standing effort — caught by being bitten
  // (this kit's own release gate was launched on the default and had to be relaunched).
  //
  // Scoped to the ASSIGNMENT, not to the file: `xhigh` legitimately appears in this script's own
  // documentation of the rare cell, so a whole-file grep would prove a spelling, not the default.
  const sh = raw("scripts/codex-gate.sh");
  const assign = /^MODEL=""; EFFORT="([a-z]+)"/m.exec(sh);
  assert.ok(assign, "the runner still declares its seat default in one place");
  assert.equal(assign[1], "high", "standing effort per core/GATES.md § Model · effort matrix");

  // …and inheriting a seat must be VISIBLE, because the same matrix says to bind -m/-e explicitly.
  assert.match(sh, /MODEL_SET=1/);
  assert.match(sh, /EFFORT_SET=1/);
  assert.match(sh, /seat NOT fully bound on the command line/);
  // Behavioural proof was executed by hand BOTH ways (unbound ⇒ effort=high + the NOTE; bound ⇒ no
  // NOTE) and is recorded in the PR. It is not re-run here because reaching that line spends a real
  // model call — stating the limit rather than implying this test covers it.
});

test("the Gemini runner's CODE-MODE refusal steers a Claude-built change to the STANDING Codex seat, not the exception tier", () => {
  // scripts/cold-review-gemini.sh prints a quoted heredoc naming the Codex command to run instead. It
  // recommended `-e xhigh` — the rare irreversible/money/auth cell — while codex-gate.sh's own default
  // and core/GATES.md name `high` as standing effort. Executed, not grepped: the refusal is what an
  // operator actually reads, and a quoted heredoc prints its lines literally.
  const cwd = mkdtempSync(path.join(os.tmpdir(), "kit-gemini-codemode-"));
  try {
    const env = { ...process.env }; delete env.GEMINI_ALLOW_CODE_MODE;
    const r = spawnSync("bash", [path.join(ROOT, "scripts", "cold-review-gemini.sh")], { cwd, env, encoding: "utf8" });
    assert.notEqual(r.status, 0, "code mode without the sanction refuses");
    assert.match(r.stderr, /CODE MODE is reserved/, "…through the refusal this test is about");
    const line = r.stderr.split("\n").find((l) => /codex-gate\.sh -o OUT/.test(l));
    assert.ok(line, "the refusal still names the Codex command");
    const [, effort] = /^MODEL=""; EFFORT="([a-z]+)"/m.exec(raw("scripts/codex-gate.sh"));
    // v2.48.0: the runner's default model is read from the one model source.
    const model = JSON.parse(raw("scripts/kit-models.json")).current.codex.standard;
    const flags = /-m (\S+) -e (\S+)/.exec(line);
    assert.ok(flags, "the recommended command binds -m and -e explicitly, as the matrix requires");
    assert.equal(flags[2], effort, `the recommended effort is the runner's standing effort (${effort}), not an exception tier`);
    assert.equal(flags[1], model, "…and the recommended model is the runner's own default seat");
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- coverage honesty, the kit's own shape

test("CHARACTERIZATION: the kit's governed-file census reads the FILESYSTEM, so it sees untracked files", () => {
  // WHY THIS TEST EXISTS, and why it is a characterization rather than a fix.
  //
  // The repo this method came from had a real defect here: its census enumerated with `git
  // ls-files`, i.e. TRACKED files only, so a file being ADDED was invisible to every run during its
  // own build — a checker that reported "0 problems" on a tree whose new file was the problem.
  //
  // The kit does NOT have that defect: `governedFiles()` walks the filesystem. Porting the census
  // fix would therefore be porting a remedy for a defect this kit never had. What IS worth having
  // is a PIN: today's immunity is an accident of implementation, and a future refactor to `git
  // ls-files` would reintroduce the defect silently. This test makes that refactor loud.
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-census-"));
  try {
    mkdirSync(path.join(dir, "skills", "brand-new"), { recursive: true });
    writeFileSync(path.join(dir, "skills", "brand-new", "SKILL.md"), "---\nname: x\n---\nbody");
    // No `git init`, no `git add` — this file is untracked by construction, which is exactly the
    // state a file is in while the changeset that introduces it is being checked.
    const { files } = governedFiles("skills", { root: dir });
    assert.ok(files.includes("skills/brand-new/SKILL.md"),
      "an UNTRACKED governed file must be inside the denominator — a census that misses it clears its own build");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- v2.6.0 claim honesty

test("PORTABILITY states EXACTLY what each of the Owner's three requests got, and cannot over-claim in either direction", () => {
  // WHY A PIN. v2.6.0 ships doctrine for three things the Owner asked for and a mechanism for
  // almost none of them. A reader who meets "the sensor was extended" without the breakdown infers
  // the complaint was mechanized.
  //
  // ⚠ AND WHY THIS PIN IS SHAPED THE WAY IT IS. Its first version pinned the sentence "NONE of those
  // three gets a mechanical check", which was FALSE — the size-mismatch check had been testing a
  // narrow case of succinctness since v1.3, and this same file says so four paragraphs earlier. The
  // pin hardened the falsehood. So this version pins
  // BOTH directions: the claim may not shrink (a check that exists must stay named) and it may not
  // grow (a check that does not exist must not appear). A disclosure can over-claim its own modesty.
  const p = read("PORTABILITY.md");
  // The one check that DOES exist must be named, with the condition that bounds it — an unbounded
  // "succinctness is checked" would be the opposite over-claim.
  assert.match(p, /the size-mismatch check — it fires \*\*only\*\* when the Owner asked a question of 12 words or fewer/,
    "the ONE existing check is named, with the condition under which it fires");
  // The two that do NOT exist must stay marked as absent.
  assert.match(p, /\| avoid walls of text \| \*\*none\*\* \|/, "walls of text: no mechanism, stated");
  assert.match(p, /\| use bullet points and tables \| \*\*none\*\* \|/, "bullets and tables: no mechanism, stated");
  assert.match(p, /So one of the three has a narrow check and two have nothing — and this release adds no check at\s+all\./,
    "…and the summary states BOTH the split and that this release adds nothing to it");
  // The release ships doctrine and no mechanism. That is the fact most likely to be quietly rounded
  // up later into "the sensor was extended", which is what the whole disclosure exists to prevent.
  // Copied from the source, not from memory: writing a needle from recollection has produced four
  // false alarms in this file's history — wrong article, wrong asterisk placement, a curly
  // apostrophe. Pin the load-bearing GENERALISATION, which is the sentence a later editor would
  // most want to drop, rather than the narrative around it.
  assert.match(p, /check was\s+built, reviewed, and withdrawn/,
    "…records that a check was built and dropped, so 'unbuilt' cannot be read as 'never attempted'");
  assert.match(p, /A predicate over an\s+unbounded input space cannot be completed by widening/,
    "…and states WHY, in the form a successor can act on");
  // Rule 8 must stay a FOURTH thing, or "one of three" reads as "the release did nothing".
  assert.match(p, /came out of the same feedback but is a fourth\s+thing/,
    "rule 8 is named as a fourth thing, not as one of the three");
  // THE RETRACTION ITSELF IS PINNED. The false sentence must not return, and the record of why it
  // was false must not be quietly dropped — a correction deleted is a correction that never happened.
  assert.doesNotMatch(p, /NONE of those three gets a mechanical check/,
    "the false categorical must not return");
  assert.match(p, /A disclosure can over-claim its own modesty, and that is still an\s+over-claim/,
    "the retraction stays in the file, with its reason");
  // CROSS-SURFACE. The false categorical was written on THREE surfaces and corrected on one at a
  // time; a pin on a single file passes while the other two still ship it. This is the mirror of the
  // kit's own cross-surface retraction rule: a correction that lands on one surface and not its
  // mirrors leaves the old claim shipping.
  for (const [file, text] of [["README.md", read("README.md")], ["hooks/guard-owner-comms.mjs", read("hooks/guard-owner-comms.mjs")]]) {
    assert.doesNotMatch(text, /none of the three gets a mechanical check/i,
      `${file} must not carry the retracted categorical`);
    assert.doesNotMatch(text, /All three (?:are|get) doctrine only/i,
      `${file} must not carry its second half either`);
  }
  // …and the canary: the patterns must still bite, or the two assertions above are decoration.
  for (const decoy of ["none of the three gets a mechanical check", "All three are doctrine only"]) {
    assert.ok(/none of the three gets a mechanical check/i.test(decoy) || /All three (?:are|get) doctrine only/i.test(decoy),
      "the retraction patterns still match their own retracted spelling");
  }

  // Hedges in the other direction stay barred.
  for (const hedge of [/sensor (?:now )?covers (?:the |all )?(?:wall|brevity)/i, /partially mechanized/i]) {
    assert.doesNotMatch(p, hedge, `the disclosure must not be hedged by "${hedge}"`);
  }
});

// ---------------------------------------------------------------- the blinded seat

// MEASURED IN THIS REPO, 2026-08-12, on codex-cli 0.147.0-alpha.6.5, one variable changed:
//   with `--disable code_mode_host` the seat answered CANNOT-READ (router: `error=code-mode host
//   is disabled`) and the process EXITED 0; without it, same prompt/model/repo/sandbox, it quoted
//   the requested line byte-for-byte. `codex features list` reports code_mode_host stable+default-on.
// The flag is therefore a FAIL-OPEN: the payload still reaches the seat over the prompt, so a
// blinded gate seat returns a fluent, on-topic, severity-ranked verdict resting on nothing it
// could check, and nothing in the exit code distinguishes it from a healthy gate.

test("no shipped runner disables the seat's file access", () => {
  // Pin the ABSENCE in the runners and the PROHIBITION in the doc — never the absence alone. An
  // absence pin passes just as well against a file someone deleted, and it cannot say WHY.
  //
  // Zero occurrences, not "no --disable pairing": the spelling is short enough that a partial
  // pattern would let a reformatted re-add (a variable, a line continuation, an array element)
  // slip through. core/GATES.md states the same check as `grep -n code_mode_host <runner>` must
  // return nothing, so this is that documented check's mechanical twin.
  for (const runner of ["scripts/codex-gate.sh", "scripts/sweep.mjs"]) {
    assert.doesNotMatch(raw(runner), /code_mode_host/,
      `${runner} must not disable code mode — it blinds the seat and still exits 0`);
  }

  // …and the canary, because the two assertions above are decoration if the pattern cannot bite.
  // This is the exact text that shipped at e782f15, in both of its shipped spellings (shell argv
  // and the JS array element in sweep.mjs).
  for (const decoy of [
    'codex exec -s read-only --disable code_mode_host -m "$MODEL"',
    '"-s", "read-only", "-C", repoAbs, "--disable", "code_mode_host"',
  ]) {
    assert.match(decoy, /code_mode_host/, "the absence pattern still matches its own removed spelling");
  }
});

test("GATES states the flag as a PROHIBITION with its measurement, not as defensive insurance", () => {
  const g = read("core/GATES.md");

  // The canonical invocation is the line a reader PASTES — the exposed operator is the careful one
  // who follows the documented hand-run instead of the tooling. Pin the block itself, not the prose
  // around it: an edit could correct every rationale below and leave the paste line blinding.
  assert.match(g, /codex exec -s read-only -m <model> -c model_reasoning_effort=<effort>/,
    "the copy-paste invocation must not carry the flag");
  assert.doesNotMatch(g, /codex exec -s read-only --disable code_mode_host/,
    "…and the blinding form must not survive anywhere in the doc as a pasteable line");

  // The instruction must be a prohibition. "keep it (defensive)" is the exact compressed form that
  // shipped, and it is what made a correctly-verified 0.144 finding into a live defect.
  assert.doesNotMatch(g, /keep it \(defensive\)/i, "the retracted instruction must not still ship");
  assert.doesNotMatch(g, /Keep (?:it )?as (?:cheap )?cross-version insurance/i,
    "…nor its second spelling in Gotchas — a correction on one surface only leaves the other shipping");
  assert.match(g, /DO NOT PASS IT/);

  // The MEASUREMENT is load-bearing: without the version and the exit code this reads as taste.
  assert.match(g, /0\.147\.0-alpha\.6\.5/, "the version the measurement was taken on");
  assert.match(g, /still exited 0/, "the fail-open, which is the whole reason it went unnoticed");

  // ⚠ THE GENERAL RULE LIVES IN WORKFLOW, AND GATES MUST NOT MIRROR IT.
  // GATES.md declares itself CLASS: REFERENCE — "missing a section here costs you an invocation
  // detail, never a rule" — with a single enumerated exception. A rule shipped here would be an
  // unlisted second exception, i.e. the file contradicting its own class declaration. And a COPY is
  // a second thing to keep in step: the mirror class is what the previous release spent most of its
  // findings on. So this asserts BOTH halves — the rule is in WORKFLOW, and GATES points rather
  // than restates. Either half alone passes on the broken arrangement.
  const w = read("core/WORKFLOW.md");
  assert.match(w, /RE-VERIFY A VERSION-SPECIFIC FLAG BEFORE RELYING ON IT, NOT ONLY BEFORE DROPPING IT/i,
    "the RULE belongs in core/WORKFLOW.md § Gate, which is BINDING");
  assert.doesNotMatch(g, /re-verify a version-specific flag before RELYING on it/i,
    "core/GATES.md must POINT at the rule, never carry a copy of it — a copy is a new mirror");
  assert.match(g, /is `core\/WORKFLOW\.md` § Gate\. It is a RULE, not an invocation detail/,
    "…and the pointer must say WHY it is not here, or a later editor helpfully copies it back");

  // The rule has to state the asymmetry, or it is the same one-directional clause it replaces.
  assert.match(w, /never fires, because nobody drops a flag they were told to keep/i);
  // …and carry the fact that makes it more than taste: the original verification was CORRECT.
  assert.match(w, /CORRECT WHEN MADE/i);

  // ⚠ THE GENERAL FORM, landed beside the dependency sweep because that is where it bit. A control
  // that cannot reach its target reports "nothing found", which is shaped exactly like "all clear".
  // Pinned in WORKFLOW because it is a rule about controls, not an invocation detail.
  assert.match(w, /A BLIND VERIFICATION TOOL RETURNS SUCCESS/);
  assert.match(w, /Prove the tool can see before you believe what it did not find/i);
  // The instance must travel with it — the sweeper itself was the blind verifier, found inside its
  // own fix. Without the instance the rule reads as a maxim nobody has paid for.
  assert.match(w, /the sweep runner itself was launching its seat with file access disabled/i);

  // A re-add must cost evidence, or the prohibition decays back into "keep it, defensive".
  assert.match(g, /re-add it only with a canary proving the seat can still quote a file it was NOT given/i);
});

test("GATES' traps entry gives the SYMPTOM, the detection, and the caveat that makes detection work", () => {
  const g = read("core/GATES.md");

  // The symptom, stated as the three properties a blinded seat still satisfies — this is the
  // sentence that connects the trap to the sufficiency test.
  assert.match(g, /A BLINDED SEAT EXITS 0, AND ITS VERDICT IS REAL, ON-TOPIC AND SEVERITY-RANKED/);

  // The detection.
  assert.match(g, /ask the seat to quote an exact line of a file \*\*that was not in its payload\*\*|quote an exact line of a file that was not in its payload/i);

  // ⚠ THE CAVEAT IS THE LOAD-BEARING HALF. Without it the detection silently fails: the packet
  // contract carries every changed file IN FULL, so a blinded seat quotes a changeset file from
  // what it was handed and passes the check. A detection method that can be satisfied by the
  // failure it targets is not a control at all — it is the failure wearing the control's uniform.
  assert.match(g, /A file from the changeset does not work/i);

  // The flag can arrive in a runner you copied rather than a command you typed — this is how it
  // reached three call sites here and why the check names the runner, not the invocation.
  assert.match(g, /the flag can hide in a runner you copied rather than a command you typed/i);

  // ⚠ THE CLAIM MUST CARRY ITS EVIDENCE, because this exact sentence shipped as an INFERENCE stated
  // in a measurement's voice and was corrected mid-changeset. A doctrine page asserting that a
  // blinded verdict is indistinguishable, with no citation, is the thing it warns against.
  assert.match(g, /MEASURED 2026-08-12, not inferred/i, "the silence claim must name itself as measured");
  assert.match(g, /n=3 per arm/i, "…with the sample size, because n=1 is not a difference");

  // The finding that defeats the obvious objection ("surely the seat would say something"). Its
  // hedging is accurate — about packet gaps. That is why blindness is invisible from inside.
  assert.match(g, /hedging tracks PACKET completeness, not SOURCE access/i);

  // The bound travels with the claim or the claim over-reaches.
  assert.match(g, /proves the CAPABILITY is gone, not that blinding harms a review with no planted defect/i);

  // ⚠ A RULE WAS REMOVED FROM HERE, DELIBERATELY. An earlier cut of this changeset added an
  // "ask for the receipt" obligation binding reviewers, lanes and orchestrators — a RULE, in a file
  // whose own header declares CLASS: REFERENCE, "never a rule", with one enumerated exception.
  // A cold seat caught it as an invariant FAIL and was right: pre-existing class doctrine outranks
  // a good addition. Relocating it was not available either — core/WORKFLOW.md has 93 bytes of
  // headroom. So it was deleted rather than moved or softened, and this asserts it stays deleted.
  assert.doesNotMatch(g, /owes the receipt on request/i,
    "core/GATES.md is CLASS: REFERENCE — it must not re-acquire a rule binding people");

  // ⚠ THE ANTI-INSTRUCTION. The measured hedging behaviour makes "look for hedging" an actively
  // WRONG reading of this trap, and it is the reading a hurried editor will reach for. Stating the
  // finding is not enough — the wrong conclusion has to be closed off by name.
  assert.match(g, /NEVER WRITE THIS CHECK AS "LOOK FOR HEDGING"/);
  assert.match(g, /it is not the signal/i);

  // A seat can confabulate its METHOD, not only its findings — which retires any control that reads
  // the seat's own account of its work. A self-reported scope line is written just as fluently by a seat that read nothing.
  assert.match(g, /checking the contract directly against the current source/i,
    "the confabulated-process instance, quoted, because the general claim is unbelievable without it");
  assert.match(g, /Check the artifact, never the account/);

  // A detected-blind run is VOID and must be re-run COLD. Resuming inherits the thread, not the
  // eyesight — a warm re-ask of a blinded thread launders the same blindness into a second verdict.
  assert.match(g, /re-run it cold, never `--resume` it|A run detected blind is VOID/i);
});

// ------------------------------------------------- the sufficiency test, and what it cannot reach

test("the sufficiency test demands evidence the payload could NOT have supplied", () => {
  // THE DEFECT THIS FIXES: "real, on-topic, severity-ranked" are exactly the three properties a
  // BLINDED seat still produces from the payload alone. The kit's stated test for a bankable
  // verdict could not discriminate the failure it most needed to catch — and the agy lane's
  // fail-open (exit 0, empty stdout) produces no output to apply the test to at all.
  const g = read("core/GATES.md");
  const sh = read("scripts/codex-gate.sh");

  // ⚠ COUNT, DO NOT MATCH. GATES.md carries the sufficiency test at TWO sites in two spellings
  // (:505's variant had already dropped "severity-ranked"). A single `assert.match` is satisfied by
  // EITHER, so striking one leaves the test green while that surface still ships the old rule —
  // proven by mutation: two separate strikes both passed against a one-match assertion. That is the
  // cross-surface failure this kit names by name, committed inside the pin meant to prevent it.
  const CITES = /cit(?:es|ing) evidence the payload did not contain/gi;
  assert.equal((g.match(CITES) || []).length, 2,
    "BOTH of GATES.md's sufficiency sites must carry it — a one-match pin passes on a half-corrected doc");
  assert.match(sh, CITES, "the runner's own verify comment must carry it too");

  // The discrimination sentence — without it, the new clause reads as one more adjective rather
  // than as the only one of the four that can fail a blinded seat.
  assert.match(g, /only the last discriminates/i);

  // ⚠ THE HONEST BOUNDARY, and it is the half most likely to be dropped as pedantry. The
  // cite-outside test catches BLINDING and does NOT catch FAMILY DEGRADATION: a hijacked
  // Claude-companion review holds real tools, reads real files, and cites evidence outside the
  // payload perfectly. Landing the new test beside the degradation passage without saying so
  // would imply one detector covers both failures. It covers one.
  // Both surfaces asserted separately, for the reason above — and `\*{0,2}` because `read()`
  // collapses whitespace but keeps emphasis markers, so a bolded "not" is not the word "not".
  // (A first cut of this pin matched only the second surface and reported the first as proven.)
  assert.match(g, /does \*{0,2}not\*{0,2} detect a silent\s+degradation to another family/i,
    "the paste-block site must state what the new test does NOT reach");
  assert.match(g, /it cannot discriminate a hijacked run at all/i,
    "…and so must the companion-degradation site, where the confusion actually lands");
});

test("the seat definitions claim a bounded REACH, never a proven INPUT SET", () => {
  // MEASURED: a seat at `tools: []`, proven tool_uses:0 against a paired control, still received
  // the user's MEMORY.md in an auto-injected system-reminder plus a gitStatus block carrying the
  // last five commit SUBJECTS. Re-measured here from this worktree: the injection is
  // WORKTREE-rooted (it reported this branch, not main), so it follows a seat into any checkout.
  const fc = read("agents/frontier-consult.md");
  const cr = read("agents/cold-reviewer.md");

  // The retracted mechanism claim must not still ship. `tools: []` bounds what a seat can REACH;
  // nothing bounds what is PUT IN FRONT OF IT, and reach was never the exposure.
  assert.doesNotMatch(fc, /the packet-only limit is mechanical, not a promise/i,
    "the false mechanism claim must not survive — it is shipped verbatim to every adopter");

  // ⚠ TWO SURFACES AGAIN, and they are read by different people. The DESCRIPTION is what an
  // orchestrator sees when picking a seat; the BODY is what the seat itself is told. A pin that
  // matches either passes on a file where only one was corrected — proven by mutation, where
  // striking the body's clause left this green off the description's copy.
  const desc = /description:[^\n]*/i.exec(raw("agents/frontier-consult.md"))?.[0] ?? "";
  assert.match(desc, /cannot REACH beyond the packet/i, "the seat's description states the bound");
  assert.match(desc, /never a proven INPUT SET/i, "…and states what it is NOT");
  assert.match(fc, /bounds your REACH, not your INPUTS/i, "the body tells the seat the same thing");

  // Both seats must ASK. A seat that cannot enumerate its own inputs must at least be asked to
  // log them — two harnesses gave two different answers to this one question, which is the only
  // reason they were distinguishable at all.
  for (const [where, text] of [["frontier-consult", fc], ["cold-reviewer", cr]]) {
    assert.match(text, /I cannot distinguish pre-loaded content from my prompt/i,
      `${where} must name the "I cannot tell" answer as acceptable — an unaskable seat is unmeasurable`);
    assert.match(text, /no exposure/i,
      `${where} must give an explicit empty answer, or silence reads as a clean report`);
  }

  // Report a LOG, not a JUDGMENT. "Were you independent?" asks a seat to certify something it
  // cannot observe; "name what reached you" asks for something it can.
  assert.match(fc, /log|disclose/i);

  // ⚠ THE MIRROR SURFACE, and a claim-sweep found it where a filename-sweep would not. README
  // described the same cage as a "harness-enforced packet-only cage" — the identical overclaim in
  // the file an adopter reads FIRST. Correcting the seat and leaving the README is how a retracted
  // claim keeps shipping; this kit has a named rule about exactly that.
  const rm = read("README.md");
  assert.doesNotMatch(rm, /harness-enforced\s+packet-only cage/i,
    "README must not still describe the reach cage as a packet-only guarantee");
  assert.match(rm, /cage on\s+what the seat can \*\*REACH\*\*/i, "…it states what the cage actually bounds");
  assert.match(rm, /never a proven input set/i, "…and what it does not");

  // ⚠ A FOURTH SURFACE, which a dependency sweep surfaced and a grep for the phrase had missed.
  // PORTABILITY carried the identical formula — "…so 'judge only the packet' is mechanical, not a
  // promise" — inside a section whose own subject is honesty notes. Four surfaces carried one false
  // mechanism claim; correcting three of them is what leaves it shipping.
  // ⚠ A FIFTH SURFACE, found by a cold seat after four had been corrected — and it was the worst
  // placed of the five: skills/frontier-review/SKILL.md is the file that SEATS the agent, the file
  // frontier-consult.md points every orchestrator to, and a [P] asset installed into every adopter.
  // It said "packet-only is verifiable" — the retracted claim in a stronger form than the four that
  // were fixed. My dependency sweep did not reach it because I did not put it on the file list:
  // a dry-run cannot find what is not on your list. Correcting n−1 surfaces is what leaves a claim
  // shipping, and that sentence is this changeset's own thesis.
  const fr = read("skills/frontier-review/SKILL.md");
  assert.doesNotMatch(fr, /packet-only is verifiable/i,
    "the seating skill must not assert packet-only is verifiable — it is the fifth surface");
  assert.match(fr, /a cage on REACH, \*\*not a packet-only guarantee/i, "…it states what the cage bounds");
  assert.match(fr, /nothing bounds what the harness PRE-LOADS/i, "…and what it does not");

  const p2 = read("PORTABILITY.md");
  assert.doesNotMatch(p2, /"judge only the packet" is mechanical, not a\s*promise/i,
    "PORTABILITY must not still ship the retracted mechanism claim");
  assert.match(p2, /its \*\*REACH\*\* is mechanically bounded rather\s+than merely requested/i,
    "…it states the bound that IS real");
  assert.match(p2, /not a packet-only guarantee/i, "…and denies the one that is not");
});

test("the packet rules bar the one flag that would ship the whole review history", () => {
  // The subject-vs-body discipline CREATES this hole: once findings are deliberately moved out of
  // subjects into bodies, the bodies hold everything a seat must not see — so `git log -p` at
  // packet-build time defeats the control at the last step. Pinned in REVIEW because it is a rule
  // about what a packet may contain, which is REVIEW's subject.
  const r = read("core/REVIEW.md");
  assert.match(r, /A PACKET THAT SHIPS\s+COMMIT BODIES SHIPS THE REVIEW HISTORY/i);
  assert.match(r, /`git diff`, never `git log -p`/,
    "…and it must name the command, or it is an aspiration");
  // The reason has to travel, or a later editor reads it as a style preference and drops it.
  assert.match(r, /the failure mode the subject-vs-body discipline CREATES/i);
});

test("the fail-open family is stated as a COUNT, with the rule left in one place", () => {
  // A rule stated twice is a mirror. The rule lives in WORKFLOW; GATES carries the instances,
  // because four instances on four surfaces in one day is the argument, and the argument is what
  // makes anyone apply the rule to a step they did not think of as a control.
  const g = read("core/GATES.md");
  assert.match(g, /THE FAILURE STATE PRODUCING THE SAME ARTIFACT AS SUCCESS/);
  assert.match(g, /Four instances surfaced in a single day/i);
  // The generalising question is the actionable half — without it this is a war story.
  assert.match(g, /if this had silently failed, would its output be distinguishable from success\?/i);
  // ⚠ ANTI-MIRROR: GATES must carry the instances and POINT at the rule, never restate it.
  assert.match(g, /The governing rule is `core\/WORKFLOW\.md` § Gate/);
  assert.doesNotMatch(g, /A BLIND VERIFICATION TOOL RETURNS SUCCESS/,
    "GATES must not carry a second copy of WORKFLOW's rule");
});

test("the manifest's pre-loaded field is named by the BINDING contract, not only by the seat", () => {
  // A seat emitting a field its contract does not name is a doc/behaviour divergence, and where a
  // doc and a behaviour disagree the doc is what the next reader obeys. Both surfaces or neither.
  for (const [where, text] of [["core/REVIEW.md", read("core/REVIEW.md")],
                               ["agents/cold-reviewer.md", read("agents/cold-reviewer.md")]]) {
    assert.match(text, /role · family · files · pass-type ·\s*(?:\*\*)?pre-loaded/i,
      `${where} must carry the five-field manifest — a contract and a seat that disagree is the divergence class`);
  }
  const r = read("core/REVIEW.md");
  // The empty answer must be MANDATORY, or an omitted field reads as a clean one — which is the
  // same fail-open as an exit code that cannot tell "passed" from "never ran".
  assert.match(r, /`no exposure` must be written explicitly when there is none/i);
  // …and the field must be scoped as a LOG. "Were you independent" asks a seat to certify what it
  // cannot observe; "name what reached you" asks for something it can.
  assert.match(r, /is a LOG, never a certification/i);
  assert.match(r, /DECLARED with its known injections named and never CERTIFIED unframed/i);
});

test("PORTABILITY's honesty-note count matches the notes it lists", () => {
  // Caught while editing the paragraph above: the shipped text said "Three honesty notes" and listed
  // FOUR. Pre-existing and unrelated to the mechanism claim — recorded rather than silently fixed.
  // Pinned as a COUNT derived from the document, not as a literal, so the assertion cannot go stale
  // against a future fifth note the way the prose did.
  const raws = raw("PORTABILITY.md");
  const sec = raws.slice(raws.indexOf("### The `tools: []` cage is a Claude-harness control"));
  const body = sec.slice(0, sec.indexOf("\n### ", 10));
  const stated = /(\w+) honesty notes/.exec(body)?.[1]?.toLowerCase();
  const listed = (body.match(/^- \*\*/gm) || []).length;
  const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  assert.ok(stated, "the section still states how many honesty notes it carries");
  assert.equal(WORDS[stated], listed,
    `PORTABILITY says "${stated} honesty notes" but lists ${listed} — a count that describes nothing`);
});

test("what a seat RETURNS is left alone — only what a verifier ACCEPTS was changed", () => {
  // TWO DIFFERENT CHANGES WEAR THE SAME PHRASE. "severity-ranked" appears in an OUTPUT SPEC (what
  // the seat is told to emit) and in a SUFFICIENCY TEST (what a verifier may bank). Only the
  // second is the defect. The output-spec sites sit close to text this changeset does edit —
  // frontier-consult's is nine lines from the mechanism claim above — so proximity, not analysis,
  // is what would edit them. This asserts they still ship UNCHANGED.
  // ⚠ PIN THE SENTENCE, NOT THE TOKEN. An earlier cut asserted only /severity-ranked/ — a presence
  // check on one hyphenated word — while this comment claimed it asserted unchangedness. A rewrite
  // that gutted the output spec and kept the word would have passed green. A cold seat caught it:
  // "a grep proves a SPELLING, never a claim", committed inside the pin written to prevent it.
  for (const [site, spec] of [
    ["agents/cold-reviewer.md", /`GO` \| `GO-WITH-CHANGES` \| `NO-GO` \| `HOLD`, with severity-ranked findings, each carrying evidence/],
    ["agents/frontier-consult.md", /\*\*Return\*\*: severity-ranked findings, each tied to specific packet content, and ONE recommendation/],
    ["templates/codex-cold-reviewer.toml.tmpl", /GO-WITH-CHANGES, NO-GO, or HOLD with severity-ranked exact file\/line evidence/],
  ]) {
    assert.match(read(site), spec,
      `${site}'s OUTPUT SPEC must survive VERBATIM — it says what a seat RETURNS, not what a verifier ACCEPTS`);
  }
});

// ------------------------------------------- terminal-round-breaker · repair-introduced doc drift
//
// ⚠ THE CLASS THESE TWO PINS CURE, and why they are AGREEMENT pins rather than more presence pins.
// Every other assertion in this file reads ONE surface and checks a clause is there. That shape
// cannot see the defect that recurred across two rounds of the terminal-round-breaker changeset: a
// REPAIR moves a number or adds a proven row in the code, and the prose that states it stays
// behind. Both surfaces are individually well-formed, every existing pin is green, and the reader
// who trusts the contract plans against a controller that does not exist.
//
// So neither pin below hand-lists an expected value. A hand-listed expectation is a THIRD MIRROR —
// one more copy to drift — and it would have to be edited by the same maintainer who just forgot
// to edit the doc, which is the very failure being cured. Both EXTRACT from each surface and
// compare the surfaces to each other.
//
// Both carry canaries, because an extractor that silently stops matching turns an agreement pin
// vacuous-green — the strictly worse failure, since the suite then actively asserts that the
// surfaces agree while reading neither. Each canary proves the pattern BITES the exact spelling it
// targets and does NOT bite a moved one, and each live extraction fails LOUD with a re-point
// instruction rather than defaulting to a value.

const BREAKER_CONTRACT = "docs/journal/terminal_round_breaker_contract.md";
// DERIVED, not hand-listed: a third controller test file must be picked up without editing this
// pin, or the completeness check silently stops covering it.
const CONTROLLER_SUITE = readdirSync(path.join(ROOT, "tests"))
  .filter((name) => /^terminal-round-breaker.*\.test\.mjs$/.test(name))
  .sort().map((name) => path.join("tests", name));

test("the trigger-id cap AGREES between the controller and every contract surface that states it", () => {
  // The executed drift: the controller's envelope bound was raised to admit the panel's own
  // measured shape while § 2's grammar row and § 8's M47 row both went on claiming the old
  // number. Suite green both times — no pin compared the two.
  const CAP_SITES = [
    { label: "the controller's envelope bound", rel: "hooks/repair-dispatch-state.mjs",
      pattern: /event\.trigger_ids\.length <= (\d+)/,
      bites: "event.trigger_ids.length <= 2600 && new Set(event.trigger_ids).size",
      decoy: "event.trigger_ids.length < 2600" },
    { label: "§ 2's child_continuation grammar row", rel: BREAKER_CONTRACT,
      pattern: /cap (\d+) = the /,
      bites: "raw finding ids; cap 2600 = the union bound: a disposition's 1300-id universe",
      decoy: "the trigger cap is 2600 ids" },
    { label: "§ 8's M47 mutation row", rel: BREAKER_CONTRACT,
      pattern: /\*\*M47\*\* the (\d+) trigger cap/,
      bites: "**M47** the 2600 trigger cap — a 101-id exact carry accepts",
      decoy: "**M47** the trigger cap (2600) — a 101-id exact carry accepts" },
  ];
  const found = CAP_SITES.map((site) => {
    // Canary, both directions. Without the first, a pattern that can never match reads as
    // agreement-by-absence; without the second, a pattern loose enough to catch any nearby digit
    // would keep passing after the sentence it pins was rewritten around a different number.
    assert.match(site.bites, site.pattern,
      `${site.label}: the extractor cannot bite its own spelling — this pin is dead, not passing`);
    assert.doesNotMatch(site.decoy, site.pattern,
      `${site.label}: a MOVED spelling must fail LOUD, never silently read some other number`);
    const hit = site.pattern.exec(read(site.rel));
    assert.ok(hit, `${site.label} (${site.rel}): the cap is no longer findable — the spelling `
      + "moved. RE-POINT this pattern; deleting the pin re-arms the drift it exists to catch.");
    return { label: site.label, value: Number(hit[1]) };
  });
  assert.equal(new Set(found.map((site) => site.value)).size, 1,
    `the trigger-id cap DISAGREES across surfaces — ${found.map((site) => `${site.label} = ${site.value}`).join(" · ")}`
    + ". A reader plans against the doc; the ledger enforces the code.");
});

test("every M-row the controller suite asserts is carried in the contract's mutation matrix", () => {
  // The same class, other direction: a repair proves new rows and § 8 — the document whose ONLY
  // job is to say which behaviours are proven — is not extended. Five rows went missing this way
  // in a single round, and a matrix missing its newest rows does not read as incomplete; it reads
  // as the whole proof.
  assert.ok(CONTROLLER_SUITE.length >= 2,
    `expected the controller suite's test files, globbed: ${CONTROLLER_SUITE.join(", ") || "(none)"}`);
  const titles = CONTROLLER_SUITE.flatMap((rel) => {
    const found = [...raw(rel).matchAll(/^test\(\s*"([^"]+)"/gm)].map((hit) => hit[1]);
    // Per-file, not in aggregate: one file's `test(` spelling could move while the other's
    // carried the total past any global floor.
    assert.ok(found.length, `${rel}: no test titles parsed — the test( spelling moved. RE-POINT this.`);
    return found;
  });
  const ids = [...new Set(titles.flatMap((title) =>
    [...title.matchAll(/\bM(\d+)\b/g)].map((hit) => Number(hit[1]))))].sort((a, b) => a - b);
  assert.ok(ids.length >= 20,
    `only ${ids.length} M-ids parsed from ${titles.length} titles — the id spelling moved. RE-POINT this.`);
  // Sliced to the SECTION. A whole-file scan would pass on an id mentioned anywhere — § 8c's prose
  // or § 0's rulings — which is not the same claim as "the matrix carries a row for it".
  const matrix = /## 8 · Mutation matrix[\s\S]*?(?=\n## 8c ·)/.exec(raw(BREAKER_CONTRACT))?.[0] ?? "";
  assert.ok(matrix, "§ 8 must be findable in the contract — RE-POINT this slice");
  // The END boundary needs its own canary: a renamed § 8c would leave the lazy match running to
  // EOF, and the slice would then satisfy every row from any later section. Naming the sections
  // that must lie OUTSIDE it is the check a length heuristic cannot make.
  for (const outside of ["## 8c ·", "## 9 ·"]) {
    assert.ok(!matrix.includes(outside),
      `the § 8 slice ran past its end and swallowed "${outside}" — RE-POINT the slice boundary`);
  }
  const flat = matrix.replace(/\s+/g, " ");
  const row = (id) => new RegExp(`\\*\\*M${id}\\*\\*`).test(flat);
  // Canary: the row test must bite a row that IS there and miss one that is not, or "no rows
  // missing" is a statement about a regex that never fired.
  assert.match("… **M47** the 2600 trigger cap …", /\*\*M47\*\*/,
    "the row pattern cannot bite the matrix's own row spelling — dead pin");
  assert.ok(!row(99999), "the row test must be able to go RED, or the completeness claim is empty");
  const missing = ids.filter((id) => !row(id));
  assert.deepEqual(missing, [],
    `§ 8 is missing rows this suite PROVES: ${missing.map((id) => `M${id}`).join(", ")}`
    + " — the matrix understates the proof while reading as complete");
});

test("§ 3's continuation-admissibility clause AGREES with the code on the HONEST guarantee (budget must SHARE the remainder)", () => {
  // THE THIRD FACE of the terminal-round-breaker doc-drift class, and the one the first two pins
  // could not see. The cap pin caught a NUMBER; the M-row pin caught a MISSING ROW; neither could
  // catch a row that is PRESENT and states the wrong SEMANTICS. § 3 drifted a third way: it once
  // said the remainder disjunct required the successor to "repair" / "actually target" the
  // remainder — a guarantee the shipped controller does NOT make. The code admits any successor
  // whose BUDGET shares a remainder path (the child may then open elsewhere: a fully-reviewed
  // no-op, never a release), and lifts the surface ONLY when a GO child actually opened it. A
  // reader who plans against "must repair to reopen" builds a wall the controller will not hold.
  //
  // So this pin asserts the admissibility clause states the ACTUAL, weaker guarantee: the budget
  // must SHARE the un-lifted remainder. It is scoped to that ONE clause — a whole-§3 scan would
  // pass on the innocent "declared budget binds" sentence two clauses later, the exact pin-the-
  // word-not-the-sentence trap this file is built around. The stop-lookahead ends the slice before
  // that sentence, so "budget" must appear in the ADMISSIBILITY clause itself to satisfy the pin.
  const s3 = read(BREAKER_CONTRACT);
  const clause = /One LIVE continuation per anchor[\s\S]*?(?=A PENDING child's declared budget)/.exec(s3)?.[0] ?? "";
  assert.ok(clause, "the § 3 admissibility clause must be findable — RE-POINT this slice");
  // The slice must END before the pending-budget sentence, or "budget" leaks in from outside the
  // clause and the pin passes for the wrong reason (the reflow-blind sibling trap, path-specific).
  assert.ok(!clause.includes("A PENDING child's declared budget"),
    "the admissibility slice ran past its clause and swallowed the pending-budget sentence — RE-POINT the boundary");
  const SHARES_REMAINDER = /budget[\s\S]*?remainder|remainder[\s\S]*?budget|shares?\s+[\s\S]*?remainder/i;
  // Canary, both directions. Without the first the pattern could be dead (agreement-by-absence);
  // without the second it would keep passing after the clause was rewritten back to the OVERSTATED
  // spelling, which is the precise regression this pin exists to catch.
  assert.match("the new declaration's budget SHARES a path with that remainder", SHARES_REMAINDER,
    "the pattern must bite the TRUED spelling, or this agreement pin is dead");
  assert.doesNotMatch("a successful PARTIAL repair must not lock the rest", SHARES_REMAINDER,
    "the pattern must MISS the overstated spelling, or it cannot catch the drift it names");
  assert.match(clause, SHARES_REMAINDER,
    "§ 3 must state the budget-SHARES-remainder guarantee the code makes — not 'must repair/target', "
    + "which promises a wall the controller does not hold (M43/M54 in § 8 carry the same trued spelling)");
});

test("the terminal contract pins the v3 reader cutover without treating replay as migration", () => {
  const contract = raw(BREAKER_CONTRACT);
  const cutover = /\*\*Policy v3 cutover \(2026-09-17\)\.\*\*[\s\S]*?(?=\n## |\n\n## |$)/.exec(contract)?.[0] ?? "";
  assert.ok(cutover, "the v3 cutover clause must be present in the terminal contract");
  assert.match(cutover, /absent historical version,\s*explicit v2, and explicit v3 only/,
    "the closed v3 envelope preserves only absent/v2 history");
  assert.match(cutover, /frozen `060a055f` v2 reader must reject a valid-hash v3 row/,
    "the old-reader proof is fail-closed before usable authority");
  assert.match(cutover, /Replay never rewrites, filters, or relabels prior ledger bytes/,
    "cutover cannot silently migrate append-only history");
});
