// workflow-kit — payload-targets.mjs. The ONE write-target extractor, shared by both write guards
// and by BOTH LANES. It is not itself a hook: it is registered nowhere and decides nothing.
//
// WHY IT EXISTS. A Claude write names its target in `tool_input.file_path`. A CODEX write does not
// have a `file_path` key at all — it is `tool_name: "apply_patch"` whose `tool_input.command` is a
// PATCH ENVELOPE that can carry MANY targets in one call. Ported unchanged into the Codex lane, the
// kit's write guards took their no-target branch: `guard-cross-repo-writes` ALLOWED EVERYTHING (an
// installed control that silently permits) and `guard-lane-authoring` denied every write including
// docs. Both failures are the same root cause — a guard reading a payload shape that never arrives.
//
// THE SEAM IS A RUNTIME BRANCH ON PAYLOAD SHAPE, NOT A PER-LANE COPY OF THE GUARD. One file installs
// to `.claude/hooks/` and `.codex/hooks/` byte-identically (pinned by an installed-tree equality
// test), so the two lanes cannot drift the way the origin repo's `.codex` hooks drifted from their
// `.claude` twins — 48 hours apart, in the dangerous direction, unnoticed because nothing compared
// them. Drift here is not policed; it is structurally impossible.
//
// THE THREE CLASSES, and why the middle one is a POLARITY CHANGE. Callers must be able to tell
// "there is no write here" from "there is a write here and I could not read it":
//
//   extractable             → { ok: true,  shape: "claude"|"apply_patch", targets: [...] }  ⇒ GATE each
//   write-shaped, unreadable→ { ok: false, shape, reason }                                  ⇒ DENY
//   no write intent         → { ok: true,  shape: "none", targets: [] }                     ⇒ exit 0
//
// `guard-cross-repo-writes` previously collapsed the last two: `if (!target) process.exit(0)`. In
// the Claude lane that is invisible, because a Write/Edit call always carries a `file_path`. In the
// Codex lane it is the whole ballgame — EVERY apply_patch write lands in that branch, so the guard
// permits every cross-repo write while appearing installed and healthy. Fail-closed on an
// unreadable write is the correct direction, and it is narrow BY CONSTRUCTION: it fires only when
// the payload is positively write-shaped (an `apply_patch` tool name, or a path key that is present
// but not a usable string). A payload with no write intent still exits 0 and always did.
//
// ENVELOPE PARSING IS FAIL-CLOSED. An envelope this parser cannot fully account for — unterminated,
// unknown directive, empty path, no targets at all — is `ok: false`, never a best-effort subset. A
// parser that returns the targets it happened to understand and drops the rest is a fail-open with
// extra steps: the dropped target is exactly the one an attacker puts last.

import path from "node:path";
import { lstatSync, readFileSync, readlinkSync, realpathSync, statSync } from "node:fs";

// WHICH TREE AM I GUARDING? The Claude harness sets CLAUDE_PROJECT_DIR; Codex does not set it or
// anything like it. Getting this wrong is not a cosmetic error — a root that does not match the tree
// makes in-repo paths resolve as OUTSIDE the repo, which guard-lane-authoring skips, so a wrong root
// is a FAIL-OPEN. So the answer is passed EXPLICITLY by the generated `.codex/hooks.json`
// (`--project-dir <abs>`) and never guessed when it can be told.
//
// Precedence, most trustworthy first, each step documented because each is a different kind of claim:
//   1. `--project-dir` argv — what the registration this repo generated says, baked in at install
//      time and therefore not forgeable from a payload.
//   2. CLAUDE_PROJECT_DIR — the Claude harness's own answer.
//   3. the payload's `cwd` — the harness's answer for a hand-written registration that passes
//      neither. Ranked last of the informative sources deliberately: it arrives in the same payload
//      the guard is inspecting.
//   4. process.cwd() — the pre-v2.1 fallback, kept so nothing that worked before stops working.
export function resolveProjectRoot(input, argv = process.argv.slice(2)) {
  const i = argv.indexOf("--project-dir");
  const fromArgv = i !== -1 ? argv[i + 1] : undefined;
  if (typeof fromArgv === "string" && fromArgv) return path.resolve(fromArgv);
  if (process.env.CLAUDE_PROJECT_DIR) return path.resolve(process.env.CLAUDE_PROJECT_DIR);
  if (typeof input?.cwd === "string" && input.cwd) return path.resolve(input.cwd);
  return path.resolve(process.cwd());
}

// WHAT DO RELATIVE PATCH PATHS RESOLVE AGAINST? Not necessarily the repo root — and conflating the
// two is a fail-open. `resolveProjectRoot` answers "which repo am I guarding" (where the declaration
// and ledger live, and what counts as inside). This answers a DIFFERENT question: the applier
// resolves a relative path in the envelope against ITS OWN working directory, which the payload
// reports as `cwd`. Those diverge whenever a session runs in a SUBDIRECTORY of the repo — an
// ordinary monorepo case needing no attacker at all: the guard would evaluate `<repo>/src/x.mjs`
// while the applier writes `<repo>/packages/foo/src/x.mjs`, a path nothing checked. Through a
// symlink the unchecked path reaches an out-of-repo location.
//
// Using the payload's `cwd` as the resolution base is also the FAIL-CLOSED choice, which is why it
// is safe to take it from the payload: if `cwd` pointed somewhere outside the repo, every relative
// target resolves outside too — and an out-of-repo target is exactly what guard-cross-repo-writes
// DENIES. A forged `cwd` therefore blocks the write; it does not smuggle one past.
export function resolvePatchBase(input, projectRoot) {
  const cwd = input?.cwd;
  return typeof cwd === "string" && cwd ? path.resolve(cwd) : projectRoot;
}

// ── WHICH CHECKOUT OWNS A PATH? (v2.48.0) ────────────────────────────────────────────────────────
// A session's project dir is often the canonical clone while the work happens in a `git worktree` of
// it, under a declared `worktreeRoots` entry or anywhere else. Judged against the project dir alone
// such a write is "outside the repo", and a guard that skips what is outside is a FAIL-OPEN in
// exactly the layout the method prescribes. So ownership is read from the filesystem: no `git`
// subprocess (a hook must not depend on PATH or on GIT_* variables), and IDENTITY IS dev+inode, so
// a case or symlink spelling of the same directory cannot dodge a rule.
function identityOf(p, stat = statSync) {
  try { const s = stat(p, { bigint: true }); return `${s.dev}:${s.ino}`; } catch { return null; }
}

// The nearest `.git` at or above `abs`, whatever it is. A `.git` that cannot be examined is still the
// nearest one (st: null), and it verifies nothing.
function nearestGit(abs) {
  for (let top = abs; ; top = path.dirname(top)) {
    const entry = path.join(top, ".git");
    try { return { top, entry, st: lstatSync(entry) }; }
    catch (e) { if (e.code !== "ENOENT" && e.code !== "ENOTDIR") return { top, entry, st: null }; }
    if (path.dirname(top) === top) return null;
  }
}

// The directory a `.git` FILE points at ("gitdir: <path>", relative to the file's directory).
function gitdirNamedBy(file, top) {
  try {
    const m = /^gitdir: ([^\r\n]+?)\s*$/m.exec(readFileSync(file, "utf8"));
    return m ? realpathSync(path.resolve(realpathSync(top), m[1])) : null;
  } catch {
    return null;
  }
}

// What the guarded project's repository IS: the identity of its common git directory and of its own
// `.git` entry. Both are null for a project that is not a git checkout.
export function repoContext(projectRoot) {
  const none = { projectRoot, commonId: null, ownEntryId: null };
  const found = nearestGit(projectRoot);
  if (!found?.st) return none;
  let common = found.entry;
  if (found.st.isFile()) {
    const gitdir = gitdirNamedBy(found.entry, found.top);
    if (!gitdir) return none;
    common = gitdir;
    try { common = path.resolve(gitdir, readFileSync(path.join(gitdir, "commondir"), "utf8").trim()); } catch { /* a main checkout */ }
  }
  return { projectRoot, commonId: identityOf(common), ownEntryId: identityOf(found.entry, lstatSync) };
}

// Is the checkout holding this `.git` a worktree of the project's repository?
//   · the project's own checkout, by the identity of its `.git` entry;
//   · a main checkout: a real `.git` DIRECTORY that IS the common directory;
//   · a linked worktree, registered BOTH WAYS: `.git` → <common>/worktrees/<name>, whose `gitdir`
//     file points back at that same `.git`, in that same directory.
// A forged or copied `.git` file is one-way, so it does not count.
function isWorktreeOfRepo(found, repo) {
  if (!found?.st || !repo.commonId) return false;
  if (identityOf(found.entry, lstatSync) === repo.ownEntryId) return true;
  if (found.st.isDirectory()) return identityOf(found.entry) === repo.commonId;
  if (!found.st.isFile()) return false;
  const gitdir = gitdirNamedBy(found.entry, found.top);
  if (!gitdir || path.basename(path.dirname(gitdir)) !== "worktrees") return false;
  if (identityOf(path.dirname(path.dirname(gitdir))) !== repo.commonId) return false;
  let back;
  try { back = readFileSync(path.join(gitdir, "gitdir"), "utf8").trim(); } catch { return false; }
  if (!back) return false;
  const pointsAt = path.resolve(gitdir, back);
  return identityOf(pointsAt, lstatSync) === identityOf(found.entry, lstatSync) &&
    identityOf(path.dirname(pointsAt)) === identityOf(found.top);
}

// Where `abs` sits under `root`: { base, rel } with `base` the spelling OF THE ROOT inside `abs`, or
// null when it is not under it. Lexical first, then an inode walk up the ancestors, which sees through
// case-insensitive and symlinked spellings (and works for a path that does not exist yet).
function insideOf(root, abs) {
  const lexical = path.relative(root, abs);
  if (lexical !== ".." && !lexical.startsWith(`..${path.sep}`) && !path.isAbsolute(lexical)) return { base: root, rel: lexical };
  const wanted = identityOf(root);
  if (!wanted) return null;
  const tail = [];
  for (let at = abs; ; at = path.dirname(at)) {
    if (identityOf(at) === wanted) return { base: at, rel: tail.join(path.sep) };
    if (path.dirname(at) === at) return null;
    tail.unshift(path.basename(at));
  }
}

// Does any existing component of `abs` below `base` turn out to be a symlink? Unreadable ⇒ yes.
export function crossesSymlink(base, abs) {
  let current = base;
  for (const segment of path.relative(base, abs).split(path.sep)) {
    current = path.join(current, segment);
    try {
      const stat = lstatSync(current, { throwIfNoEntry: false });
      if (!stat) return false;
      if (stat.isSymbolicLink()) return true;
    } catch {
      return true;
    }
  }
  return false;
}

const SYMLINK_HOPS = 40;
/**
 * Where a write to `raw` (absolute, NOT normalised) would physically land: symlinks followed one
 * component at a time, DANGLING ones included, and ".." applied AFTER the link before it, the way
 * the filesystem does it. { ok: false, why } on a loop or an unreadable component.
 */
export function physicalPath(raw) {
  const queue = raw.split(path.sep);
  let current = path.parse(raw).root, hops = 0;
  while (queue.length) {
    const segment = queue.shift();
    if (segment === "" || segment === ".") continue;
    if (segment === "..") { current = path.dirname(current); continue; }
    const next = path.join(current, segment);
    let stat;
    try { stat = lstatSync(next); }
    catch (e) {
      if (e.code !== "ENOENT" && e.code !== "ENOTDIR") return { ok: false, why: `cannot examine ${next} (${e.code})` };
      current = next;
      continue;
    }
    if (!stat.isSymbolicLink()) { current = next; continue; }
    if (++hops > SYMLINK_HOPS) return { ok: false, why: `more than ${SYMLINK_HOPS} symlinks (a loop) at ${next}` };
    let link;
    try { link = readlinkSync(next); } catch (e) { return { ok: false, why: `cannot read the link ${next} (${e.code})` }; }
    if (path.isAbsolute(link)) current = path.parse(link).root;
    queue.unshift(...link.split(path.sep));
  }
  return { ok: true, path: current };
}

/**
 * Who guards a write to the absolute path `abs`:
 *   { kind: "worktree",   root, rel }  a worktree of this repository: guard against THAT checkout
 *   { kind: "unverified", root, rel }  inside a declared worktreeRoots entry but not such a worktree
 *   { kind: "project",    root, rel }  inside the project dir (the pre-v2.48 judgement)
 *   { kind: "outside" }
 * `root` is spelled as it appears in `abs`, so a symlink check below it means what it says. The
 * order matters where a declared root sits inside the project dir.
 */
export function resolveOwner(repo, abs, declaredRoots = []) {
  const project = insideOf(repo.projectRoot, abs);
  const found = nearestGit(abs);
  // The project's own checkout (the project dir is its top, or sits inside it) keeps the project
  // dir as its root, so in-project judgements are exactly the old ones.
  const isOwnCheckout = (top) => project !== null && insideOf(top, repo.projectRoot) !== null;
  const asProject = () => ({ kind: "project", root: project.base, rel: project.rel });
  const asWorktree = (top) => (isOwnCheckout(top) ? asProject() : { kind: "worktree", root: top, rel: path.relative(top, abs) });

  // 0. A SYMLINK ESCAPE. When a checkout of ours reaches this path THROUGH a link, that checkout
  // answers for it (and its symlink rule denies), even though the nearest `.git`, found through the
  // link, belongs to the destination. Without this a link into another repository reads as outside.
  const lexical = path.relative(repo.projectRoot, abs);
  const lexicallyInProject = lexical !== ".." && !lexical.startsWith(`..${path.sep}`) && !path.isAbsolute(lexical);
  for (let at = found; at; at = path.dirname(at.top) === at.top ? null : nearestGit(path.dirname(at.top))) {
    if (lexicallyInProject && at.top.length < repo.projectRoot.length) break;   // the project is nearer
    if (isWorktreeOfRepo(at, repo) && crossesSymlink(at.top, abs)) return asWorktree(at.top);
  }
  if (lexicallyInProject && crossesSymlink(repo.projectRoot, abs)) return asProject();

  const verified = found !== null && isWorktreeOfRepo(found, repo);
  // 2 is read before 1 is granted: a checkout that merely ENCLOSES a declared root (the project's
  // own, where the root sits inside it) does not make a plain directory under that root a worktree.
  // Only a checkout AT or BELOW the root does. A root that CONTAINS the project says nothing about
  // the project's own files.
  let unverified = null;
  for (const declared of declaredRoots) {
    const rootPath = path.resolve(declared);
    const under = insideOf(rootPath, abs);
    if (!under || (project !== null && insideOf(rootPath, repo.projectRoot) !== null)) continue;
    if (verified && insideOf(rootPath, found.top) !== null) continue;
    unverified = { kind: "unverified", root: under.base, rel: under.rel, declared };
    break;
  }
  if (unverified) return unverified;
  // 1. A worktree of this repository, wherever it is.
  if (verified) return asWorktree(found.top);
  // A nested `.git` that verifies nothing (a submodule, a vendored clone, a planted or broken one)
  // does not take its files out of the worktree AROUND it, as it never took them out of the project.
  for (let at = found; at && path.dirname(at.top) !== at.top;) {
    at = nearestGit(path.dirname(at.top));
    if (at && isWorktreeOfRepo(at, repo)) return asWorktree(at.top);
  }
  // 3 and 4.
  return project !== null ? asProject() : { kind: "outside" };
}

/**
 * The checkout whose declaration speaks for a command run in `cwd`: the worktree of this repository
 * that physically contains it, else the project dir.
 */
export function declarationRootFor(projectRoot, cwd) {
  if (typeof cwd !== "string" || !cwd || !path.isAbsolute(cwd)) return projectRoot;
  const landing = physicalPath(cwd);
  if (!landing.ok) return projectRoot;
  const owner = resolveOwner(repoContext(projectRoot), landing.path);
  return owner.kind === "worktree" ? owner.root : projectRoot;
}

/**
 * A write target as a repo-relative POSIX path, or null when it lands outside the repo.
 *
 * WHY THIS IS SHARED RATHER THAN WRITTEN PER CONSUMER. Any rule that compares a target against
 * canonical paths (`core/WORKFLOW.md`, `.agents/skills/…`, `githooks/pre-commit`) must canonicalise
 * it first, and skipping that fails SILENTLY: a perfectly ordinary `./core/WORKFLOW.md` matches no
 * canonical entry, so a sensor exits 0 having said nothing — a miss that looks exactly like "nothing
 * was owed". That is exactly what the v2.2.0 sensors did.
 * It lives here, beside the extractor that produces those targets, so the two sensors cannot drift.
 */
export function toRepoRelative(target, root, base) {
  if (typeof target !== "string" || !target) return null;
  // PHYSICAL, not lexical. `/tmp` is a symlink to `/private/tmp` on macOS, and this kit's own test
  // suites run under /tmp-rooted TMPDIRs — so an install registering `--project-dir /tmp/repo`
  // against a payload reporting `/private/tmp/repo/...` produced a `..` relative path and BOTH
  // sensors silently skipped the edit. Resolving only the lexical form is the same class of defect
  // as comparing raw targets: it fails silently, on an ordinary supported layout, not a hostile one.
  // `realOrSelf` degrades to the lexical path when a component does not exist yet — which is the
  // normal case for a file being CREATED, and must not be turned into a miss.
  const realOrSelf = (p) => { try { return realpathSync(p); } catch { return p; } };
  const rootReal = realOrSelf(path.resolve(root));
  const baseReal = realOrSelf(path.resolve(base));
  const abs = path.isAbsolute(target) ? target : path.resolve(baseReal, target);
  // Resolve the deepest EXISTING ancestor, then re-attach the remainder: realpath on the whole path
  // throws for a not-yet-created file, and swallowing that would silently drop every new file.
  let head = abs, tail = "";
  for (;;) {
    const resolved = (() => { try { return realpathSync(head); } catch { return null; } })();
    if (resolved !== null) { head = resolved; break; }
    const parent = path.dirname(head);
    if (parent === head) break;
    tail = tail ? path.join(path.basename(head), tail) : path.basename(head);
    head = parent;
  }
  const absReal = tail ? path.join(head, tail) : head;
  const rel = path.relative(rootReal, absReal);
  if (!rel || rel.startsWith("..")) return null;
  return rel.split(path.sep).join("/");
}

/**
 * Split ONE apply_patch envelope into its PER-TARGET sections: Map(target path -> that target's
 * own lines). A directive opens a section that runs until the next directive.
 *
 * WHY THIS EXISTS. A consumer that needs "what text is this write adding to THIS file" previously
 * had two bad options: hand every target the whole envelope (one file's marker fires on a sibling
 * that owes nothing) or hand a multi-target envelope to nobody (a real change to one file goes
 * unseen). Both are real failures, and the second is what a fix for the first turns into.
 * The envelope is already parsed here for targets; sectioning it is the same walk, so the
 * grammar stays in ONE place rather than being re-derived by each sensor.
 *
 * `Move to` maps BOTH endpoints to the same section, matching how the target list treats them.
 */
/**
 * The text ONE target is having ADDED by this envelope: its own section, with deletion lines
 * removed. This is the shape a consumer actually wants, and it lives HERE for a reason.
 *
 * THE DESIGN INVARIANT (round-3 escalation adjudication): a sensor IMPORTS patch structure, it never
 * PARSES it. Both scoping defects in this changeset's ladder were bespoke envelope logic invented
 * beside the parser rather than inside it, one round apart, in opposite directions. The first cut of
 * this function left `-`-line stripping in the sensor — one `startsWith("-")`, which is precisely
 * "this consumer knows what a deletion looks like". Small, and exactly the seam the recurrence came
 * through. With the last of it moved here, that class of drift has nowhere left to live.
 *
 * `-` marks a deletion in a patch hunk, so a removed `CLASS: BINDING` is not an addition. A markdown
 * list item is unaffected: in a hunk it reads `+- item`, not `- item`.
 */
export function envelopeAddedText(command, target) {
  const section = envelopeSections(command).get(target) ?? "";
  return section.split("\n").filter((l) => !l.startsWith("-")).join("\n");
}

export function envelopeSections(command) {
  const sections = new Map();
  if (typeof command !== "string" || !command) return sections;
  const lines = command.split(/\r?\n/);
  let current = [];
  let owners = [];
  // ACCUMULATE, never overwrite. One envelope may name the SAME target more than once — the target
  // list already dedupes it, so a `set()` here silently kept only the LAST section and dropped every
  // earlier one. That reproduces the exact silent-promotion defect this sectioning was written to
  // fix: promote a file in the first section, touch it again later, and the promotion disappears.
  // "Per target" has to mean EVERY section belonging to that target, not the most recent.
  const flush = () => {
    if (!current.length) return;
    const text = current.join("\n");
    for (const o of owners) sections.set(o, sections.has(o) ? `${sections.get(o)}\n${text}` : text);
  };
  let lastSource = null;
  for (const raw of lines) {
    const line = raw.trimStart();
    const isDirective = line.startsWith("*** ") && !NON_TARGET_DIRECTIVE_RE.test(line.trimEnd());
    const m = isDirective ? DIRECTIVE_RE.exec(line) : null;
    if (m) {
      flush();
      const [, kind, rawPath] = m;
      const target = rawPath.trim();
      if (kind === "Move to") {
        // The rename's destination joins the section its SOURCE opened — both endpoints are one edit.
        owners = lastSource ? [lastSource, target] : [target];
        current = current.length ? current : [];
        continue;
      }
      lastSource = target;
      owners = [target];
      current = [];
      continue;
    }
    // Envelope GRAMMAR (`*** Begin Patch`, `*** End Patch`, …) is not any target's content. Letting
    // it fall through would put the closing marker inside the last section — harmless for today's
    // reader, but a section that carries text the target never contained is a small lie that the
    // next consumer inherits.
    if (line.startsWith("*** ")) continue;
    if (owners.length) current.push(raw);
  }
  flush();
  return sections;
}

// Directives that NAME A TARGET.
//
// LEADING WHITESPACE IS PART OF THE DIRECTIVE, and getting this wrong was a real fail-open. Codex's
// own patch parser TRIMS each line before classifying it as a header, so `␠*** Add File: x` IS a
// directive to the applier. A first cut here anchored on `^\*\*\* ` at column 0, which meant an
// indented directive was read as hunk CONTENT and its target silently dropped from the list — while
// Codex went on to write the file. That is the exact shape this guard exists to prevent: an envelope
// that parses clean and touches a path nobody gated. The authority for the rule is the shipped
// CLI's own patch grammar.
//
// So the rule is: match what the APPLIER matches. Leading whitespace is stripped before the test;
// any other prefix is not. That still keeps a payload line like `+*** Add File: evil.txt` as
// CONTENT — `+` is not whitespace — so a patch that merely quotes patch syntax does not gate a
// phantom path. Both directions are pinned by test.
const DIRECTIVE_RE = /^\*\*\* (Add File|Update File|Delete File|Move to): ?(.*)$/;
// Directives that are real grammar but name NO target. Both are in the shipped CLI's patch
// vocabulary. Treating them as "unknown" would fail CLOSED on a perfectly legal patch — safe in
// direction but a brick, and a control that blocks legitimate work is a control someone turns off
// (the frustrated-adopter failure mode this kit takes seriously).
const NON_TARGET_DIRECTIVE_RE = /^\*\*\* (?:End of File|Environment ID:.*)$/;
const BEGIN = "*** Begin Patch";
const END = "*** End Patch";

function fail(shape, reason) { return { ok: false, shape, reason, targets: [] }; }

// Parse ONE apply_patch envelope into every path it touches.
//
// `*** Move to:` CONTRIBUTES BOTH ENDPOINTS. The enclosing `*** Update File:` names the SOURCE and
// the `Move to` names the DESTINATION, and a rename can carry a file OUT of a gated directory just
// as well as into one — so gating only the source is a fail-open, and gating only the destination
// misses the file leaving. Both are targets. (Captured multi-target fixture:
// acceptance/fixtures/codex-payload-samples.mjs.)
export function parseApplyPatchEnvelope(command) {
  if (typeof command !== "string" || !command.trim()) {
    return fail("apply_patch", "the apply_patch payload carries no `command` string to parse");
  }
  // A line terminator this parser does not split on, but some line-splitter somewhere might, is a
  // way to hide a directive inside what we read as one opaque content line — the target would never
  // reach the list while an applier that DID split there would write the file. Rather than guess
  // which splitters agree with us, refuse the envelope: "cannot fully account for it" is the same
  // rule every other unparseable shape gets here, and these characters have no business in a patch.
  if (/[\u2028\u2029]/.test(command) || /\r(?!\n)/.test(command)) {
    return fail("apply_patch", "the patch envelope contains a line terminator this guard does not split on (U+2028, U+2029, or a lone CR), so a directive could be hidden inside a line it reads as content");
  }
  const lines = command.split(/\r?\n/);
  // Leading/trailing blank lines are tolerated; anything else outside the markers is not. An
  // envelope whose markers are missing is NOT a patch we understand, and a guard must not guess.
  let start = 0, end = lines.length - 1;
  while (start < lines.length && !lines[start].trim()) start++;
  while (end >= 0 && !lines[end].trim()) end--;
  if (start > end || lines[start].trim() !== BEGIN) {
    return fail("apply_patch", `the patch envelope does not open with "${BEGIN}"`);
  }
  if (lines[end].trim() !== END) {
    return fail("apply_patch", `the patch envelope is UNTERMINATED — no closing "${END}"`);
  }

  const targets = [];
  let lastUpdateSource = null;
  for (let i = start + 1; i < end; i++) {
    // trimStart, not trim: the applier ignores INDENTATION when classifying a header, so we must
    // too or an indented directive's target vanishes from this list while the file still gets
    // written. A `+`/`-` prefix is not whitespace and still marks the line as hunk content.
    const line = lines[i].trimStart();
    if (!line.startsWith("*** ")) continue;              // hunk content — prefixed, never a directive
    if (NON_TARGET_DIRECTIVE_RE.test(line.trimEnd())) continue;   // real grammar, names no path
    const m = DIRECTIVE_RE.exec(line);
    if (!m) {
      // An unknown `*** …` directive means this Codex version speaks a dialect this parser does
      // not. Skipping it would silently drop whatever target it names.
      return fail("apply_patch", `unknown patch directive ${JSON.stringify(line.trim())} — this guard cannot account for every target in the envelope`);
    }
    const [, kind, rawPath] = m;
    const target = rawPath.trim();
    if (!target) return fail("apply_patch", `the "${kind}" directive names no path`);
    if (kind === "Move to") {
      // A destination with no source is a shape this parser does not understand. Fail closed rather
      // than gate half a rename.
      if (lastUpdateSource === null) {
        return fail("apply_patch", `a "*** Move to:" directive appeared with no preceding "*** Update File:" to name its source`);
      }
      lastUpdateSource = null;                            // one destination per source
    } else {
      lastUpdateSource = kind === "Update File" ? target : null;
    }
    targets.push(target);
  }

  // An envelope that names nothing is write-shaped and unreadable, not "no write intent". Returning
  // an empty allow here is precisely the branch that made the ported guard permit everything.
  if (!targets.length) return fail("apply_patch", "the patch envelope names no target path");
  // Dedupe, preserving first-seen order: the ledger records ONE ROW PER TARGET, and a path named
  // twice in one envelope is still one target.
  return { ok: true, shape: "apply_patch", targets: [...new Set(targets)] };
}

// The single entry point. `shape: "none"` is the ONLY result that means "no write here".
export function extractTargets(input) {
  const toolInput = input?.tool_input;

  if (input?.tool_name === "apply_patch") {
    return parseApplyPatchEnvelope(toolInput?.command);
  }

  const filePath = toolInput?.file_path;
  const notebookPath = toolInput?.notebook_path;
  // ABSENT is not the same as PRESENT-BUT-UNUSABLE. `undefined` on both keys with no apply_patch
  // tool name is a payload with no write intent (exit 0, exactly as before). A key that is present
  // but is not a non-empty string is a write whose target we cannot read — fail closed.
  if (filePath === undefined && notebookPath === undefined) {
    return { ok: true, shape: "none", targets: [] };
  }
  const target = typeof filePath === "string" && filePath
    ? filePath
    : typeof notebookPath === "string" && notebookPath
      ? notebookPath
      : null;
  if (target === null) {
    return fail("claude", "a write-tool payload carries a file_path/notebook_path key that is not a usable path string");
  }
  return { ok: true, shape: "claude", targets: [target] };
}
