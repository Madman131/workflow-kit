#!/usr/bin/env node
// .claude/hooks/guard-brief-rung.mjs — PreToolUse(Write|Edit|MultiEdit|NotebookEdit · apply_patch · *send_message; SendMessage and the Codex thread send are registered but allowed).
//
// WHY THIS EXISTS: `.agents/skills/orchestrate/PROTOCOLS.md` — "the pre-send verification rung" says
// a load-bearing dispatch is verified BEFORE it is sent: every citation opened at its line, every
// number recomputed by execution. That is prose until a deterministic layer checks that the ritual
// ran. Two independent programs produced the same defect class — orchestrator text asserting numbers
// and citations it never executed, caught late every time by an expensive control, or by the Owner.
// A prompt is not a control; this hook is the control.
//
// WHAT IT ENFORCES (enforce, never classify — INVARIANTS rule 1): a dispatch in scope may proceed
// only when a verification sidecar (`.claude/brief-rung.json`) exists, is FRESH, names THIS session,
// names THIS dispatch, and carries at least one EXECUTED check (a command AND its captured output).
// Whether a dispatch is load-bearing is a SEMANTIC question this hook must not answer for its
// consumer, so it does not guess: a send may instead DECLARE itself a status message, and that
// declaration is ledgered for the Owner's spot-check. That is the `exempt` route's shape, and it
// carries the same honesty: a wrong classification is VISIBLE in the ledger, not proven false here.
//
// WHICH CHECKOUT (v2.48.0; brief placement corrected in v2.48.1): each write target is placed by the
// SAME resolver the lane guard uses (payload-targets.mjs resolveOwner). Two obligations, two places:
//   · THE RUNG IS THE DISPATCHER'S. A brief is judged against the WRITER's root (the project dir): its
//     sidecar, task-lane, controller switch, ledger and nonce. In the project's own checkout `target` is
//     repo-relative; anywhere else the repository owns (another `git worktree` of it, or a directory
//     under a declared `worktreeRoots` entry that is not one) it is the ABSOLUTE path. What counts as a
//     brief is still read where it lands: its path in that worktree, both configs' brief directories.
//   · SOURCE-WRITE ADMISSION IS THE OWNER'S: with the repair controller on, a source write in a
//     worktree is checked against THAT worktree's task-lane and brief bytes. The controller is off for
//     it only when the project AND that worktree both say so.
// v2.48.0 judged a worktree's brief with the owner too, so a dispatcher needed a sidecar INSIDE the
// worker's declared lane, a write guard-lane-authoring denies (session-mismatch).
// A nonce is spent in the writer's ledger: a second project dir is a second ledger.
//
// HONEST LIMITS — these are the control's, disclosed as part of it, and they do not soften with use:
//   · It proves a session- and dispatch-bound RECORD of checks EXISTS — not that the commands were
//     ever run, and not that they were the right ones. Nothing here executes a receipt or compares
//     it to reality, so a fabricated sidecar satisfies this guard. What it buys is a raised cost and
//     an auditable trace, never impossibility; sufficiency stays with the author and, for doctrine,
//     with the cold seats. The stronger claim — "it proves the ritual ran" — is the one this control
//     must not make about itself, being the exact over-claim class the rung exists to catch.
//   · It is TOOL-BOUND. A shell redirection writes a brief without ever reaching a PreToolUse hook,
//     and a shell source edit bypasses the worker-admission check below, the same accepted class as
//     every sibling guard here. `.githooks/pre-commit` remains the only every-lane floor, and it does
//     not bind dispatches or worker receipt authority.
//   · It is a TRIPWIRE, not a floor. Its purpose is to make an unverified dispatch visible at the
//     point it is attempted — not to make one impossible.
//   · CONSUMPTION'S RESIDUAL, named: a process killed AFTER its attempt row lands has BURNED that
//     nonce without dispatching anything. The cure is re-running the rung and writing a new nonce —
//     one ritual — which is strictly cheaper than the lockfile this replaced, where a crashed holder
//     left a file a human had to delete before ANY brief could be dispatched. Cheaper, still real,
//     and never hidden.
//   · THE ATOMICITY ASSUMPTION IS INHERITED, NOT NEW. Adjudication rests on a single O_APPEND write
//     of a small row being atomic — the property this ledger already stands on, with the same
//     local-filesystem caveat it already carries. The kit gains no new platform surface here.
//   · The SEND half binds a tool named `…send_message` (a worker dispatch), exactly as before v2.33.0.
//     Claude cross-session chat is NOT a dispatch: `SendMessage` and the desktop-forwarded
//     `mcp__ccd_session_mgmt__send_message` pass untouched, and so does the Codex app's
//     `mcp__codex_app__send_message_to_thread` — no hook stands between an Architect and its PM
//     (v2.37.0 removed the Architect-to-PM screens). The old `pairedPm*` config keys are retired:
//     tolerated and ignored, never a malformed-config deny.

import { createHash } from "node:crypto";
import { closeSync, existsSync, fsyncSync, lstatSync, openSync, readFileSync, realpathSync, statSync, unlinkSync, writeSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// The SHARED write-target grammar. A consumer IMPORTS patch structure, it never PARSES it — the
// design invariant that closed a two-round recurrence in v2.2.0, and the reason this hook binds the
// Codex lane's multi-target `apply_patch` envelopes without knowing what a patch looks like.
import {
  extractTargets, physicalPath, repoContext, resolveOwner, resolvePatchBase, resolveProjectRoot, toRepoRelative,
} from "./payload-targets.mjs";
import {
  deriveAggregateRepairState, deriveRepairState, loadRepairEventsForProject, repairLedgerPath,
  validateRepairDispatch, verifyRepairWorkerWrite,
} from "./repair-dispatch-state.mjs";

const SIDECAR = path.join(".claude", "brief-rung.json");
const LEDGER = path.join(".claude", "lane-ledger.jsonl");
const KIT_CONFIG = path.join(".claude", "kit.config.json");
const TASK_LANE = path.join(".claude", "task-lane.json");
const WRITE_BOOTSTRAP = new Set([SIDECAR, TASK_LANE]);

// THE FRESHNESS WINDOW IS A CONSTANT, DELIBERATELY UNLIKE THE LANE DECLARATION'S `maxAgeHours`.
// A sidecar that sets its own staleness window is self-certifying: the artifact whose freshness is
// in question would be the authority on how long it stays fresh. The declaration can afford that
// seam because a stale declaration only mis-labels a lane; here the whole claim IS "these checks
// were run for THIS dispatch, JUST NOW".
const MAX_AGE_MIN = 30;
// Five seconds, expressed in the same unit as MAX_AGE_MIN so the two are comparable at a glance.
const MAX_FUTURE_SKEW_MIN = 5 / 60;

// WHICH WRITES ARE BRIEFS? Two clauses, because either alone leaves a real gap.
//   (a) anything under a brief directory — portable default UNION `.claude/kit.config.json`'s
//       `briefPathDirs`, exactly the `executedPathDirs` seam: the MECHANISM copies verbatim and only
//       the DATA is per-repo, so an adopter whose briefs live in `dispatches/` says so in config
//       rather than editing this hook.
//   (b) any `.md` whose BASENAME names a brief — so the control is not inert in an adopter who
//       configured nothing, which is the state every adopter starts in.
const DEFAULT_BRIEF_PATH_DIRS = ["briefs"];
const BRIEF_BASENAME_RE = /brief/i;
// SHIPPED INSTRUCTION ARTIFACTS ARE NOT DISPATCHES. `/orchestrate` ships `CHIP_BRIEF.md`, which
// matches clause (b) by name and is a TEMPLATE — a governed instruction artifact under the budget
// checker, edited as code, never sent to anyone. Gating it would make routine skill maintenance owe
// a dispatch ritual: a control that blocks legitimate work is a control someone switches off, and
// this hook would have shipped that inside the release that warns about it.
const INSTRUCTION_ROOT_RE = /^(?:\.agents|\.claude|\.codex|agents|commands|skills|skill-shims|templates)\//i;

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function isPlainObject(v) { return v !== null && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype; }
function isSegmentArray(v) {
  return Array.isArray(v) && v.every((s) => typeof s === "string" && s.length > 0 && !s.includes("/"));
}
function nonempty(v, max = 500) { return typeof v === "string" && v.trim().length > 0 && v.length <= max; }
/** Mechanical dispatch declaration validation; semantic classifications remain author-owned. */
export function repairDeclarationState(sidecar, { events, aggregateEvents = [], taskId, dispatch } = {}) {
  if (!isPlainObject(sidecar) || !["status", "build", "repair"].includes(sidecar.dispatch_kind)) {
    return { ok: false, state: "dispatch-kind-missing" };
  }
  if (sidecar.dispatch_kind === "status") {
    if (sidecar.repair !== undefined || sidecar.class !== "status") return { ok: false, state: "dispatch-kind-conflict" };
    return { ok: true, repair: null };
  }
  if (!nonempty(sidecar.task_id, 120) || sidecar.task_id !== taskId) return { ok: false, state: "dispatch-task-mismatch" };
  if (!Array.isArray(events)) return { ok: false, state: "repair-ledger-unavailable" };
  if (sidecar.dispatch_kind === "build") {
    if (sidecar.repair !== undefined) return { ok: false, state: "dispatch-kind-conflict" };
    const current = deriveRepairState(events, taskId);
    if (!current.ok) return { ok: false, state: current.state };
    const aggregate = deriveAggregateRepairState(aggregateEvents, taskId, { standardEvents: events });
    if (!aggregate.ok) return { ok: false, state: aggregate.state };
    // Keyed to the ACTIVE program, not to the bare verdict. A NO-GO the PM dispositioned DEFER or
    // DECLINE authorizes no repair, and a closed program has ended: in both cases an ordinary build
    // brief is ordinary work, and denying it here would rebuild the same lockout one surface over.
    if (current.active || aggregate.active) return { ok: false, state: "repair-dispatch-required" };
    return { ok: true, repair: null };
  }
  if (!isPlainObject(sidecar.repair)) return { ok: false, state: "repair-declaration-malformed" };
  // Only a brief placed in ANOTHER VERIFIED WORKTREE has a second name, its path there, and only the
  // historical-retry match reads it. Every other check keeps the absolute `target`.
  // The alias is decided on the bytes the write will LEAVE, so it needs a Write payload whose content the guard can read (`place.content`),
  // and a path spelled physically (a write through a link is never aliased). Edit, MultiEdit, NotebookEdit, apply_patch and any
  // payload whose final content cannot be read carry no content, so they get no alias.
  const place = dispatch?.place;
  const validated = validateRepairDispatch(sidecar.repair, {
    events, aggregateEvents, taskId, targetKind: dispatch?.kind, target: dispatch?.target,
    legacyAlias: place?.kind === "other-worktree" && place.content && !place.viaLink
      ? { checkout: place.worktree, path: place.worktreeRel, content: place.content } : null,
  });
  return validated.ok
    ? { ok: true, repair: validated.repair, repairValidation: validated }
    : { ok: false, state: validated.state };
}

// Absent config ⇒ portable defaults (a legitimate minimal state). Present-but-corrupt ⇒ ok:false, and
// the caller DENIES a dispatch in scope: a corrupt brief-path set must never silently narrow the
// scope of a control, which is a fail-open wearing a config error's clothes.
export function loadBriefConfig(projectRoot, { readConfig } = {}) {
  const file = path.join(projectRoot, KIT_CONFIG);
  let raw;
  if (readConfig) {
    raw = readConfig(file);
    if (raw === undefined) return { ok: true, briefPathDirs: [], repairController: false, repairControllerSet: false };
    if (raw === null) return { ok: false };
  } else {
    let st;
    try { st = lstatSync(file); }
    catch (e) { if (e && e.code === "ENOENT") return { ok: true, briefPathDirs: [], repairController: false, repairControllerSet: false }; return { ok: false }; }
    if (st.isSymbolicLink() || !st.isFile()) return { ok: false };
    try { raw = readFileSync(file, "utf8"); } catch { return { ok: false }; }
  }
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return { ok: false }; }
  if (!isPlainObject(parsed)) return { ok: false };
  // `worktreeRoots` (read since v2.48.0) is judged FIRST, and a valid list is returned even when a
  // sibling is malformed: without it a brief under a declared root would read as outside and be skipped.
  // It is present in the result only when the config sets it.
  const roots = parsed.worktreeRoots;
  if (roots !== undefined && !(Array.isArray(roots) && roots.every((r) => typeof r === "string" && r.length > 0 && path.isAbsolute(r)))) {
    return { ok: false, key: "worktreeRoots" };
  }
  const kept = roots === undefined ? {} : { worktreeRoots: roots };
  const dirs = parsed.briefPathDirs === undefined ? [] : parsed.briefPathDirs;
  if (!isSegmentArray(dirs)) return { ok: false, key: "briefPathDirs", ...kept };
  // `repairController` (v2.43.0): the repair-round controller is OPT-IN. Absent ⇒ false; anything but a
  // boolean is malformed and fails CLOSED like `briefPathDirs`, i.e. the controller stays ON.
  const rc = parsed.repairController === undefined ? false : parsed.repairController;
  if (typeof rc !== "boolean") return { ok: false, key: "repairController", ...kept };
  // `repairControllerSet` separates an absent key from an explicit false: only an ABSENT key lets an existing
  // repair ledger keep the controller on (see `ledgerKeepsControllerOn`).
  const out = { ok: true, briefPathDirs: dirs, repairController: rc, repairControllerSet: parsed.repairController !== undefined, ...kept };
  // `pairedPm*` keys (retired in v2.37.0) may still sit in an older adopter's config: ignored, never fatal.
  return out;
}

// v2.43.0: with the `repairController` key ABSENT, an existing repair ledger keeps the controller ON exactly as
// at base, so an upgrade that landed the new hook but not the key (a refused `init --force`, a byte-copy port)
// never silently drops enforcement. lstat only: the ledger is never read or created here. Only ENOENT or an
// empty regular file means "no ledger"; a non-empty file, a symlink, a non-regular file, any other lstat error
// and an unresolvable Git common dir all fail CLOSED (controller ON).
export function ledgerKeepsControllerOn(projectRoot) {
  let file;
  try { file = repairLedgerPath(projectRoot); } catch { return true; }
  if (!file) return true;
  try {
    const st = lstatSync(file);
    return !(st.isFile() && !st.isSymbolicLink() && st.size === 0);
  } catch (e) { return !(e && e.code === "ENOENT"); }
}

export function loadTaskId(projectRoot, { readTaskLane } = {}) {
  const file = path.join(projectRoot, TASK_LANE);
  let parsed;
  try {
    if (readTaskLane) parsed = readTaskLane(file);
    else {
      const st = lstatSync(file);
      if (!st.isFile() || st.isSymbolicLink()) return null;
      parsed = JSON.parse(readFileSync(file, "utf8"));
    }
  } catch { return null; }
  return isPlainObject(parsed) && nonempty(parsed.taskId, 120) ? parsed.taskId : null;
}

/** Is this repo-relative path a BRIEF for the purposes of the rung? Pure. */
export function isBriefPath(rel, briefPathDirs = []) {
  if (typeof rel !== "string" || !rel) return false;
  if (INSTRUCTION_ROOT_RE.test(rel)) return false;
  if (!/\.md$/i.test(rel)) return false;
  const dirs = DEFAULT_BRIEF_PATH_DIRS.concat(briefPathDirs);
  if (dirs.length && new RegExp("^(?:" + dirs.map(escapeRe).join("|") + ")/", "i").test(rel)) return true;
  return BRIEF_BASENAME_RE.test(path.basename(rel));
}

/**
 * Does this payload name a worker-dispatch send? Harness-specific BY CONSTRUCTION — see the header.
 * The desktop app forwards Claude's `SendMessage` to a `local_…` session as this ccd tool; that is
 * chat between sessions, not a dispatch, so it is not a send tool here.
 */
export function isSendTool(toolName) {
  return typeof toolName === "string" && /send_message$/.test(toolName) &&
    toolName !== "mcp__ccd_session_mgmt__send_message";
}

/**
 * The DISPATCH this call represents, or null when nothing here owes the rung.
 * `{ kind: "brief", target: <repo-relative path> }` | `{ kind: "send", target: <destination session> }`
 *
 * A MULTI-TARGET ENVELOPE OWES ONE RUNG PER BRIEF IT WRITES, and this returns the FIRST brief target
 * only because the verdict is all-or-nothing: the sidecar names one dispatch, so an envelope writing
 * two different briefs cannot be covered by one sidecar and must be denied on the second. Callers
 * therefore evaluate EVERY target (see `main`), never the first that happens to match.
 */
export function briefTargets(input, { root, patchBase, briefPathDirs, toRepoRelative: toRel }) {
  const inProject = (t) => {
    const rel = toRel(t, root, patchBase);
    return rel === null ? null : { kind: "project", at: root, rel };
  };
  return [...new Set(placedTargets(input, inProject).filter((p) => isBriefAt(p, briefPathDirs)).map((p) => p.rel))];
}

// Every write target of this payload that `locate` places. A write-shaped payload whose targets
// cannot be read is NOT this hook's fail-closed to own: the two write GUARDS already deny that shape
// with the authority and the remediation for it. Denying here too would duplicate their job and give
// the author two different stories for one payload.
function placedTargets(input, locate) {
  const extraction = extractTargets(input);
  if (!extraction.ok || extraction.shape === "none") return [];
  return extraction.targets.map(locate).filter(Boolean);   // unplaced = outside — guard-cross-repo-writes owns that
}

// The directories above a path that is classified from a declared root rather than a checkout.
const underInstructionDir = (within) => within.split("/").slice(0, -1).some((part) => INSTRUCTION_ROOT_RE.test(`${part}/`));

// Under a declared root with no verified checkout there is no repo-relative path to anchor on, so a
// brief directory or a brief name at ANY depth below the root counts.
function isBriefAt(place, briefPathDirs) {
  if (place.kind !== "unverified") return isBriefPath(place.rel, briefPathDirs);
  if (underInstructionDir(place.within)) return false;
  const parts = place.within.split("/");
  return parts.some((_, i) => isBriefPath(parts.slice(i).join("/"), briefPathDirs));
}

// With an unreadable config nothing can say a markdown write is NOT a brief.
function mayBeBrief(place) {
  if (!/\.md$/i.test(place.rel)) return false;
  return place.kind === "unverified" ? !underInstructionDir(place.within) : !INSTRUCTION_ROOT_RE.test(place.rel);
}

// Places one target: the checkout that owns it (`at`) and its path there, or null when it is
// outside everything this repository owns. Inside the project the relative path is computed exactly
// as before v2.48.0.
function ownerLocator({ root, patchBase, declaredRoots }) {
  const repo = repoContext(root);
  const posix = (rel) => rel.split(path.sep).join("/");
  return (target) => {
    const projectRel = toRepoRelative(target, root, patchBase);
    try {
      const text = String(target);
      const landing = physicalPath(path.isAbsolute(text) ? text : `${patchBase}${path.sep}${text}`);
      const owner = landing.ok ? resolveOwner(repo, landing.path, declaredRoots) : null;
      if (owner?.kind === "worktree") {
        // `viaLink`: the spelled path is not the physical one, so a link (or a case or `/tmp` alias) was crossed to reach this checkout.
        const spelled = path.isAbsolute(text) ? path.resolve(text) : path.resolve(patchBase, text);
        return { kind: "worktree", at: owner.root, rel: posix(owner.rel), abs: landing.path, viaLink: spelled !== landing.path };
      }
      if (owner?.kind === "unverified") return { kind: "unverified", at: root, rel: landing.path, within: posix(owner.rel) };
    } catch {
      // A crashed PreToolUse hook does not block: an unplaceable target is judged, never skipped.
      return { kind: "unverified", at: root, rel: String(target), within: posix(String(target)) };
    }
    return projectRel === null ? null : { kind: "project", at: root, rel: projectRel };
  };
}

// Where a BRIEF's rung is judged. The rung is the dispatcher's obligation, so a brief in another
// worktree is judged as an unverified place already is: against the writer's root, named by its
// absolute path. Source writes are never passed through here.
function dispatcherPlace(place, root, content = null) {
  return place.kind === "worktree"
    ? { kind: "other-worktree", at: root, rel: place.abs, worktree: place.at, worktreeRel: place.rel, viaLink: place.viaLink, content } : place;
}

// What a Claude `Write` will leave on disk: its `content` as UTF-8, hashed. null for every other tool and for a content that is not a string.
function writtenContent(input) {
  if (input?.tool_name !== "Write" || typeof input?.tool_input?.content !== "string") return null;
  const bytes = Buffer.from(input.tool_input.content, "utf8");
  return { sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length };
}

// What a deny adds so the author fixes the right checkout's files.
function placeNote(place, root) {
  if (place?.kind === "worktree") {
    return ` The target is in the worktree ${place.at} of this repository, so source-write admission reads THAT worktree's ` +
      `${path.join(place.at, TASK_LANE)}, not ${root}'s.`;
  }
  if (place?.kind === "other-worktree") {
    return ` The target is in the worktree ${place.worktree} of this repository. The rung is the dispatcher's, so this brief is ` +
      `judged against this session's project, not that worktree: ${path.join(root, SIDECAR)}, ${path.join(root, TASK_LANE)} ` +
      `and ${path.join(root, LEDGER)}, with \`target\` the absolute path ${place.rel}.`;
  }
  if (place?.kind === "unverified") {
    return ` The target is under a declared worktreeRoots entry but not in a verified worktree of this repository, so it is ` +
      `judged against the project's ${path.join(root, SIDECAR)} and ledger, with \`target\` the absolute path ${place.rel}.`;
  }
  return "";
}

// ------------------------------------------------------------------ the sidecar

/**
 * Resolve the sidecar to a STATE. Pure over its injected reads so both polarities of every branch
 * are testable without a tree.
 *
 * FAIL-CLOSED ON A MISSING SESSION BINDING — the one place this deliberately diverges from the
 * reference implementation it was modelled on, which read `if (sidecar.sessionId && sessionId && …)`.
 * That is a TRUTHINESS read on a load-bearing field (INVARIANTS rule 3's class), and its consequence
 * is not cosmetic: a sidecar that simply OMITS `sessionId` skips the session check entirely, so the
 * forgery the binding exists to stop is performed by DELETING A FIELD. Absent is not "no opinion";
 * absent is unbound, and unbound is denied.
 */
export function sidecarState(sidecar, {
  ageMin, sessionId, dispatch, events = [], aggregateEvents = [], taskId = null,
}) {
  if (sidecar === undefined) return { state: "absent" };
  if (sidecar === null) return { state: "malformed" };
  if (!isPlainObject(sidecar)) return { state: "malformed" };
  if (!(typeof ageMin === "number") || !Number.isFinite(ageMin)) return { state: "malformed" };
  // A FUTURE-dated sidecar is NOT fresh — it is unusable. `ageMin > MAX` alone accepted a file
  // timestamped ahead of now, which is the freshness window's own bypass: touch the mtime forward and
  // it never expires. It gets its OWN state rather than folding into `stale`, because a deny that
  // said "N minutes old" about a file dated tomorrow would misdescribe the input it just read.
  // The tolerance is FIVE SECONDS, named and exact: the mtime and the clock come from the same
  // machine, so this covers filesystem timestamp granularity and nothing else. A first cut allowed
  // a full minute while its comment said "a few seconds" — the wording and the number have to agree,
  // or the boundary a reader relies on is not the boundary that ships.
  if (ageMin < -MAX_FUTURE_SKEW_MIN) return { state: "future-dated", ageMin };
  if (ageMin > MAX_AGE_MIN) return { state: "stale", ageMin };

  if (typeof sidecar.sessionId !== "string" || !sidecar.sessionId) return { state: "session-missing" };
  // A payload that carries no session id cannot corroborate the binding. The sidecar still had to
  // NAME one — that much is checked above — but "the harness told us nothing" must not read as a
  // match, or the binding evaporates in exactly the lane that omits the field.
  if (typeof sessionId !== "string" || !sessionId) return { state: "session-unverifiable" };
  if (sidecar.sessionId !== sessionId) return { state: "session-mismatch", named: sidecar.sessionId };

  // TARGET BINDING is what makes freshness mean anything. `cp` gives a copied sidecar a NEW mtime and
  // `touch` clears staleness while leaving the content untouched — so an mtime window alone lets one
  // honest ritual authorize an unlimited number of unchecked dispatches, and lets another lane's
  // sidecar authorize this one. A sidecar names the ONE dispatch its checks were run for.
  if (typeof sidecar.target !== "string" || !sidecar.target) return { state: "target-missing" };
  if (sidecar.target !== dispatch.target) return { state: "target-mismatch", named: sidecar.target };

  // Classify BEFORE the status escape. Otherwise repair metadata hidden behind `class:"status"`, or
  // relabelled as `build`, bypasses the controller before it is even consulted.
  const dispatchDeclaration = repairDeclarationState(sidecar, { events, aggregateEvents, taskId, dispatch });
  if (!dispatchDeclaration.ok) return { state: dispatchDeclaration.state };

  // The DECLARED-STATUS route, sends only. A brief is load-bearing by definition — it is the artifact
  // the worker builds from — so there is nothing for a brief write to declare its way out of.
  if (sidecar.class === "status") {
    if (dispatch.kind !== "send") return { state: "status-not-available" };
    // Consumes NOTHING, and the asymmetry is deliberate rather than an oversight: this route
    // presented no receipts, so there are none to spend. What it leaves behind is a legible ledger
    // row, which is the only thing standing between this escape and invisibility.
    return { state: "status-declared" };
  }
  if (sidecar.class !== undefined && sidecar.class !== "load-bearing") return { state: "malformed" };

  // CONSUME ON USE — one ritual, one dispatch.
  //
  // Target-binding kills the COPIED and the RE-TOUCHED sidecar, but it leaves the sharpest case
  // open: a SECOND dispatch to the SAME target inside the freshness window. That repeat is the
  // dangerous one, not a harmless one — a brief re-edited at the same path carries TEXT THE ORIGINAL
  // RITUAL NEVER SAW, riding receipts minted for different content. Freshness cannot see it (the
  // window has not closed) and target-binding cannot see it (the target matches). So the sidecar
  // carries a NONCE, the guard records it on the dispatch it authorizes, and a nonce already spent
  // is refused. That is the rule's actual semantics: every load-bearing dispatch owes its own rung.
  if (typeof sidecar.nonce !== "string" || !sidecar.nonce.trim()) return { state: "nonce-missing" };

  const checks = Array.isArray(sidecar.checks) ? sidecar.checks : [];
  const executed = checks.filter(
    (c) => isPlainObject(c) &&
      typeof c.command === "string" && c.command.trim() &&
      typeof c.output === "string" && c.output.trim()
  );
  if (executed.length === 0) return { state: "no-executed-check" };
  return { state: "receipted", checks: executed.length, repair: dispatchDeclaration.repair,
    repairValidation: dispatchDeclaration.repairValidation };
}

export const ALLOW_STATES = new Set(["receipted", "status-declared"]);

// ------------------------------------------------------------------ ledger

// One row per allowed dispatch, in the lane ledger's shape and with its IO discipline, carrying
// `control` so the Owner's spot-check can tell this control's rows from the lane guard's. A
// STATUS-DECLARED allow is the row that matters: it is the unfalsifiable route, so it must not also
// be the invisible one. Ledger IO fails CLOSED — an allow that cannot record its trace is denied.
export function writeLedger(projectRoot, { decision, state, kind, target, sessionId, checks, cls, nonce, attempt, repair }) {
  const ledger = path.join(projectRoot, LEDGER);
  let fd;
  try {
    try { const ls = lstatSync(ledger); if (ls.isSymbolicLink() || !ls.isFile()) return false; }
    catch (e) { if (e && e.code !== "ENOENT") return false; }
    if (existsSync(ledger)) {
      const existing = readFileSync(ledger, "utf8");
      if (existing.length > 0 && !existing.endsWith("\n")) return false;
      for (const row of existing.split("\n").filter(Boolean)) {
        try { if (!isPlainObject(JSON.parse(row))) return false; } catch { return false; }
      }
    }
    const row = {
      ts: new Date().toISOString(),
      control: "brief-rung",
      decision, state, kind,
      // The dispatch target is unvalidated input landing in an append-only audit file, so it is
      // BOUNDED — and the bound carries a digest, because a bare truncation maps two different
      // targets sharing a prefix onto one string and the trail loses the distinction it exists for.
      target: target.length <= 120
        ? target
        : `${target.slice(0, 120)}…truncated,sha256:${createHash("sha256").update(target).digest("hex").slice(0, 16)}`,
      sessionId,
    };
    // CLEAR TEXT, not a digest. The ledger's named consumer is the OWNER'S SPOT-CHECK, and a
    // spot-check cannot read a hash — the same reasoning that put a clear-text tier on the lane
    // guard's exempt rows. The declared CLASS is the field that matters most here: an orchestrator
    // who declares every dispatch "status" is not stopped mechanically (the same unfalsifiability
    // as `exempt`), so the honest compensation is that each such declaration is a legible row a
    // human can COUNT. The ledger RECORDS; it does not deter, and this control does not claim it.
    row.class = cls;
    if (checks !== undefined) row.checks = checks;
    // The spent nonce IS the consumption record — there is no second file to lose or forge apart
    // from the audit trail itself, and it is append-only and fsync'd for exactly that reason.
    if (nonce !== undefined) row.nonce = nonce;
    if (repair !== undefined && repair !== null) row.repair = repair;
    // The ATTEMPT TOKEN is what makes first-occurrence adjudicable: without per-attempt identity two
    // near-simultaneous rows for one nonce are indistinguishable, and "first" collapses to "any".
    if (attempt !== undefined) row.attempt = attempt;
    fd = openSync(ledger, "a", 0o600);
    const line = `${JSON.stringify(row)}\n`;
    if (writeSync(fd, line) !== Buffer.byteLength(line)) return false;
    fsyncSync(fd);
    return true;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) { try { closeSync(fd); } catch { /* the write result already decided */ } }
  }
}

/**
 * ADJUDICATE CONSUMPTION FROM THE AUDIT TRAIL ITSELF. Pure.
 *
 * The rule: among the attempt rows bearing this nonce, the FIRST one wins. Allow iff that first row
 * carries MY attempt token.
 *
 * WHY THIS AND NOT A LOCK. Two rounds of review died on a lock built BESIDE the ledger: the first
 * cut had no serialisation at all (six concurrent dispatches, five allowed), and the second's
 * stale-lock break WAS the race it existed to survive — a holder paused past the window has its live
 * lock unlinked, and its own unconditional release then deletes the next holder's. Every time this
 * program has seen one class survive rounds, the cure was relocating the mechanism INTO the shared,
 * already-hardened store rather than hardening the bespoke one next to it. So consumption becomes a
 * PROPERTY OF THE TRAIL — append order — and there is no second mechanism to coordinate with.
 *
 * THE ATOMICITY ASSUMPTION IS INHERITED, NOT NEW: a single O_APPEND write of a small row is the
 * property this ledger already stands on, with the same local-filesystem caveat it already carries.
 * The kit gains no new platform surface here.
 *
 * PER-ATTEMPT IDENTITY IS LOAD-BEARING. Without a unique token, two near-simultaneous rows for one
 * nonce are indistinguishable on read-back and "first occurrence" collapses into "some row exists".
 */
export function adjudicateFirst(rows, nonce, attempt) {
  const first = rows.find(
    (r) => isPlainObject(r) && r.control === "brief-rung" && r.decision === "attempt" && r.nonce === nonce
  );
  if (!first) return { won: false, reason: "no-attempt-row" };   // our own append vanished ⇒ fail closed
  return { won: first.attempt === attempt, winner: first.attempt };
}

/** Parse the ledger into rows, or null when it cannot be trusted (⇒ the caller denies). */
export function ledgerRows(text) {
  if (text === undefined) return [];
  if (typeof text !== "string") return null;
  if (text.length > 0 && !text.endsWith("\n")) return null;
  const out = [];
  for (const line of text.split("\n").filter(Boolean)) {
    let row;
    try { row = JSON.parse(line); } catch { return null; }
    if (!isPlainObject(row)) return null;
    out.push(row);
  }
  return out;
}

// ------------------------------------------------------------------ deny text

const RITUAL =
  `Before dispatching a brief, a ruling or a GO ask: OPEN every citation at its line and RECOMPUTE ` +
  `every number by execution (never by eye), then write \`${SIDECAR}\` as ` +
  `{"sessionId":"<this session>","target":"<the ONE dispatch these checks were run for>",` +
  `"nonce":"<a value you have not used before>","dispatch_kind":"build|repair",` +
  `"task_id":"<current task-lane taskId>",` +
  `"checks":[{"command":"<what you ran>","output":"<what it returned>"}]} and retry. ` +
  `The nonce is SPENT on the dispatch it authorizes: one ritual, one dispatch, so a second send or ` +
  `a re-edited brief owes its own — the repeat carries text the first ritual never saw. ` +
  `A cross-session send that is NOT load-bearing may instead declare ` +
  `{"class":"status","dispatch_kind":"status"} with the same ` +
  `sessionId and target — that route is LEDGERED for the Owner's spot-check, and a brief write cannot ` +
  `take it. This guard proves such a RECORD EXISTS — not that its commands were run, nor that they ` +
  `were the right ones; a shell ` +
  `write bypasses it entirely, and it is a tripwire rather than a floor.`;

export function denyReason(state, { dispatch, detail, config } = {}) {
  // The config diagnosis names the KEY that failed (v2.35.0): told to repair the wrong key, an
  // operator edits a valid one and the deny persists.
  const bad = config?.key ? `\`${config.key}\` is invalid` : "it is not readable JSON, or not an object";
  const what = dispatch?.kind === "send"
    ? `this cross-session send to ${dispatch.target}`
    : dispatch?.kind === "source"
      ? `the repair source write ${dispatch.target}`
    : `the brief write ${dispatch?.target ?? "<unknown-path>"}`;
  const head = `guard-brief-rung.mjs blocked ${what}: `;
  const why = {
    absent: `no verification sidecar (${SIDECAR}) — the pre-send rung has not run for this dispatch.`,
    malformed: `${SIDECAR} is present but MALFORMED (not valid JSON, not an object, a symlink, or a \`class\` this guard does not know). Malformed reads as ABSENT here, never as satisfied.`,
    stale: `${SIDECAR} is ${detail} minutes old (limit ${MAX_AGE_MIN}) — receipts that old belong to another dispatch's ritual, not this one's.`,
    "session-missing": `${SIDECAR} names no \`sessionId\`. An UNBOUND sidecar is denied rather than accepted: a binding a caller can switch off by omitting a field is not a binding.`,
    "session-unverifiable": `${SIDECAR} names a session, but this payload carries none, so the binding cannot be corroborated. An unverifiable binding is not a satisfied one.`,
    "session-mismatch": `${SIDECAR} names session ${detail}, not this one — another lane's ritual proves nothing about this dispatch.`,
    "target-missing": `${SIDECAR} names no \`target\`. Freshness alone cannot bind receipts to a dispatch: copying a sidecar gives it a NEW mtime, and re-touching one clears staleness without re-running anything.`,
    "target-mismatch": `${SIDECAR} was written for ${detail}, not for this dispatch — one ritual authorizes one dispatch.`,
    "status-not-available": `${SIDECAR} declares {"class":"status"}, which is available only to a cross-session send. A brief is load-bearing by definition: it is the artifact a worker builds from, so there is nothing here to declare out of scope.`,
    "dispatch-kind-missing": `${SIDECAR} does not explicitly declare \`dispatch_kind\` as status, build, or repair. Missing no longer defaults to build because that let a repair relabel itself out of the controller.`,
    "dispatch-kind-conflict": `${SIDECAR}'s class/kind, target, and repair metadata conflict. Status and build declarations cannot carry repair authority.`,
    "dispatch-task-mismatch": `${SIDECAR}'s \`task_id\` does not match the current task-lane declaration. Refreezing or relabelling a changeset cannot switch the task identity that owns its round history.`,
    "repair-dispatch-required": `${SIDECAR} declares a new build while this task's durable controller ends on NO-GO. The next actionable brief is a repair and must bind the existing round history.`,
    "repair-disposition-not-authorized": `${SIDECAR} tries to dispatch repair work for a finding disposition that is not REMEDIATE. NOTE, DEFER, DECLINE, and ESCALATE remain durable observations but mint no worker authority.`,
    "repair-brief-required": `${SIDECAR} tries to carry repair authority in a cross-session send. Persist the actionable repair as a receipted brief first; later sends may be status-only pointers to that durable artifact.`,
    "repair-brief-receipt-missing": `this gate result names no exact prior repair-brief receipt for the round it judges. A round cannot close unless the durable controller proves what authorized its candidate.`,
    "future-dated": `${SIDECAR} is dated ${detail} minutes in the FUTURE. A sidecar ahead of the clock is not fresh, it is unusable — and accepting one would hand the freshness window its own bypass, since a timestamp pushed forward never expires.`,
    "nonce-missing": `${SIDECAR} names no \`nonce\`. A rung is SPENT on the dispatch it authorizes, so it needs a value to spend; without one, a single ritual would authorize every dispatch inside the freshness window.`,
    "rung-already-spent": `${SIDECAR}'s nonce has ALREADY been spent — an earlier attempt (${detail}) claimed it first, and this attempt is recorded in the trail as a refused one. One ritual authorizes ONE dispatch: a repeat to the same target is exactly the case this closes, because a re-edited brief at that path carries text the original checks never saw. Re-run the rung and write a NEW nonce.`,
    "adjudication-unreadable": `the dispatch's own attempt row could not be read back from ${LEDGER}, so it is not possible to tell whether this attempt claimed the nonce first. An unadjudicated consume is not a consume — the guard denies rather than guess. Fix that file, re-run the rung, and retry.`,
    "no-executed-check": `${SIDECAR} carries no EXECUTED check — each entry needs a non-empty \`command\` AND its captured \`output\`. A bare declaration that the checks happened is precisely the assert-without-executing defect this rung exists to stop.`,
    "repair-declaration-malformed": `${SIDECAR} declares a repair dispatch but its repair record is incomplete or malformed. Supply the exact task, changeset, computed candidate digest, next round, finding ids/class, ownership area, original trigger, authorized paths, repair-introduced flag, new-scope flag, and required typed evidence event IDs. Semantic sameness remains author-declared.`,
    "repair-history-mismatch": `${SIDECAR}'s repair declaration does not exactly match the latest durable round disposition for this task and changeset. Refreezes may change the candidate, but never reset or relabel the round history.`,
    "repair-history-invalid": `the durable repair history is transition-invalid, so it cannot authorize another dispatch. Inspect the Git-common repair ledger; do not replace it with a fresh changeset.`,
    "standard-mint-retired": `new standard repair rounds are retired. Preserve the stored program: either close it through its eligible Owner close + repair_close exit, or record an aggregate_v2 legacy_handoff to the exact parent disposition and continue through the aggregate controller.`,
    "aggregate-dispatch-malformed": `the aggregate repair declaration is incomplete. Supply the exact aggregate controller, task, changeset, disposition, panel-close, next-round and root-exit fields carried by the recorded transition.`,
    "aggregate-dispatch-unavailable": `the named aggregate disposition cannot dispatch this brief: it is absent, stale, terminal, already dispatched, or does not lead to the declared next round. Use the current accepted disposition and its exact panel-close receipt.`,
    "aggregate-root-exit-required": `a root-kind dispatch (root_replacement, simplification or split, any round) requires its exact root_exit receipt before its repair brief can be confirmed.`,
    "aggregate-process-review-required": `this transition requires the exact fresh frontier process_review receipt for the next cumulative gate; only finish_bounded_root authorizes a repair brief. Record it with scripts/record-repair-event.mjs, or follow its successor/owner_decision ruling.`,
    "aggregate-root-exit-unexpected": `only a root-kind dispatch may carry a root_exit receipt.`,
    "aggregate-dispatch-conflict": `this aggregate transition already has a different repair brief. The first eligible dispatch wins; use its exact receipt rather than creating another batch.`,
    "aggregate-worker-conflict": `this aggregate dispatch already has a different verified worker. Use the admitted worker or record the explicit aggregate worker_handoff.`,
    "aggregate-panel-open-conflict": `this round already has its immutable panel, the identity is reserved, or an active/STOPped predecessor owns the paths. Use the first panel or an Owner-attributed continuation; do not rename the task to reset the ladder, or a later round declared a base different from ROUND 1's — the changeset's base is pinned; a rebased lane continues on the original base or exits via close+successor.`,
    "repair-program-handed-off": `this standard repair program has been atomically handed to an aggregate child. The old worker authority is revoked; use the child identity and its own confirmed dispatch.`,
    "aggregate-terminal": `this aggregate program is TERMINAL (GO, STOP, or Owner-closed). No later panel, disposition, or dispatch may follow — continuation is an Owner-linked successor changeset (a typed child_continuation naming the exact terminal parent), never another round of the closed ladder.`,
    "completion-batch-finished": `this completion exception's one verified batch is finished because its final child panel has opened. No source write remains authorized; collect and disposition that one final panel.`,
    "aggregate-worker-required": `this program's current batch has a confirmed dispatch but NO admitted worker session. Run \`confirm-repair-brief.mjs --verify\` from the working session against the current receipt (a lone worker verifies from its OWN session), then retry.`,
    "aggregate-close-self-authorized": `this close's session id is one this program has ADMITTED as a worker (a verification or a handoff replacement). The abandon path requires a session distinct from every admitted worker — in degraded mode, the Owner's keyboard. The check compares supplied session IDS, never the actor behind them: it stops the honest case and records the rest.`,
    "aggregate-panel-close-conflict": `this panel_close does not bind the round's WINNING open with the complete expected seat set — a superseded (refrozen) open cannot close, a shrunk or altered roster cannot close, duplicate finding ids across seats cannot close, and a second close of the same open is inert. Recompose the close against the winning panel_open.`,
    "aggregate-disposition-conflict": `this disposition does not cite an unused panel_close of the current round with a complete four-bucket partition and a round-legal terminal_state/remediation_kind. The partition must resolve EVERY seat and PM finding id exactly once across accepted/declined/note/followup, and each followup entry carries its inline route.`,
    "aggregate-close-conflict": `this close does not cite the program's latest disposition (or, for a program with no disposition, its winning panel_open), or the program is already terminal.`,
    "aggregate-continuation-conflict": `this continuation does not bind the exact terminal parent — its anchor (the latest disposition, or the winning panel_open for a no-disposition CLOSED parent), terminal candidate, trigger ids per the terminal kind (STOP: the accepted set exactly; GO: routed follow-ups only; CLOSED: the accepted set PLUS any collected-but-undisposed ground as a floor, follow-ups optional; winning-open anchor: the collected ground exactly), globally unused child identities, child tiers at or above the parent's, and child budgets clear of pending lineage holds and live programs' surfaces.`,
    "aggregate-legacy-handoff-conflict": `this legacy handoff does not bind the winning standard disposition/candidate/round AS OF its ledger position with matching paths and an ACTIVE parent, or its child identity is already reserved, or its child budget overlaps a pending lineage hold or a live program's surface.`,
    "aggregate-worker-handoff-conflict": `this worker handoff does not cite the immutable active dispatch and the prior worker's exact admission, or no active worker stands to replace.`,
    "aggregate-root-exit-conflict": `this root exit does not cite a CONTINUE disposition whose remediation kind is root_replacement, simplification, or split, or an exit already stands for that disposition.`,
    "repair-changeset-reset": `this task already owns a different durable changeset id. A refreeze, finding split, or reviewer swap cannot mint a new round allowance.`,
    "repair-scope-unapproved": `${SIDECAR} declares new repair scope without the exact typed Owner scope event ID. Scope expansion remains an Owner decision.`,
    "repair-root-cause-exit-missing": `a root-cause trigger has FIRED in this history — a repair introduced the harm, or two consecutive NO-GOs shared a finding class — and ${SIDECAR} names no exact typed root-cause exit event ID. Record the exit for the diagnosed replacement mechanism with \`record-repair-event.mjs\`, then declare its event ID. (For LIVE aggregate programs the cadence is walled mechanically — four rounds, three batches, one terminal bookend; this stored-standard route only replays.)`,
    "repair-ledger-unavailable": `this repository could hold a repair ledger and this control could not read it, so it fails closed. THREE causes, and they need different fixes. (1) The ledger itself is corrupt, truncated, symlinked, non-regular, or unwritable: PRESERVE it and repair it — copy it aside, find the row that will not parse or whose transition is out of order (append-only JSONL, one event per line), and fix that row. Do NOT delete it to unblock a write; that discards every round's history to clear one message, and the history is the only record of what was authorized. (2) Git could not be RUN or could not resolve this tree — \`git\` missing from the hook's PATH, or a Git-location environment variable pointing somewhere unusable. Nothing is wrong with the ledger then; restore Git access and retry. (3) VERSION SKEW across checkouts: the ledger holds rows of a grammar NEWER than this reader (a reader older than the rows fails closed by design) — every worktree SHARES the Git-common ledger but each carries its OWN hook copies, so upgrading one checkout is not upgrading the repo. Run \`init --force\` in EACH checkout (then run node scripts/check-codex-hooks-armed.mjs for the Codex lane), then retry. Run \`git rev-parse --git-common-dir\` here to tell cause (2) from the others; the ledger's own bytes decide between (1) and (3).`,
    "repair-close-invalid": `the repair close does not name the CURRENT round, carries no reason, or names no close-authorization event ID. A close ends an ACTIVE repair program in band; it must say which round it ends and why. Record it with \`node scripts/record-repair-event.mjs --event <json>\`.`,
    "repair-close-self-authorized": `this close is not ELIGIBLE. All three conditions, in full: the \`owner_extension\` it names carries \`"authority_kind":"close"\`; that row sits at the CURRENT round with the CURRENT candidate; and NEITHER row carries a session id this program has admitted as a worker. Re-record both events with \`node scripts/record-repair-event.mjs --event <json>\` from a session holding no worker admission on this program. What that third condition refuses is the ADMITTED SESSION ID, never the actor behind it: \`session_id\` is caller-supplied, so this stops the honest case, not a caller that picks a name it has not used. What it buys over a deleted ledger is a legible row.`,
    "repair-close-unauthorized": `this repair close names no close-authorization row that is ELIGIBLE. All three conditions, in full: the named \`owner_extension\` carries \`"authority_kind":"close"\`; it sits at the CURRENT round with the CURRENT candidate; and neither it nor the close carries a session id this program has admitted as a worker. Record that row with \`node scripts/record-repair-event.mjs --event <json>\`, then have the close name its exact event ID. Closing releases the program's global path ownership, so the ledger keeps a CLAIMED authorization beside it rather than nothing at all. Read that literally: \`session_id\` is caller-supplied, so the row records who a release SAYS it came from, never who it came from. It is a legible record, not an authenticated one.`,
    "repair-worker-session-missing": `this repair write has no hook session identity. Run \`confirm-repair-brief.mjs --verify\` with the current session recorded as explicit \`session_id\`, then retry from that same session.`,
    "repair-worker-verification-missing": `this session has no typed worker-verification event for the current repair receipt. To CONTINUE, confirm the aggregate brief and run --verify from this session. To ABANDON an aggregate program, use node scripts/record-repair-event.mjs --event <json> to record an aggregate_v2 close naming its current disposition, reason, and Owner evidence. Stored standard programs use the legacy owner_extension + repair_close pair through that same recorder. A repair that is going nowhere is closed, never left holding the repo.`,
    "repair-worker-candidate-stale": `this session verified a receipt for an older candidate or round. Verify the current repair brief receipt; refreezing never lets an earlier worker admission carry forward.`,
    "repair-worker-path-unauthorized": `this source path is outside the exact authorized-path set carried by the current repair brief receipt. An Owner scope event ALONE will not admit this write — the check reads the receipt you already verified, and a scope event is consumed only by the NEXT round's dispatch. The full route, with the commands: the Owner records an \`owner_extension\` with \`"authority_kind":"scope"\` listing the added paths via \`node scripts/record-repair-event.mjs --event <json>\`; the next gate round is recorded through that same command carrying the exact event ID, \`new_scope: true\` and the widened path set; its brief is confirmed into a new receipt with \`confirm-repair-brief.mjs --confirm\`; and this session runs \`--verify\` against that receipt. Until then the path stays out of scope, which is what the set is for.`,
    "repair-task-relabel-path-owned": `this exact source path is owned by another ACTIVE repair program. Continue under its verified worker, record an aggregate_v2 close if it is abandoned, or use the stored standard close path for a legacy program. Relabelling the lane cannot abandon repair-path authority.`,
    "repair-worker-path-owner-conflict": `this exact source path is claimed by multiple active NO-GO repair programs. The ownership conflict fails closed; reconcile those programs before any worker writes the path.`,
    "repair-brief-changed": `the persisted repair brief no longer matches the bytes the worker verified. Restore or reconfirm the intended brief, then run \`--verify\` again before writing source.`,
    "repair-dispatch-invalid": `the exact repair dispatch could not be appended to the durable controller after nonce adjudication. No worker authority was issued.`,
    "kit-config-malformed": `${path.join(KIT_CONFIG)} is present but MALFORMED (${bad}). This dispatch is BLOCKED (fail-closed) — corrupt config must never silently narrow a control's scope. Repair this config in place, preserve its other valid fields, and read it back.`,
    "ledger-error": `the dispatch was otherwise satisfied, but its audit row could not be appended to ${LEDGER} (symlinked, unreadable, a corrupt row, or a missing trailing newline). This control fails CLOSED when it cannot record a trace — re-declaring will not clear it; fix that file.`,
  }[state] ?? `sidecar state is ${state}.`;
  const base = state === "kit-config-malformed" || state === "ledger-error"
    ? head + why : head + why + " " + RITUAL;
  return base;
}

function emitDeny(reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason },
  }));
}

// ------------------------------------------------------------------ entry

// A NOTICE is not a deny. It rides the same PreToolUse channel `guard-gate-ladder` uses to speak
// without blocking, and it exists for exactly one case: this control admitting, in the transcript,
// that it could not see. A relief taken silently is indistinguishable from a control that passed.
function emitNotice(reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: reason },
  }));
}

export function main({ stdin = process.stdin, cwd = process.cwd(), emit = emitDeny,
  notice = emitNotice, exit = (c) => process.exit(c) } = {}) {
  let raw = "";
  stdin.on("data", (d) => (raw += d));
  stdin.on("end", () => {
    let input;
    // CANNOT READ THE PAYLOAD ⇒ CANNOT SEE THE DISPATCH. The reference this was modelled on allowed
    // here, reasoning that a broken payload is the harness's defect. But an unparseable payload is
    // exactly the shape a bypass takes, and this same `exit(0)` was one of three fail-opens removed
    // from guard-cross-repo-writes. Deny is also cheap in the direction that matters: this hook binds a
    // narrow slice of tools, so failing closed on an unreadable payload cannot brick ordinary work.
    try { input = JSON.parse(raw); } catch {
      emit(`guard-brief-rung.mjs blocked this call: its hook payload could not be parsed, so the dispatch it names could not be read. This guard fails CLOSED on a call it cannot see — an unreadable payload is not evidence that nothing was dispatched. ${RITUAL}`);
      return exit(0);
    }

    const root = resolveProjectRoot(input) || cwd;
    const patchBase = resolvePatchBase(input, root);
    const config = loadBriefConfig(root);
    const locate = ownerLocator({ root, patchBase, declaredRoots: config.worktreeRoots ?? [] });

    // The config that governs a checkout: the project's alone for its own files; for a worktree, the
    // brief directories of BOTH, and either one malformed fails closed.
    const configs = new Map([[root, config]]);
    const configAt = (at) => {
      if (!configs.has(at)) {
        const own = loadBriefConfig(at);
        configs.set(at, !config.ok ? config
          : !own.ok ? { ...own, configRoot: at }
            : { ...own, briefPathDirs: config.briefPathDirs.concat(own.briefPathDirs) });
      }
      return configs.get(at);
    };

    const dispatches = [];
    const sourceTargets = [];
    if (input?.tool_name === "SendMessage" || input?.tool_name === "mcp__codex_app__send_message_to_thread" ||
        input?.tool_name === "mcp__ccd_session_mgmt__send_message") {
      // Session chat, not a dispatch (v2.37.0): nothing stands between an Architect and its PM.
      return exit(0);
    } else if (isSendTool(input?.tool_name)) {
      const dest = input?.tool_input?.session_id;
      // A send whose destination cannot be read still owes the rung — it is positively send-shaped.
      // `<unreadable-destination>` can never equal a sidecar's target, so it denies, which is the
      // correct direction for a dispatch this guard cannot identify.
      dispatches.push({ kind: "send", target: typeof dest === "string" && dest ? dest : "<unreadable-destination>" });
    } else {
      const seen = new Set();
      for (const place of placedTargets(input, locate)) {
        const governing = configAt(place.at);
        // A verified checkout's own bootstraps are never source writes; an unverified directory has
        // no checkout whose repair receipt could authorize one (the lane guard blocks its code).
        const isSource = place.kind !== "unverified" && !WRITE_BOOTSTRAP.has(place.rel);
        if (!governing.ok) {
          // A corrupt config cannot say a write is OUT of scope — and evaluating it against the
          // DEFAULTS is not fail-closed, it only looks like it. An adopter who configured
          // `dispatches/` loses enforcement on exactly their brief directory at exactly the moment
          // their config broke. So when the brief-path question is unanswerable, every markdown
          // write outside the shipped instruction roots is treated as POSSIBLY a brief and denied.
          // Loud and over-broad is the correct direction here, and the remediation names the file.
          if (mayBeBrief(place)) {
            emit(denyReason("kit-config-malformed", { dispatch: { kind: "brief", target: dispatcherPlace(place, root).rel }, config: governing }) +
              (place.kind === "project" ? "" : ` The malformed file is ${path.join(governing.configRoot ?? root, KIT_CONFIG)}.`));
            return exit(0);
          }
          if (isSource) sourceTargets.push(place);
        } else if (isBriefAt(place, governing.briefPathDirs)) {
          // One rung per brief. Its target is repo-relative in the project and absolute anywhere else.
          const brief = dispatcherPlace(place, root, writtenContent(input));
          if (!seen.has(brief.rel)) { seen.add(brief.rel); dispatches.push({ kind: "brief", target: brief.rel, place: brief }); }
        } else if (isSource) {
          sourceTargets.push(place);
        }
      }
    }

    // Controller OFF (default; the config parsed, `repairController` is not true, and an ABSENT key has no repair
    // ledger to preserve): no ledger is read,
    // the controller has an empty history, and no source write is admission-checked. A malformed config
    // (`config.ok` false) never reaches this branch, so it keeps the controller ON. Every other check
    // below is unchanged. For a worktree's SOURCE writes it is off only when the project AND that worktree
    // both say so; a dispatch reads only the writer's switch.
    const offUnder = (c, at) => c.ok && !c.repairController &&
      (c.repairControllerSet || !ledgerKeepsControllerOn(at));
    // Everything a verdict reads belongs to ONE checkout, and is read once per call.
    const checkouts = new Map();
    const checkoutAt = (at) => {
      if (checkouts.has(at)) return checkouts.get(at);
      let sidecar, ageMin;
      try {
        const ls = lstatSync(path.join(at, SIDECAR));
        if (ls.isSymbolicLink() || !ls.isFile()) sidecar = null;
        else {
          const st = statSync(path.join(at, SIDECAR));
          ageMin = (Date.now() - st.mtimeMs) / 60_000;
          try { sidecar = JSON.parse(readFileSync(path.join(at, SIDECAR), "utf8")); } catch { sidecar = null; }
        }
      } catch (e) {
        // ENOENT is a true "the rung has not run". Any other IO error means the sidecar EXISTS and
        // cannot be read, which must not read as absent — but both directions deny here anyway, so
        // the distinction serves the MESSAGE, which is what the author acts on.
        sidecar = e && e.code === "ENOENT" ? undefined : null;
      }
      const controllerOff = offUnder(config, at) && (at === root || offUnder(loadBriefConfig(at), at));
      const controller = controllerOff
        ? { ok: true, events: [], aggregate_events: [], observed_overrides: [] }
        : loadRepairEventsForProject(at);
      // Announced on EVERY deny surface below, not one: a control reading an override-selected
      // subject must say so wherever it refuses, or the operator debugs the wrong tree.
      const overrides = controller.observed_overrides?.length
        ? ` Git location overrides observed in this environment: ${controller.observed_overrides.join(", ")} — the control reads the subject THEY select, which may not be the tree you meant.`
        : "";
      const checkout = { sidecar, ageMin, taskId: loadTaskId(at), controllerOff, controller, overrides };
      checkouts.set(at, checkout);
      return checkout;
    };

    // A repair receipt becomes worker authority only after explicit `--verify` records this exact
    // session. The already-registered write hook then rechecks the current candidate, persisted
    // brief bytes, and EACH target against the receipt's authorized path set. Task-lane and sidecar
    // writes are the two bootstraps: requiring an admission to create its own identity or input
    // would be a circular control. Shell writes remain outside this tool-bound tripwire, disclosed
    // in the header rather than hidden behind a universal claim.
    // ONE emission per run. The harness reads stdout as a single JSON object, so a notice followed
    // by a deny must fold into the deny's reason — two objects on one stream is a parse failure
    // wearing a disclosure's name. A pending notice flushes alone only when nothing denies.
    let pendingNotice = null;
    const say = (reason) => emit(pendingNotice ? `${pendingNotice}\n\n${reason}` : reason);
    const finish = () => { if (pendingNotice) notice(pendingNotice); return exit(0); };
    const blind = [];
    for (const place of sourceTargets) {
      const { controllerOff, controller, taskId, overrides } = checkoutAt(place.at);
      if (controllerOff) continue;
      // THE ONE SANCTIONED RELIEF, and it is stated out loud rather than taken quietly. A tree in
      // which the control's own walk finds no `.git` above it and no Git location override has no
      // subject THE CONTROL CAN SEE, so denying every write there would be a pure false positive.
      // What it may say about that state is bounded by what a walk can prove: absence in its view,
      // never absence in the world — a spoofed location reads a different subject while the real
      // one stands. It is the consumer, not the controller, that takes the relief:
      // `loadRepairEventsForProject` still fails closed, and this is the single visible place that
      // reads its verdict as "blind" instead of "violated". Anything else — a ledger that exists
      // and cannot be read, git off the PATH inside a real repo — still denies.
      if (controller.state === "repair-ledger-no-subject") {
        blind.push(place);
      } else if (!controller.ok) {
        say(denyReason(controller.state, { dispatch: { kind: "source", target: place.rel } }) + placeNote(place, root) + overrides);
        return exit(0);
      } else {
        const admitted = verifyRepairWorkerWrite({
          task_id: taskId, session_id: input?.session_id, target: place.rel,
        }, { projectRoot: place.at });
        if (!admitted.ok) {
          say(denyReason(admitted.state, { dispatch: { kind: "source", target: place.rel } }) + placeNote(place, root) + overrides);
          return exit(0);
        }
      }
    }
    if (blind.length) {
      pendingNotice = (`the repair-round control is BLIND here: it found no Git repository at or above ` +
        `${blind[0].at} and no Git location override, so it can SEE no repair ledger to enforce — ` +
        `blindness is a property of what this control can see, never of what can exist, and a ` +
        `subject it cannot see is not proven absent. ${blind.length} source write(s) in ` +
        `this call are UNCHECKED BY IT — they proceed only if nothing else denies. If you ` +
        `expected this tree to be governed, the hook is running somewhere you did not intend.`);
    }

    if (!dispatches.length) return finish();  // no brief/send dispatch owes the verification rung

    // JUDGE THE SIDECAR FIRST — every dispatch, before anything touches the trail. A patch envelope
    // is applied as a unit, so deciding on the first match would let a second brief in the same
    // envelope ride the first one's sidecar.
    // In a tree where the control can SEE no subject, a BUILD brief is ordinary work — evaluate
    // against an empty history rather than denying on a ledger that cannot exist in view. Repair
    // declarations still refuse (they bind ledger events that are absent).
    const verdicts = dispatches.map((d) => {
      const at = d.place?.at ?? root;   // the writer's root for every dispatch (see dispatcherPlace)
      const checkout = checkoutAt(at);
      const { controller } = checkout;
      const noSubject = controller.state === "repair-ledger-no-subject";
      return { d, at, checkout, v: sidecarState(checkout.sidecar, {
        ageMin: checkout.ageMin ?? 0, sessionId: input?.session_id, dispatch: d,
        events: controller.ok ? controller.events : (noSubject ? [] : null),
        aggregateEvents: controller.ok ? controller.aggregate_events : (noSubject ? [] : null), taskId: checkout.taskId,
      }) };
    });
    const blocked = verdicts.find(({ v }) => !ALLOW_STATES.has(v.state));
    if (blocked) {
      const { sidecar, controllerOff, overrides } = blocked.checkout;
      say(denyReason(blocked.v.state, {
        dispatch: blocked.d,
        detail: blocked.v.named ?? (blocked.v.ageMin !== undefined ? Math.abs(Math.round(blocked.v.ageMin)) : undefined),
      }) + placeNote(blocked.d.place, root) + overrides + (controllerOff && sidecar?.dispatch_kind === "repair"
        ? ` The repair-round controller is OFF in this repo: \`repairController\` is not true in ${KIT_CONFIG}, so a repair declaration has no ledger to bind. Set it to true to opt in, or send a plain build brief.`
        : ""));
      return exit(0);
    }

    // APPEND, THEN ADJUDICATE. Consumption is a property of the TRAIL's append order, not of a lock
    // beside it. Each attempt writes its own row carrying a unique token, then reads back: the FIRST
    // attempt row bearing this nonce wins. A loser's ATTEMPT row is already in the trail and stays
    // there, and a `deny` resolution is appended on top of it WHEN THE TRAIL IS WRITABLE — if that
    // second append fails the call still denies (fail-closed), but the trail then shows an
    // unresolved attempt rather than an explicit refusal. Stated precisely because the broader
    // claim — 'every loser leaves a legible refusal' — is not true on that I/O-failure path.
    // There is no critical section to serialise, so there is nothing to leave behind.
    const attempt = `${process.pid}-${createHash("sha256").update(`${process.pid}:${Date.now()}:${Math.random()}`).digest("hex").slice(0, 12)}`;

    for (const { d, v, at, checkout } of verdicts) {
      const { sidecar } = checkout;
      const ledgerError = () => { say(denyReason("ledger-error", { dispatch: d }) + placeNote(d.place, root)); return exit(0); };
      // A STATUS-DECLARED send consumes nothing — it presented no receipts, so it claims no nonce and
      // needs no adjudication. One row, and it is the legible declaration the Owner counts.
      if (v.state === "status-declared") {
        if (!writeLedger(at, { decision: "allow", state: v.state, kind: d.kind, target: d.target,
          sessionId: input?.session_id ?? "", cls: "status" })) {
          return ledgerError();
        }
        continue;
      }

      if (!writeLedger(at, { decision: "attempt", state: v.state, kind: d.kind, target: d.target,
        sessionId: input?.session_id ?? "", checks: v.checks, cls: "load-bearing",
        nonce: sidecar.nonce, attempt, repair: v.repair })) {
        return ledgerError();
      }

      const rows = ledgerRows((() => {
        try { return readFileSync(path.join(at, LEDGER), "utf8"); } catch { return undefined; }
      })());
      if (rows === null) { say(denyReason("adjudication-unreadable", { dispatch: d })); return exit(0); }
      const ruling = adjudicateFirst(rows, sidecar.nonce, attempt);
      if (!ruling.won) {
        // Our attempt row is already in the trail and stays there as the refusal's own record.
        // The row's state matches the EMITTED refusal — an unreadable adjudication must not be
        // logged as a spent rung (the trail lied about why on that path).
        if (!writeLedger(at, { decision: "deny",
          state: ruling.reason === "no-attempt-row" ? "adjudication-unreadable" : "rung-already-spent", kind: d.kind,
          target: d.target, sessionId: input?.session_id ?? "", cls: "load-bearing",
          nonce: sidecar.nonce, attempt })) {
          return ledgerError();
        }
        say(denyReason(ruling.reason === "no-attempt-row" ? "adjudication-unreadable" : "rung-already-spent",
          { dispatch: d, detail: ruling.winner }));
        return exit(0);
      }
      if (!writeLedger(at, { decision: "allow", state: v.state, kind: d.kind, target: d.target,
        sessionId: input?.session_id ?? "", checks: v.checks, cls: "load-bearing",
        nonce: sidecar.nonce, attempt, repair: v.repair })) {
        return ledgerError();
      }
    }
    return finish();
  });
}

// isMain guard, realpath'd on BOTH sides: /tmp is a symlink to /private/tmp on macOS, and without
// this an importing TEST would RUN the guard and consume its own stdin (lesson 32).
const entry = process.argv[1]
  ? (() => { try { return realpathSync(process.argv[1]); } catch { return path.resolve(process.argv[1]); } })()
  : null;
if (entry && entry === fileURLToPath(import.meta.url)) main();
