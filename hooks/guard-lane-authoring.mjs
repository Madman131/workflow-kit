#!/usr/bin/env node
// .claude/hooks/guard-lane-authoring.mjs — PreToolUse(Write|Edit|MultiEdit|NotebookEdit).
//
// WHY THIS EXISTS: core/MULTI_AGENT.md — "Task-lane declaration" says "a prompt is not a control".
// The declaration is prose until a deterministic layer checks that one exists. This hook makes an
// undeclared code write visible at the point it is attempted.
//
// WHAT IT DOES (enforce, never classify — the IO rule): it enforces the DECLARED task disposition
// for source/config code paths. Declarations are session/task-bound and name exactly one route:
// `in-thread` (with the tier) or `exempt` (with a ledgered reason). The retired `lane` route is
// REFUSED with an explicit `lane-retired` state, never a fall-through to "malformed".
//
// WHICH CHECKOUT (v2.48.0): each target is judged against the checkout that OWNS it, not only the
// project dir (payload-targets.mjs resolveOwner). A write into a `git worktree` of this repository,
// wherever it is, is gated by THAT worktree's declaration and ledger; a gated write under a declared
// `worktreeRoots` entry that is not such a worktree is denied. Both the spelled path and the physical
// path (symlinks followed, dangling ones included) are judged, and a deny from either wins. Before
// this, such a write was "outside the repo" and SKIPPED: a fail-open in the layout the method asks for.
//
// HONEST LIMITS (tripwire, not fortress): it binds only Write/Edit-family TOOLS. Bash redirection
// and codex exec writes are not covered, the same accepted class as guard-cross-repo-writes. It
// cannot distinguish the main session from subagents, so it gates the superset. A declaration is
// self-declared: a wrong semantic classification is visible in the ledger, not proven false here.
// Ledger IO fails closed so an exemption cannot proceed without its required trace.

import { createHash } from "node:crypto";
import { closeSync, existsSync, fsyncSync, lstatSync, openSync, readFileSync, statSync, writeSync } from "node:fs";
import path from "node:path";
import {
  crossesSymlink, extractTargets, physicalPath, repoContext, resolveOwner, resolvePatchBase, resolveProjectRoot,
} from "./payload-targets.mjs";

const DECLARATION = path.join(".claude", "task-lane.json");
const LEDGER = path.join(".claude", "lane-ledger.jsonl");
const TASK_ID_RE = /^[a-z0-9][a-z0-9-]{2,79}$/;
const CODE_EXT_RE = /\.(?:bash|c|cc|cfg|cjs|conf|cpp|cs|css|dart|exs?|fish|fsx?|go|gradle|graphql|gql|groovy|h|htm|html|ini|ipynb|java|js|json|jsx|kts?|less|lua|m|mjs|mm|php|pl|pm|proto|py|r|rb|rs|scala|scss|sh|sol|sql|svelte|swift|tf|tfvars|toml|ts|tsx|vue|ya?ml|zig)$/i;
const CODE_BASENAME_RE = /^(?:\.[^./][^/]*|bun\.lockb?|Cargo\.lock|composer\.lock|Dockerfile(?:\..*)?|.*\.Dockerfile|Gemfile\.lock|GNUmakefile|Makefile|npm-shrinkwrap\.json|package-lock\.json|Pipfile\.lock|pnpm-lock\.ya?ml|poetry\.lock|Procfile|requirements(?:-[^/]+)?\.txt|uv\.lock|yarn\.lock)$/i;
const GOVERNED_CONTROL_TREE_RE = /^\.(?:agents|claude|codex)\//i;
const EXEMPT_REASONS = new Set(["codex-down", "codex-quota", "trivial-edit"]);

// [P] KIT PARAMETERIZATION — the source-tree dirs are the ONLY repo-shaped data in this hook. They
// come from .claude/kit.config.json (a [G] binding `init` writes), UNIONed onto portable defaults,
// so the MECHANISM copies verbatim and only the DATA is per-repo. A MALFORMED config FAILS CLOSED
// (blocks a gated write below) — a mis-parameterized deny-set must never fail open (blueprint
// § Phase 6). EXECUTED_PATH_RE is built per-invocation in the handler from loadKitConfig();
// declared `let` here so isGatedPath closes over it. (The `laneRiskTokens` family died with the
// retired `lane` route: an older adopter's config may still CARRY the key, and it is IGNORED — a
// field no control reads cannot make a control fail open — but a structurally corrupt file still
// blocks.)
const KIT_CONFIG = path.join(".claude", "kit.config.json");
// Portable default source-tree roots (the generic set — no repo-specific dir like `pil`).
const DEFAULT_EXECUTED_PATH_DIRS = [".github", "bin", "config", "lib", "ops", "schema", "schemas", "src", "tools", "vendor"];
let EXECUTED_PATH_RE;

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
// Single path segment (no `/`), non-empty — a config value that is not this is malformed, not silently dropped.
function isSegmentArray(v) {
  return Array.isArray(v) && v.every((s) => typeof s === "string" && s.length > 0 && !s.includes("/"));
}
// Absent config ⇒ defaults-only (a legitimate minimal state). Present-but-corrupt ⇒ { ok:false } so the
// handler fails CLOSED on a gated write. Partial config (one field absent) is fine (⇒ that field empty).
function loadKitConfig(projectRoot) {
  const file = path.join(projectRoot, KIT_CONFIG);
  let st;
  try { st = lstatSync(file); }
  catch (e) {
    // ONLY a truly-absent file (ENOENT) falls back to defaults. A permission/IO error (EACCES/EIO/…)
    // means the config EXISTS but cannot be read — FAIL CLOSED (INVARIANTS rule 5: cannot-read-input ⇒
    // abstain, never green), never silently drop the repo-specific deny families.
    if (e && e.code === "ENOENT") return { ok: true, executedPathDirs: [], worktreeRoots: [] };
    return { ok: false };
  }
  // A SYMLINKED (or non-regular) config is FAIL-CLOSED, not treated as absent: a dangling symlink
  // would otherwise read as "absent ⇒ defaults" and silently DROP the repo-specific deny families
  // (a fail-open), and a symlink to an external file is config injection. Matches pre-commit's and
  // check-doc-size's handling of the declaration file.
  if (st.isSymbolicLink() || !st.isFile()) return { ok: false };
  let parsed;
  try { parsed = JSON.parse(readFileSync(file, "utf8")); } catch { return { ok: false }; }
  if (!isPlainObject(parsed)) return { ok: false };
  // Read since v2.48.0, so validated: an unreadable root list cannot say which paths it covers. EACH
  // field is judged on its own, and a VALID root list is returned even when a sibling is malformed:
  // dropping it would read a gated write under a declared root as outside every checkout and SKIP it,
  // while guard-cross-repo-writes, which reads only the roots, allows it.
  const roots = parsed.worktreeRoots === undefined ? [] : parsed.worktreeRoots;
  const rootsOk = Array.isArray(roots) && roots.every((r) => typeof r === "string" && r.length > 0 && path.isAbsolute(r));
  const dirs = parsed.executedPathDirs === undefined ? [] : parsed.executedPathDirs;
  const dirsOk = isSegmentArray(dirs);
  // Any other key — including a legacy `laneRiskTokens` left by a pre-v1.5 adopt — is deliberately
  // NOT validated here: this hook no longer reads it, and a field a control does not use cannot make
  // that control fail open. Structural corruption (handled above) still fails closed.
  return { ok: rootsOk && dirsOk, executedPathDirs: dirsOk ? dirs : [], worktreeRoots: rootsOk ? roots : [] };
}
function buildExecutedPathRe(dirs) {
  return new RegExp("^(?:" + dirs.map(escapeRe).join("|") + ")/", "i");
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
}

// The config-INDEPENDENT "definitely not gated" set — docs/memory + the declaration/ledger files.
// On a MALFORMED config, EXECUTED_PATH_RE cannot be trusted to identify a config-gated source dir, so
// the handler blocks everything NOT in this static set (fail closed) instead of relying on isGatedPath.
function isStaticallySafe(rel) {
  const folded = rel.toLowerCase();
  return folded === DECLARATION || folded === LEDGER || folded.startsWith("docs/") || folded.startsWith("memory/");
}
function isGatedPath(rel) {
  const folded = rel.toLowerCase();
  if (isStaticallySafe(rel)) return false;
  return CODE_EXT_RE.test(rel) || CODE_BASENAME_RE.test(path.posix.basename(rel)) ||
    EXECUTED_PATH_RE.test(rel) || folded.startsWith("scripts/") || folded.startsWith("tests/") ||
    GOVERNED_CONTROL_TREE_RE.test(rel) || !path.posix.basename(rel).includes(".");
}

function declarationHash(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function declarationState(projectRoot, sessionId) {
  const file = path.join(projectRoot, DECLARATION);
  // A symlinked / non-regular declaration is FAIL-CLOSED (malformed), matching the pre-commit hook and
  // the kit.config.json loader: a symlinked declaration must not authorize writes via an external file,
  // and an unreadable one must not read as "undeclared". Only ENOENT is a true "undeclared".
  let dstat;
  try { dstat = lstatSync(file); }
  catch (e) { if (e && e.code === "ENOENT") return { state: "undeclared" }; return { state: "malformed" }; }
  if (dstat.isSymbolicLink() || !dstat.isFile()) return { state: "malformed" };

  let declaration;
  try {
    declaration = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return { state: "malformed" };
  }
  if (!isPlainObject(declaration)) return { state: "malformed" };

  const maxAgeHours = declaration.maxAgeHours === undefined ? 24 : declaration.maxAgeHours;
  if (typeof maxAgeHours !== "number" || !Number.isFinite(maxAgeHours) || maxAgeHours <= 0 || maxAgeHours > 168) {
    return { state: "malformed" };
  }

  try {
    if (Date.now() - statSync(file).mtimeMs > maxAgeHours * 3600_000) return { state: "stale" };
  } catch {
    return { state: "malformed" };
  }

  if (typeof sessionId !== "string" || !sessionId) return { state: "missing-session" };
  if (declaration.sessionId !== sessionId) return { state: "session-mismatch" };
  if (typeof declaration.taskId !== "string" || !TASK_ID_RE.test(declaration.taskId)) return { state: "malformed" };

  // RETIRED with the cost-inversion build lane (doctrine at kit v1.4.0, mechanism at v1.5.0). An
  // explicit state, not a fall-through to "malformed": the agent must be told the route is GONE,
  // not that its JSON is wrong.
  if (declaration.mode === "lane") return { state: "lane-retired", taskId: declaration.taskId, sessionId };
  if (declaration.mode === "in-thread") {
    if (["T0", "T1", "T2", "T3"].includes(declaration.tier)) {
      return {
        state: `in-thread:${declaration.tier}`,
        taskId: declaration.taskId,
        sessionId,
        declarationHash: declarationHash({
          mode: "in-thread",
          sessionId,
          taskId: declaration.taskId,
          tier: declaration.tier,
          maxAgeHours,
        }),
      };
    }
    return { state: "malformed" };
  }
  // An exemption declares WHICH SEAT is unavailable, which says nothing about how risky the work is.
  // Before v1.5.0 `exempt` was the one route that carried no tier, so the reason set (all about review-seat
  // availability) silently selected the mode that skipped tier declaration — a category error. The tier is
  // now required exactly as `in-thread` requires it. An OLD tier-less exemption is NOT grandfathered: it
  // gets its own explicit state so the remediation can name the offending field. That ONE state covers
  // BOTH polarities — absent, and present-but-invalid — so its deny text and its ledger row must both
  // say so rather than assert "missing" (see the deny string and `declaredTier` below).
  if (declaration.mode === "exempt") {
    if (!EXEMPT_REASONS.has(declaration.reason)) return { state: "malformed" };
    if (!["T0", "T1", "T2", "T3"].includes(declaration.tier)) {
      // Carry the REJECTED value through so the ledger can name it. Absent stays `undefined`, which
      // is what keeps "no tier at all" and "tier: T9" distinguishable in the audit trail.
      return { state: "exempt-tier-missing", tier: declaration.tier, taskId: declaration.taskId, sessionId };
    }
    return {
      state: "exempt",
      reason: declaration.reason,
      tier: declaration.tier,
      taskId: declaration.taskId,
      sessionId,
      declarationHash: declarationHash({
        mode: "exempt",
        sessionId,
        taskId: declaration.taskId,
        reason: declaration.reason,
        tier: declaration.tier,
        maxAgeHours,
      }),
    };
  }
  return { state: "malformed" };
}

// ONE NAMED OBJECT, NOT A POSITIONAL LIST. This gained a `tier` beside an existing optional
// `reason`, and a widened positional list is a known failure class (core/INVARIANTS.md): a stale
// call into the widened signature shifts every later field, and because a PreToolUse hook binds the
// instant it is saved, the shifted row lands in a real append-only audit file. Named fields cannot
// shift, and a missing one is `undefined` rather than the value of its neighbour.
function writeLedger(projectRoot, { decision, state, reason, tier, rel, taskId, sessionId, hash }) {
  const ledger = path.join(projectRoot, LEDGER);
  let fd;
  try {
    // A SYMLINKED ledger would send the append (and any exemption's audit row) OUTSIDE the repo. Reject
    // it (fail closed → the caller denies). ENOENT is fine — the O_APPEND open creates a regular file.
    try { const ls = lstatSync(ledger); if (ls.isSymbolicLink() || !ls.isFile()) return false; }
    catch (e) { if (e && e.code !== "ENOENT") return false; }
    let previous;
    if (existsSync(ledger)) {
      const existing = readFileSync(ledger, "utf8");
      if (existing.length > 0 && !existing.endsWith("\n")) return false;
      const rows = existing.split("\n").filter(Boolean);
      const parsed = [];
      for (const row of rows) {
        try {
          const value = JSON.parse(row);
          if (!isPlainObject(value)) return false;
          parsed.push(value);
        } catch {
          return false;
        }
      }
      previous = parsed.at(-1); // Dedupe deliberately examines only the last valid row.
    }
    // A DENY carries the REJECTED tier, or the trail says "missing" about a file that visibly
    // carried `tier:"T9"` — the audit-trail twin of the deny string's honesty rule. This is
    // unvalidated declaration input landing in an append-only audit file, so it is BOUNDED; but the
    // bound must not resurrect the very defect this field exists to fix, in two ways a first cut
    // got wrong:
    //   · TYPE — `tier: 7` is a value that was PRESENT and rejected. A `typeof === "string"` test
    //     dropped it, so the row was indistinguishable from a genuinely tier-less one and then
    //     deduped away against it. Any non-undefined value is rendered via JSON, which keeps
    //     `7` / `null` / `{}` distinct from absent (only an ABSENT key yields `undefined`).
    //   · COLLISION — a bare truncation mapped two DIFFERENT rejected values sharing a prefix onto
    //     one string, so the second deny was swallowed as a repeat. Truncation is therefore marked
    //     and carries a digest of the FULL value, so distinct inputs stay distinct in the key.
    // A non-string carries a TYPE MARKER so `7` and `"7"` stay distinct rows. Residual, accepted and
    // bounded: a string crafted to equal a marker form (`7 (number)`) collides with that value. It
    // costs one swallowed DENY row on a declaration written to do exactly that, and the alternative
    // — JSON-quoting every value — makes the field the Owner reads noisier for a hostile case that
    // gains nothing (the write is denied either way).
    let declaredTier;
    if (state === "exempt-tier-missing" && tier !== undefined) {
      const text = typeof tier === "string"
        ? tier
        : `${JSON.stringify(tier)} (${tier === null ? "null" : Array.isArray(tier) ? "array" : typeof tier})`;
      declaredTier = text.length <= 32
        ? text
        : `${text.slice(0, 32)}…truncated,sha256:${createHash("sha256").update(text).digest("hex").slice(0, 16)}`;
    }
    // `declaredTier` MUST be in the dedupe key. It is the only field distinguishing a tier-less deny
    // from a `T9` deny — same state, decision, task, session and path, and no hash on either — so
    // without it the second row is silently swallowed as a repeat and the trail loses the value it
    // exists to record.
    // `tier` is in the key for a DIFFERENT reason: the UPGRADE case. A row written by the previous
    // version carries no `tier` but an identical hash, so on the hash alone it would satisfy this
    // key forever and suppress the first row that would have carried the clear-text tier — leaving
    // the Owner's spot-check looking at a tier-less exempt row precisely after upgrading to get one.
    if (previous?.state === state && previous?.decision === decision && previous?.reason === reason &&
      previous?.taskId === taskId && previous?.sessionId === sessionId && previous?.path === rel &&
      previous?.declarationHash === hash && previous?.declaredTier === declaredTier &&
      previous?.tier === (state === "exempt" ? tier : undefined)) {
      return true;
    }

    const row = { ts: new Date().toISOString(), decision, state, taskId, sessionId, path: rel };
    if (hash) row.declarationHash = hash;
    // Clear-text tier as well as the hash: the Owner spot-checks the ledger, and an opaque hash is
    // not a tier of record. The hash already covers it, so an ALLOW adds no dedupe field.
    if (state === "exempt") { row.reason = reason; row.tier = tier; }
    if (declaredTier !== undefined) row.declaredTier = declaredTier;
    // One O_APPEND write prevents concurrent hook processes from replacing one another's rows.
    // fsync makes an allowed exemption fail closed unless its local audit row reaches disk.
    fd = openSync(ledger, "a", 0o600);
    const line = `${JSON.stringify(row)}\n`;
    if (writeSync(fd, line) !== Buffer.byteLength(line)) return false;
    fsyncSync(fd);
    return true;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* the write result already determines allow/deny */ }
    }
  }
}

// `projectRoot` is the checkout whose declaration and ledger apply: the OWNER of the blocked target.
// `configRoot` is where the malformed config sits, which may be the project rather than the owner.
function deny(projectRoot, rel, state, sessionId, envelopeNote = "", configRoot = projectRoot) {
  if (state === "worktree-unverified" || state === "unresolvable-path") {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: (state === "worktree-unverified"
          ? `guard-lane-authoring.mjs blocked ${rel}: declaration state is worktree-unverified. The path is under a declared worktreeRoots entry but is NOT inside a verified git worktree of this repository (${projectRoot}), so no declaration can authorize it and this code write is BLOCKED (fail-closed). ` +
            `Cure: for SCRATCH files, use your session scratchpad directory, not a declared worktree root. For REPOSITORY work, use a real git worktree of this repository: create one with \`git worktree add\` (fix a moved one with \`git worktree repair\`), then declare in THAT worktree's ${DECLARATION}. ` +
            `If the files belong to ANOTHER repository, write them from a session whose project dir is that repository. ` +
            `This deny is ledgered to ${path.join(projectRoot, LEDGER)}.`
          : `guard-lane-authoring.mjs blocked ${rel}: declaration state is unresolvable-path. Which file this write would land in, or which checkout owns it, could not be established (a symlink loop or an unreadable component), so it is BLOCKED (fail-closed). Fix the path; no declaration changes this.`) + envelopeNote,
      },
    }));
    return;
  }
  const session = typeof sessionId === "string" && sessionId ? sessionId : "<hook-session-id>";
  if (state === "kit-config-malformed") {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          `guard-lane-authoring.mjs blocked ${rel}: ${path.join(configRoot, KIT_CONFIG)} is present but ` +
          `MALFORMED (not valid JSON, not an object, executedPathDirs is not an array of non-empty ` +
          `path segments, or worktreeRoots is not an array of non-empty absolute paths). ` +
          `This code write is BLOCKED (fail-closed) — a corrupt repo-specific deny-set ` +
          `must never silently permit writes. Remediate by fixing that file to shape ` +
          `\`{"executedPathDirs":["<dir>"]}\` (optional), by deleting it to fall back to the kit's ` +
          `portable defaults, or by re-running \`node bin/init.mjs\`.` + envelopeNote,
      },
    }));
    return;
  }
  // A write whose TARGET could not be read at all (v2.1). Distinct from every declaration state
  // below: nothing about the task's declaration is wrong here — the payload is. Its remediation is
  // therefore about the PATCH, not about `task-lane.json`, and printing the declaration routes
  // would send the reader to fix a file that is already correct.
  if (state === "malformed-patch-envelope") {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          `guard-lane-authoring.mjs blocked this write: it is a WRITE whose target paths could not ` +
          `be determined${envelopeNote ? ` — ${envelopeNote.trim()}` : ""}. This guard fails CLOSED on a write it cannot read: gating ` +
          `the targets it happened to parse and permitting the rest is a fail-open, and the dropped ` +
          `target is the one that matters. Re-issue the change as a patch envelope this guard can ` +
          `account for, or make the edit through a tool whose payload names its path.`,
      },
    }));
    return;
  }
  const reason =
    `guard-lane-authoring.mjs blocked ${rel}: declaration state is ${state}; this code write is BLOCKED. ` +
    `See core/MULTI_AGENT.md — "Task-lane declaration". ` +
    `Remediate by writing ${path.join(projectRoot, DECLARATION)} as ONE of the two DOCUMENTED routes: ` +
    `\`{"mode":"in-thread","sessionId":"${session}","taskId":"<kebab-task>","tier":"T0"|"T1"|"T2"|"T3"}\` · ` +
    `\`{"mode":"exempt","sessionId":"${session}","taskId":"<kebab-task>","reason":"codex-down"|"codex-quota"|"trivial-edit","tier":"T0"|"T1"|"T2"|"T3"}\`; ` +
    'New work uses T0/T1/T2. T3 is a historical declaration only; this self-report cannot establish its lineage. ' +
    'optional `"maxAgeHours"` defaults to 24. ' +
    'The declaration is session/task-bound and gitignored; each state change is appended and synced to ' +
    `${path.join(projectRoot, LEDGER)} for Owner spot-check.` +
    // BOTH POLARITIES. This state covers an ABSENT tier and a PRESENT-but-invalid one, and the
    // earlier text asserted only "MISSING" — false against a file visibly carrying `tier:"T9"`. A
    // control that misdescribes the input it just read teaches its reader to discount it.
    (state === "exempt-tier-missing"
      ? ' This exemption\'s `"tier"` is MISSING OR INVALID. Set `"tier":"T0"|"T1"|"T2"` for new work; `"T3"` requires independently proven historical lineage. Since kit v1.5.0 `exempt` declares one exactly as `in-thread` does: the reason names the unavailable SEAT, which says nothing about how risky the work is. A pre-v1.5 tier-less exemption is not grandfathered.'
      : "") +
    (state === "lane-retired"
      ? " The `lane` route was RETIRED with the cost-inversion build lane (doctrine at kit v1.4.0, mechanism at v1.5.0) — it is not an available route. Declare `in-thread` with the tier."
      : "") +
    (state === "stale"
      ? " A stale declaration is treated as absent — re-declare for the CURRENT task (the file's mtime is the staleness clock; rewriting it refreshes it)."
      : "") +
    envelopeNote;
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: reason,
    },
  }));
}

const ALLOW_STATES = ["in-thread:T0", "in-thread:T1", "in-thread:T2", "in-thread:T3", "exempt"];

// Returns judge(abs): the gated row for a write to that absolute path, or null when this guard has no
// say (outside every checkout it owns, or a path that is not gated).
function judgeFor({ projectRoot, projectConfig, sessionId }) {
  const repo = repoContext(projectRoot);
  const declaredRoots = projectConfig.worktreeRoots ?? [];   // kept even when a sibling field is malformed
  const checkouts = new Map();
  // Each owning checkout's declaration and config are read once per call.
  const checkout = (root) => {
    if (!checkouts.has(root)) {
      checkouts.set(root, {
        declaration: declarationState(root, sessionId),
        config: root === projectRoot ? projectConfig : loadKitConfig(root),
      });
    }
    return checkouts.get(root);
  };
  return (abs) => {
    const owner = resolveOwner(repo, abs, declaredRoots);
    // An out-of-repo target is not this control's business (guard-cross-repo-writes owns it), so it
    // is SKIPPED — not returned as an allow for the whole call, which is what a bare exit would do
    // to an envelope whose other targets are gated code.
    if (owner.kind === "outside") return null;
    const isWorktree = owner.kind === "worktree";
    // The project dir keeps its own spelling for the declaration and ledger it has always used.
    const root = isWorktree ? owner.root : projectRoot;
    const own = isWorktree ? checkout(root).config : projectConfig;
    // The deny families are the UNION of the project's and the owning checkout's: neither can narrow
    // the other. Defaults still IDENTIFY code when a config is unreadable.
    EXECUTED_PATH_RE = buildExecutedPathRe(DEFAULT_EXECUTED_PATH_DIRS
      .concat(projectConfig.ok ? projectConfig.executedPathDirs : [], own.ok ? own.executedPathDirs : []));
    const rel = owner.rel.split(path.sep).join("/");
    const configRoot = !projectConfig.ok ? projectRoot : !own.ok ? root : null;
    const place = `${physicalPath(isWorktree ? owner.root : projectRoot).path}\n${rel}`;

    // FAIL CLOSED on a corrupt config BEFORE the not-gated skip. On a malformed config
    // EXECUTED_PATH_RE falls back to defaults, so a path gated ONLY by a config-added source dir is
    // not identified as gated and would slip through the skip below (a fail-open). When the config
    // is unreadable we cannot trust that identification, so we block everything NOT statically safe
    // (only the docs/ and memory/ SUBTREES + the declaration + the ledger — config-independent).
    // Note this is broader than "docs proceed": a ROOT-level doc (README.md, LICENSE) and every code
    // path fail closed until the config is fixed.
    if (configRoot !== null && !isStaticallySafe(rel)) {
      // Ledger args exactly as the pre-v2.1 single-path branch wrote them: no taskId, no hash — the
      // declaration was never consulted, and inventing those fields would put a task's identity on a
      // row that says nothing about that task.
      return { key: place, rel, state: "kit-config-malformed", decision: "deny", root, worktree: isWorktree, configRoot, ledgerRoot: root, ledger: { rel, sessionId } };
    }
    if (owner.kind === "unverified") {
      // Classified relative to the declared root. Nothing here can be authorized: there is no
      // verified checkout whose declaration would count.
      if (!isGatedPath(rel)) return null;
      return { key: place, rel: abs, state: "worktree-unverified", decision: "deny", root: projectRoot, ledgerRoot: projectRoot, ledger: { rel: abs, sessionId } };
    }

    const symlinkPath = crossesSymlink(owner.root, path.join(owner.root, owner.rel));
    if (!symlinkPath && !isGatedPath(rel)) return null;

    const { declaration } = checkout(root);
    let state = declaration.state;
    let decision = ALLOW_STATES.includes(state) ? "allow" : "deny";
    if (symlinkPath) {
      state = "symlink-path";
      decision = "deny";
    }
    return {
      key: place, rel, state, decision, root, worktree: isWorktree, ledgerRoot: root,
      ledger: {
        rel,
        reason: declaration.reason,
        tier: declaration.tier,
        taskId: declaration.taskId,
        sessionId: declaration.sessionId ?? sessionId,
        hash: declaration.declarationHash,
      },
    };
  };
}

let raw = "";
process.stdin.on("data", (chunk) => { raw += chunk; });
process.stdin.on("end", () => {
  // PARSE FIRST, then resolve the root. The Codex lane sets no CLAUDE_PROJECT_DIR, and one of the
  // fallbacks resolveProjectRoot consults is the payload's own `cwd` (see its precedence note), so
  // the root cannot be settled before the payload is read. A payload that will not parse still needs
  // a root for its deny message, which is why that branch resolves with no input rather than
  // skipping the step.
  let input;
  try { input = JSON.parse(raw); } catch {
    deny(resolveProjectRoot(null), "<unknown-path>", "malformed-hook-input");
    process.exit(0);
  }
  const projectRoot = resolveProjectRoot(input);
  const projectConfig = loadKitConfig(projectRoot);
  // EVERY target this payload writes — one for a Claude `file_path`, possibly several for a Codex
  // `apply_patch` envelope (payload-targets.mjs). The three classes are kept DISTINCT here because
  // this hook's two pre-existing no-target states have different remediations and both must survive
  // byte-identically: `missing-hook-path` (no path keys at all) and `malformed-hook-path` (a key
  // present but unusable). The envelope failure is a THIRD thing — the declaration is fine and the
  // patch is not — so it gets its own state rather than being folded into "malformed".
  const sessionId = input?.session_id;
  const extraction = extractTargets(input);
  if (!extraction.ok) {
    deny(
      projectRoot, "<unknown-path>",
      extraction.shape === "apply_patch" ? "malformed-patch-envelope" : "malformed-hook-path",
      sessionId, extraction.shape === "apply_patch" ? ` ${extraction.reason}.` : "",
    );
    process.exit(0);
  }
  if (extraction.shape === "none") {
    deny(projectRoot, "<unknown-path>", "missing-hook-path", sessionId);
    process.exit(0);
  }

  // A RELATIVE target resolves against the APPLIER's working directory, not the repo root — they
  // differ whenever the session runs in a subdirectory, so resolving against the wrong base gates a
  // path that will never be written while the real one goes unchecked.
  const patchBase = resolvePatchBase(input, projectRoot);
  // Classify EVERY target before deciding anything. A patch envelope is applied as a unit, so a
  // per-target early exit would decide the whole call on whichever path happened to come first —
  // the fail-open a multi-target envelope is built to exploit.
  const gated = [];
  const judge = judgeFor({ projectRoot, projectConfig, sessionId });
  for (const target of extraction.targets) {
    const text = String(target);
    const unresolvable = () => ({
      rel: text, state: "unresolvable-path", decision: "deny", root: projectRoot, ledgerRoot: projectRoot,
      ledger: { rel: text, sessionId },
    });
    try {
      // TWO READINGS of one target, because the writer may take either: the path as spelled
      // (".." collapsed first) and the path the filesystem would follow (links first).
      const spelled = judge(path.resolve(patchBase, text));
      if (spelled?.decision === "deny") { gated.push(spelled); continue; }
      const landing = physicalPath(path.isAbsolute(text) ? text : `${patchBase}${path.sep}${text}`);
      if (!landing.ok) { gated.push(unresolvable()); continue; }
      const physical = judge(landing.path);
      if (spelled) gated.push(spelled);
      if (physical && (physical.decision === "deny" || !spelled || physical.key !== spelled.key)) gated.push(physical);
    } catch {
      // A crashed PreToolUse hook does not block, so an unexpected failure has to.
      gated.push(unresolvable());
    }
  }

  if (!gated.length) process.exit(0);

  // ONE LEDGER ROW PER TARGET, carrying the CALL's effective decision and that TARGET's own state.
  // The decision is the call's because the write is atomic: if any target denies, NOTHING is
  // written, so an `allow` row for a sibling path would record a permission that was never
  // exercised — the ledger's named consumer is the Owner's spot-check, and it must not read as
  // "this file was allowed through" when the file was never touched. The STATE stays per-target so
  // a symlinked path in an otherwise clean envelope is still identifiable as the cause.
  const callDecision = gated.some((g) => g.decision === "deny") ? "deny" : "allow";
  const unledgered = new Set();
  for (const g of gated) {
    const logged = writeLedger(g.ledgerRoot, { decision: callDecision, state: g.state, ...g.ledger });
    if (!logged) {
      // A fresh worktree has no .claude/ to hold a ledger. A DENY still reports the real reason
      // there, because that is what the reader must fix; an ALLOW that cannot be logged stays denied.
      if (callDecision === "deny" && !existsSync(path.join(g.ledgerRoot, ".claude"))) { unledgered.add(g); continue; }
      deny(g.ledgerRoot, g.rel, "ledger-error", sessionId);
      process.exit(0);
    }
  }
  if (callDecision === "deny") {
    const first = gated.find((g) => g.decision === "deny");
    const owner = first.worktree
      ? ` The target is in the worktree ${first.root} of this repository, so THAT worktree's declaration and ledger apply (the paths above), not ${projectRoot}'s.` +
        (unledgered.has(first) ? " It has no .claude/ directory yet, so this deny is not ledgered." : "")
      : "";
    const named = [...new Set(gated.map((g) => g.rel))];
    deny(first.root, first.rel, first.state, sessionId, owner + (
      named.length > 1
        ? ` This write names ${named.length} gated targets in ONE patch (${named.join(", ")}); a patch applies as a unit, so the whole call is blocked. Each target has its own ledger row.`
        : ""), first.configRoot);
  }
  process.exit(0);
});
