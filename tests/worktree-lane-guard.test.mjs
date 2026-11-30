// v2.48.0 (D-334): the write-time lane guards judge a write against the checkout that OWNS it. Every
// worktree here is a real `git worktree add`; every guard call is the real hook on a crafted payload.
// Before v2.48.0 each "undeclared lane" case below was ALLOWED, because a worktree read as "outside
// the repo" and the lane guard skipped it.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = fileURLToPath(new URL("..", import.meta.url));
const SID = "lane-session-1";

function git(cwd, ...args) {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete env[name];
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", env, stdio: ["ignore", "pipe", "pipe"] });
}
const put = (file, text = "x\n") => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };
function initRepo(dir) {
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  git(dir, "-c", "user.name=T", "-c", "user.email=t@example.invalid", "commit", "-q", "--allow-empty", "-m", "base");
}
const declare = (checkout, tier = "T2") => put(path.join(checkout, ".claude", "task-lane.json"),
  JSON.stringify({ mode: "in-thread", sessionId: SID, taskId: "lane-task", tier }));
const undeclare = (checkout) => rmSync(path.join(checkout, ".claude", "task-lane.json"), { force: true });
const ledger = (checkout) => {
  try { return readFileSync(path.join(checkout, ".claude", "lane-ledger.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)); }
  catch { return []; }
};
const config = (checkout, value) => put(path.join(checkout, ".claude", "kit.config.json"), typeof value === "string" ? value : JSON.stringify(value));

// A canonical clone, one declared worktree root holding a lane, a lane outside it, and ANOTHER repo.
function rig({ roots } = {}) {
  const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), "kit-lanes-")));
  const clone = path.join(base, "clone"), root = path.join(base, "workspaces"), away = path.join(base, "away");
  const lane = path.join(root, "lane-a"), far = path.join(away, "lane-far"), other = path.join(base, "other-repo");
  initRepo(clone);
  initRepo(other);
  mkdirSync(root); mkdirSync(away);
  git(clone, "worktree", "add", "-q", "-b", "lane-a", lane);
  git(clone, "worktree", "add", "-q", "-b", "lane-far", far);
  config(clone, { worktreeRoots: roots ? roots({ base, root, clone }) : [root] });
  const guard = (name, payload, { argv = [], env = { CLAUDE_PROJECT_DIR: clone }, cwd = base } = {}) => {
    const childEnv = { ...process.env, ...env };
    if (!("CLAUDE_PROJECT_DIR" in env)) delete childEnv.CLAUDE_PROJECT_DIR;
    const r = spawnSync(process.execPath, [path.join(KIT, "hooks", name), ...argv], { cwd, env: childEnv, encoding: "utf8", input: JSON.stringify(payload) });
    assert.equal(r.status, 0, `${name} crashed: ${r.stderr}`);
    const out = r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : {};
    return { denied: out.permissionDecision === "deny", reason: out.permissionDecisionReason ?? "", context: out.additionalContext ?? "", stderr: r.stderr };
  };
  const write = (target, extra = {}) => guard("guard-lane-authoring.mjs", { session_id: SID, tool_name: "Write", tool_input: { file_path: target }, ...extra });
  const crossRepo = (target) => guard("guard-cross-repo-writes.mjs", { session_id: SID, tool_name: "Write", tool_input: { file_path: target } });
  return { base, clone, root, away, lane, far, other, guard, write, crossRepo, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}
const stateOf = (verdict) => /declaration state is ([\w:-]+)/.exec(verdict.reason)?.[1];
const patch = (...lines) => ({ tool_name: "apply_patch", tool_input: { command: ["*** Begin Patch", ...lines, "*** End Patch"].join("\n") } });
// The guard's shipped scratch roots allow everything under the system temp tree on some rigs.
const underScratch = (dir) => new RegExp(`^(/private)?${["", "tmp"].join("/")}(/|$)`).test(dir);

test("an UNDECLARED worktree write is blocked, under a declared root and outside every root, even with the clone declared", () => {
  const R = rig();
  try {
    declare(R.clone);
    for (const lane of [R.lane, R.far]) {
      const v = R.write(path.join(lane, "src", "app.mjs"));
      assert.equal(v.denied, true, `undeclared write into ${lane}`);
      assert.equal(stateOf(v), "undeclared", "a fresh lane with no .claude/ reports its real state, not ledger-error");
      assert.ok(v.reason.includes(path.join(lane, ".claude", "task-lane.json")), "names the OWNER's declaration path");
      assert.ok(v.reason.includes(path.join(lane, ".claude", "lane-ledger.jsonl")), "names the OWNER's ledger path");
      assert.ok(v.reason.includes(`The target is in the worktree ${lane} of this repository`));
      assert.match(v.reason, /It has no \.claude\/ directory yet, so this deny is not ledgered/);
      assert.ok(!existsSync(path.join(lane, ".claude")), "a deny creates nothing in the lane");
    }
    assert.deepEqual(ledger(R.clone), [], "the clone's declaration authorized nothing and logged nothing");
  } finally { R.cleanup(); }
});

test("a DECLARED worktree passes on its own declaration, ledgered in that worktree, with the clone undeclared", () => {
  const R = rig();
  try {
    for (const lane of [R.lane, R.far]) {
      // The declaration itself is writable in an undeclared lane (it is how a lane gets declared).
      assert.equal(R.write(path.join(lane, ".claude", "task-lane.json")).denied, false);
      declare(lane);
      assert.equal(R.write(path.join(lane, "src", "app.mjs")).denied, false, lane);
      const rows = ledger(lane);
      assert.deepEqual([rows.length, rows[0].decision, rows[0].state, rows[0].path], [1, "allow", "in-thread:T2", "src/app.mjs"]);
      const stale = R.write(path.join(lane, "src", "app.mjs"), { session_id: "another-session" });
      assert.equal(stateOf(stale), "session-mismatch");
    }
    assert.deepEqual(ledger(R.clone), []);
    assert.equal(R.write(path.join(R.clone, "src", "app.mjs")).denied, true, "a lane's declaration does not declare the clone");
  } finally { R.cleanup(); }
});

test("a worktree NESTED inside the project answers for itself, and a declared root inside the project fails closed on a non-worktree", () => {
  const R = rig({ roots: ({ clone }) => [path.join(clone, ".claude", "worktrees")] });
  try {
    const nested = path.join(R.clone, ".claude", "worktrees", "nested");
    git(R.clone, "worktree", "add", "-q", "-b", "nested", nested);
    declare(R.clone);
    const v = R.write(path.join(nested, "src", "a.mjs"));
    assert.equal(v.denied, true, "the clone's declaration does not reach into a nested worktree");
    assert.ok(v.reason.includes(path.join(nested, ".claude", "task-lane.json")));
    declare(nested);
    assert.equal(R.write(path.join(nested, "src", "a.mjs")).denied, false);
    const plain = R.write(path.join(R.clone, ".claude", "worktrees", "plain", "src", "a.mjs"));
    assert.equal(stateOf(plain), "worktree-unverified", "order: the declared root is judged before the project that contains it");
    assert.equal(R.write(path.join(R.clone, "src", "a.mjs")).denied, false, "the rest of the project is judged as before");
  } finally { R.cleanup(); }
});

test("under a declared root without being a worktree of this repo: gated paths are denied and ledgered to the project, notes are not", () => {
  const R = rig();
  try {
    declare(R.clone);
    put(path.join(R.root, "plain", ".claude", "task-lane.json"), JSON.stringify({ mode: "in-thread", sessionId: SID, taskId: "lane-task", tier: "T2" }));
    const target = path.join(R.root, "plain", "src", "a.mjs");
    const v = R.write(target);
    assert.equal(stateOf(v), "worktree-unverified", "even a declaration inside it counts for nothing");
    // D-341: the deny names the cure for both things a writer under a root can be doing.
    assert.match(v.reason, /Cure: for SCRATCH files, use your session scratchpad directory, not a declared worktree root\./);
    assert.match(v.reason, /For REPOSITORY work, use a real git worktree of this repository: create one with `git worktree add` \(fix a moved one with `git worktree repair`\), then declare in THAT worktree's \.claude\/task-lane\.json\./);
    assert.match(v.reason, /ANOTHER repository/);
    assert.doesNotMatch(v.reason, /"mode":"in-thread"/, "no declaration route is offered, because none would work");
    const row = ledger(R.clone).at(-1);
    assert.deepEqual([row.decision, row.state, row.path], ["deny", "worktree-unverified", target]);
    assert.equal(R.write(path.join(R.root, "reviews", "x.md")).denied, false, "a non-gated note under the root stays writable");
  } finally { R.cleanup(); }
});

test("ANOTHER repo's worktree: the lane guard denies it under a declared root; the cross-repo guard denies it outside every root", () => {
  const R = rig();
  try {
    declare(R.clone);
    const inRoot = path.join(R.root, "foreign"), outRoot = path.join(R.away, "foreign-far");
    git(R.other, "worktree", "add", "-q", "-b", "foreign", inRoot);
    git(R.other, "worktree", "add", "-q", "-b", "foreign-far", outRoot);
    declare(inRoot);
    const v = R.write(path.join(inRoot, "src", "a.mjs"));
    assert.equal(stateOf(v), "worktree-unverified", "its own declaration does not authorize this session");
    assert.equal(R.crossRepo(path.join(inRoot, "src", "a.mjs")).denied, false, "the cross-repo guard allows anything under a declared root, so the lane guard is the layer here");
    assert.equal(R.write(path.join(outRoot, "src", "a.mjs")).denied, false, "outside every root the lane guard has no say");
    if (!underScratch(outRoot)) assert.equal(R.crossRepo(path.join(outRoot, "src", "a.mjs")).denied, true, "...and the cross-repo guard owns it");
  } finally { R.cleanup(); }
});

test("a forged, copied, hard-linked or symlinked .git does not make a worktree", () => {
  const R = rig();
  try {
    declare(R.clone);
    const real = path.join(R.lane, ".git");
    const forge = (name, make) => {
      const dir = path.join(R.root, name);
      mkdirSync(dir);
      make(path.join(dir, ".git"));
      declare(dir);
      return stateOf(R.write(path.join(dir, "src", "a.mjs")));
    };
    assert.equal(forge("copied", (to) => copyFileSync(real, to)), "worktree-unverified", "a copied .git file is one-way");
    assert.equal(forge("to-common", (to) => writeFileSync(to, `gitdir: ${path.join(R.clone, ".git")}\n`)), "worktree-unverified");
    assert.equal(forge("linked-dir", (to) => symlinkSync(path.join(R.clone, ".git"), to)), "worktree-unverified");
    assert.equal(forge("linked-file", (to) => symlinkSync(real, to)), "worktree-unverified");
    assert.equal(forge("hard-linked", (to) => linkSync(real, to)), "worktree-unverified", "the back pointer names a .git in a different directory");
    // A hand-made registration outside the common git directory.
    assert.equal(forge("fake-registry", (to) => {
      const reg = path.join(R.away, "fake", "worktrees", "x");
      put(path.join(reg, "gitdir"), `${to}\n`);
      writeFileSync(to, `gitdir: ${reg}\n`);
    }), "worktree-unverified");
    // The real lane still verifies after all of that.
    assert.equal(stateOf(R.write(path.join(R.lane, "src", "a.mjs"))), "undeclared");
  } finally { R.cleanup(); }
});

test("a nested .git that verifies nothing does not take files out of the worktree around it", () => {
  const R = rig();
  try {
    // Found by this changeset's own attack run: outside every declared root, a submodule, a vendored
    // clone or a planted .git made the nearest-.git rule read the lane's files as nobody's.
    const nested = [["a broken .git file", (at) => put(path.join(at, ".git"), "gitdir: /nowhere\n")],
      ["an empty .git directory", (at) => mkdirSync(path.join(at, ".git"), { recursive: true })],
      ["another repository", (at) => initRepo(at)]];
    for (const [label, make] of nested) {
      const at = path.join(R.far, label.replaceAll(" ", "-"));
      make(at);
      const v = R.write(path.join(at, "src", "a.mjs"));
      assert.equal(stateOf(v), "undeclared", label);
      assert.ok(v.reason.includes(path.join(R.far, ".claude", "task-lane.json")), `${label}: the surrounding lane answers`);
    }
    declare(R.far);
    assert.equal(R.write(path.join(R.far, "a-broken-.git-file", "src", "a.mjs")).denied, false);
    // The same, for a nested worktree inside the project: it, not the project, owns them.
    const inner = path.join(R.clone, "trees", "inner");
    git(R.clone, "worktree", "add", "-q", "-b", "inner", inner);
    declare(R.clone);
    mkdirSync(path.join(inner, "vendor", ".git"), { recursive: true });
    assert.ok(R.write(path.join(inner, "vendor", "a.mjs")).reason.includes(path.join(inner, ".claude", "task-lane.json")));
    // Under a declared root the nearest .git still decides: unverified, whatever surrounds it.
    declare(R.lane);
    mkdirSync(path.join(R.lane, "vendor", ".git"), { recursive: true });
    assert.equal(stateOf(R.write(path.join(R.lane, "vendor", "a.mjs"))), "worktree-unverified");
  } finally { R.cleanup(); }
});

test("symlink escapes are caught: out of a declared lane, into an undeclared one, dangling, into another repo, and a loop", () => {
  const R = rig();
  try {
    declare(R.lane);
    const link = (at, to) => { mkdirSync(path.dirname(at), { recursive: true }); symlinkSync(to, at); return at; };
    mkdirSync(path.join(R.far, "src"), { recursive: true });
    mkdirSync(path.join(R.away, "plain"));
    mkdirSync(path.join(R.other, "src"), { recursive: true });
    for (const [label, to] of [["an undeclared lane", path.join(R.far, "src")], ["a plain directory", path.join(R.away, "plain")], ["another repository", path.join(R.other, "src")]]) {
      const at = link(path.join(R.lane, `out-${label.replaceAll(" ", "-")}`), to);
      const v = R.write(path.join(at, "a.mjs"));
      assert.equal(v.denied, true, `out of a declared lane into ${label}`);
      assert.equal(stateOf(v), "symlink-path", label);
      assert.equal(R.write(path.join(at, "notes.md")).denied, true, `${label}: the symlink rule covers docs too`);
    }
    // From one declared lane straight onto the ROOT of another declared lane. The nearest .git, found
    // through the link, is the destination's and verifies; the lane being escaped still answers.
    declare(R.far);
    const across = link(path.join(R.lane, "to-far-root"), R.far);
    const crossed = R.write(path.join(across, "src", "a.mjs"));
    assert.equal(stateOf(crossed), "symlink-path", "out of one worktree into another, both declared");
    assert.ok(crossed.reason.includes(path.join(R.lane, ".claude", "task-lane.json")));
    undeclare(R.far);
    // From the CLONE into another repository: the clone's symlink rule still answers (as before).
    declare(R.clone);
    const toLaneRoot = link(path.join(R.clone, "to-lane-root"), R.lane);
    assert.equal(stateOf(R.write(path.join(toLaneRoot, "src", "a.mjs"))), "symlink-path", "out of the project into a declared lane, as before");
    const fromClone = link(path.join(R.clone, "vendor-link"), path.join(R.other, "src"));
    assert.equal(stateOf(R.write(path.join(fromClone, "a.mjs"))), "symlink-path");
    undeclare(R.clone);
    // INTO an undeclared lane from a place no guard owns.
    const inbound = link(path.join(R.away, "plain", "door"), path.join(R.far, "src"));
    const v = R.write(path.join(inbound, "a.mjs"));
    assert.equal(v.denied, true, "a link from outside into an undeclared lane");
    assert.equal(stateOf(v), "undeclared");
    // DANGLING: the destination file does not exist yet, which is exactly a file being created.
    const dangling = link(path.join(R.away, "plain", "dangling.md"), path.join(R.far, "src", "not-yet.mjs"));
    assert.equal(R.write(dangling).denied, true, "a dangling link into an undeclared lane");
    const relativeDangling = link(path.join(R.away, "plain", "dangling-rel"), path.join("..", "lane-far", "brand-new", "x.mjs"));
    assert.equal(R.write(relativeDangling).denied, true, "a relative dangling link");
    const chain = link(path.join(R.away, "plain", "chain"), dangling);
    assert.equal(R.write(chain).denied, true, "a chain of links");
    // A LOOP fails closed.
    link(path.join(R.away, "plain", "loop-a"), path.join(R.away, "plain", "loop-b"));
    link(path.join(R.away, "plain", "loop-b"), path.join(R.away, "plain", "loop-a"));
    const loop = R.write(path.join(R.away, "plain", "loop-a", "x.mjs"));
    assert.equal(stateOf(loop), "unresolvable-path");
    assert.ok(ledger(R.clone).some((r) => r.state === "unresolvable-path" && r.decision === "deny"));
  } finally { R.cleanup(); }
});

test('".." escapes are caught, both collapsed as spelled and applied after a link', () => {
  const R = rig();
  try {
    declare(R.lane);
    const out = R.write(`${R.lane}/../../away/lane-far/src/a.mjs`);
    assert.equal(out.denied, true, "up out of a declared lane into an undeclared one");
    assert.ok(out.reason.includes(path.join(R.far, ".claude", "task-lane.json")));
    assert.equal(R.write(`${R.lane}/../plain/a.mjs`).denied, true, "up into the bare declared root");
    // `door` points deep into the far lane, so `door/..` is the lane's src/ on disk although the
    // collapsed spelling stays in a directory no guard owns.
    mkdirSync(path.join(R.far, "src", "deep"), { recursive: true });
    mkdirSync(path.join(R.away, "plain"));
    symlinkSync(path.join(R.far, "src", "deep"), path.join(R.away, "plain", "door"));
    const viaLink = R.write(`${R.away}/plain/door/../a.mjs`);
    assert.equal(viaLink.denied, true, "the physical reading catches what the collapsed one cannot see");
    assert.ok(viaLink.reason.includes(path.join(R.far, ".claude", "task-lane.json")));
    // A relative target from a cwd inside the declared lane that climbs into the clone.
    const climb = R.write("../../clone/src/a.mjs", { cwd: R.lane });
    assert.equal(climb.denied, true);
    assert.equal(stateOf(climb), "undeclared", "judged by the clone it lands in");
  } finally { R.cleanup(); }
});

test("a different spelling of the same directory cannot dodge: letter case, and a declared root written through a link", () => {
  const R = rig({ roots: ({ base, root }) => { symlinkSync(root, path.join(base, "root-alias")); return [path.join(base, "root-alias")]; } });
  try {
    declare(R.clone);
    assert.equal(stateOf(R.write(path.join(R.root, "plain", "a.mjs"))), "worktree-unverified", "declared through a link, targeted physically");
    assert.equal(stateOf(R.write(path.join(R.base, "root-alias", "plain", "a.mjs"))), "worktree-unverified");
    const upper = path.join(R.base, "WORKSPACES", "LANE-A", "src", "a.mjs");
    if (existsSync(path.join(R.base, "WORKSPACES"))) {   // a case-insensitive filesystem
      assert.equal(R.write(upper).denied, true, "an upper-cased lane is still that lane");
      assert.equal(R.write(path.join(R.base, "CLONE", "src", "a.mjs")).denied, false, "an upper-cased clone is still the declared clone");
      assert.equal(ledger(R.clone).at(-1).state, "in-thread:T2");
    }
  } finally { R.cleanup(); }
});

test("the Codex lane: apply_patch with --project-dir judges each target by its owner; one envelope may name several, and any deny denies all", () => {
  const R = rig();
  try {
    const codex = (payload) => R.guard("guard-lane-authoring.mjs", { session_id: SID, ...payload }, { argv: ["--project-dir", R.clone], env: {} });
    const relative = patch("*** Add File: src/a.mjs", "+x");
    const undeclared = codex({ ...relative, cwd: R.lane });
    assert.equal(undeclared.denied, true, "a relative patch path from a lane cwd resolves into the lane");
    assert.ok(undeclared.reason.includes(path.join(R.lane, ".claude", "task-lane.json")));
    declare(R.lane);
    assert.equal(codex({ ...relative, cwd: R.lane }).denied, false);
    const both = codex({ ...patch(`*** Add File: ${path.join(R.lane, "src", "b.mjs")}`, "+x", `*** Add File: ${path.join(R.far, "src", "c.mjs")}`, "+x"), cwd: R.clone });
    assert.equal(both.denied, true, "one undeclared owner denies the whole call");
    assert.match(both.reason, /names 2 gated targets in ONE patch/);
    assert.deepEqual([ledger(R.lane).at(-1).decision, ledger(R.lane).at(-1).state], ["deny", "in-thread:T2"], "the declared lane's row records the call's deny");
    const moved = codex({ ...patch(`*** Update File: ${path.join(R.lane, "src", "a.mjs")}`, `*** Move to: ${path.join(R.far, "src", "moved.mjs")}`, "@@", "-a", "+b"), cwd: R.clone });
    assert.equal(moved.denied, true, "a rename out of a declared lane into an undeclared one");
    // In-project behaviour with --project-dir is what it was.
    assert.equal(stateOf(codex({ ...relative, cwd: R.clone })), "undeclared");
    declare(R.clone);
    assert.equal(codex({ ...relative, cwd: R.clone }).denied, false);
    assert.equal(ledger(R.clone).at(-1).path, "src/a.mjs");
  } finally { R.cleanup(); }
});

test("the deny families are the union of the project's and the owner's config; either one malformed fails closed", () => {
  const R = rig();
  try {
    config(R.clone, { worktreeRoots: [R.root], executedPathDirs: ["fromclone"] });
    config(R.lane, { executedPathDirs: ["fromlane"] });
    for (const dir of ["fromclone", "fromlane"]) {
      assert.equal(R.write(path.join(R.lane, dir, "data.txt")).denied, true, `${dir} is gated in the lane`);
    }
    assert.equal(R.write(path.join(R.lane, "notes", "data.txt")).denied, false);
    assert.equal(R.write(path.join(R.clone, "fromlane", "data.txt")).denied, false, "a lane's family does not reach back into the clone");
    declare(R.lane);
    for (const bad of ["{", JSON.stringify({ worktreeRoots: ["relative/root"] }), JSON.stringify({ executedPathDirs: ["a/b"] })]) {
      config(R.lane, bad);
      const v = R.write(path.join(R.lane, "README.md"));
      assert.equal(stateOf(v) ?? "", "", "the malformed-config text, not a declaration state");
      assert.ok(v.denied && v.reason.includes(`${path.join(R.lane, ".claude", "kit.config.json")} is present but MALFORMED`), `${bad}: ${v.reason}`);
      assert.equal(R.write(path.join(R.lane, "docs", "x.md")).denied, false);
    }
    config(R.lane, {});
    config(R.clone, JSON.stringify({ worktreeRoots: ["relative/root"] }));
    const v = R.write(path.join(R.lane, "README.md"));
    assert.ok(v.denied && v.reason.includes(`${path.join(R.clone, ".claude", "kit.config.json")} is present but MALFORMED`), v.reason);
    assert.equal(R.write(path.join(R.clone, "README.md")).denied, true, "a malformed worktreeRoots is a malformed config in the project too");
    // A target no checkout owns cannot be placed without the root list. The cross-repo guard, which
    // fails closed on the same file, denies it.
    assert.equal(R.crossRepo(path.join(R.root, "plain", "a.mjs")).denied, true);
  } finally { R.cleanup(); }
});

test("a VALID worktreeRoots list survives a malformed sibling: BOTH write guards together still block a gated write under a root", () => {
  const R = rig();
  try {
    declare(R.clone);
    declare(R.lane);
    const gated = path.join(R.root, "plain", "src", "a.mjs"), outside = path.join(R.away, "plain", "a.mjs");
    for (const sibling of [{ executedPathDirs: ["a/b"] }, { executedPathDirs: "src" }, { executedPathDirs: [""] }]) {
      config(R.clone, { worktreeRoots: [R.root], ...sibling });
      const label = JSON.stringify(sibling);
      // The cross-repo guard reads only the roots, which are fine, so it ALLOWS under a declared
      // root. The lane guard is therefore the one that has to refuse, and did not before this repair.
      assert.equal(R.crossRepo(gated).denied, false, `${label}: cross-repo reads a valid root list`);
      const lane = R.write(gated);
      assert.ok(lane.denied && lane.reason.includes(`${path.join(R.clone, ".claude", "kit.config.json")} is present but MALFORMED`), `${label}: ${lane.reason}`);
      assert.equal(R.write(path.join(R.lane, "src", "a.mjs")).denied, true, `${label}: a declared lane fails closed too`);
      assert.equal(R.write(path.join(R.lane, "docs", "x.md")).denied, false, "the statically safe subtrees stay writable");
      // Outside every root the cross-repo guard still refuses.
      if (!underScratch(outside)) assert.equal(R.crossRepo(outside).denied, true, label);
    }
    // A malformed worktreeRoots stays fail-closed in BOTH guards, whatever its sibling says.
    config(R.clone, { worktreeRoots: ["relative/root"], executedPathDirs: ["ok"] });
    assert.equal(R.crossRepo(gated).denied, true);
    assert.equal(R.write(path.join(R.clone, "src", "a.mjs")).denied, true);
    assert.equal(R.write(path.join(R.lane, "src", "a.mjs")).denied, true);
  } finally { R.cleanup(); }
});

test("an ALLOW whose ledger cannot be written stays denied, in a worktree too", () => {
  const R = rig();
  try {
    declare(R.lane);
    mkdirSync(path.join(R.lane, ".claude", "lane-ledger.jsonl"));
    assert.equal(stateOf(R.write(path.join(R.lane, "src", "a.mjs"))), "ledger-error");
    // A DENY with a .claude/ whose ledger is unusable is still a ledger error, as before.
    undeclare(R.lane);
    assert.equal(stateOf(R.write(path.join(R.lane, "src", "a.mjs"))), "ledger-error");
  } finally { R.cleanup(); }
});

test("a project dir that is a SUBDIRECTORY of its checkout keeps its own declaration for its own files", () => {
  const R = rig();
  try {
    const sub = path.join(R.clone, "packages", "app");
    mkdirSync(sub, { recursive: true });
    declare(sub);
    const run = (target) => R.guard("guard-lane-authoring.mjs", { session_id: SID, tool_name: "Write", tool_input: { file_path: target } }, { env: { CLAUDE_PROJECT_DIR: sub } });
    assert.equal(run(path.join(sub, "src", "a.mjs")).denied, false, "judged by the subdirectory's declaration, as before");
    assert.equal(ledger(sub).at(-1).path, "src/a.mjs");
    assert.equal(run(path.join(R.lane, "src", "a.mjs")).denied, true, "a worktree of the same repository is still owned");
  } finally { R.cleanup(); }
});

test("a session opened IN a worktree guards the canonical clone and sibling lanes by their own declarations", () => {
  const R = rig();
  try {
    declare(R.lane);
    const run = (target) => R.guard("guard-lane-authoring.mjs", { session_id: SID, tool_name: "Write", tool_input: { file_path: target } }, { env: { CLAUDE_PROJECT_DIR: R.lane } });
    assert.equal(run(path.join(R.lane, "src", "a.mjs")).denied, false);
    for (const owner of [R.clone, R.far]) assert.equal(run(path.join(owner, "src", "a.mjs")).denied, true, `${owner} needs its own declaration`);
    declare(R.clone);
    assert.equal(run(path.join(R.clone, "src", "a.mjs")).denied, false);
  } finally { R.cleanup(); }
});

// ── guard-brief-rung (D-340): the same fail-open, closed with the same resolver ──────────────────
const sidecar = (checkout, target, { nonce = `n-${Math.random()}`, taskId = "lane-task" } = {}) => put(path.join(checkout, ".claude", "brief-rung.json"),
  JSON.stringify({ sessionId: SID, target, nonce, dispatch_kind: "build", task_id: taskId, checks: [{ command: "wc -w a.md", output: "12" }] }));
const rungRows = (checkout) => ledger(checkout).filter((r) => r.control === "brief-rung");
const brief = (R, target, extra = {}, opts) => R.guard("guard-brief-rung.mjs", { session_id: SID, tool_name: "Write", tool_input: { file_path: target }, ...extra }, opts);

test("RUNG: from a canonical-clone session, a brief in a declared worktree is judged against THAT worktree's sidecar, task-lane and ledger", () => {
  const R = rig();
  try {
    declare(R.clone);
    for (const lane of [R.lane, R.far]) {
      const target = path.join(lane, "briefs", "cs1.md");
      const bare = brief(R, target);
      assert.equal(bare.denied, true, `a brief in ${lane} owes the rung (it owed nothing before)`);
      assert.match(bare.reason, /blocked the brief write briefs\/cs1\.md: no verification sidecar/);
      for (const name of ["brief-rung.json", "task-lane.json", "lane-ledger.jsonl"]) {
        assert.ok(bare.reason.includes(path.join(lane, ".claude", name)), `names the lane's ${name}`);
      }
      // The PROJECT's sidecar, valid for the same relative target, authorizes nothing in the lane.
      sidecar(R.clone, "briefs/cs1.md");
      assert.equal(brief(R, target).denied, true, "the clone's ritual is not the lane's");
      // THAT worktree's task-lane names the task the sidecar must carry.
      put(path.join(lane, ".claude", "task-lane.json"), JSON.stringify({ mode: "in-thread", sessionId: SID, taskId: "lane-only-task", tier: "T2" }));
      sidecar(lane, "briefs/cs1.md");
      assert.match(brief(R, target).reason, /does not match the current task-lane declaration/, "the clone's task id is not the lane's");
      sidecar(lane, "briefs/cs1.md", { taskId: "lane-only-task", nonce: "once" });
      const before = rungRows(R.clone).length;
      assert.equal(brief(R, target).denied, false);
      assert.deepEqual(rungRows(lane).map((r) => [r.decision, r.target]), [["attempt", "briefs/cs1.md"], ["allow", "briefs/cs1.md"]]);
      assert.equal(rungRows(R.clone).length, before, "nothing of it lands in the clone's ledger");
      assert.match(brief(R, target).reason, /ALREADY been spent/, "one ritual, one dispatch, in the lane's own trail");
      rmSync(path.join(R.clone, ".claude", "brief-rung.json"));
    }
  } finally { R.cleanup(); }
});

test("RUNG: a nested in-project worktree, a relative Codex patch from a lane cwd, and two owners in one envelope are all judged", () => {
  const R = rig();
  try {
    const nested = path.join(R.clone, ".claude", "worktrees", "nested");
    git(R.clone, "worktree", "add", "-q", "-b", "nested", nested);
    // Relative to the clone this path starts with .claude/, which the instruction-root rule skips;
    // relative to the checkout that owns it, it is a brief.
    assert.match(brief(R, path.join(nested, "briefs", "a.md")).reason, /blocked the brief write briefs\/a\.md/);
    const codex = (payload) => R.guard("guard-brief-rung.mjs", { session_id: SID, ...payload }, { argv: ["--project-dir", R.clone], env: {} });
    const relative = codex({ ...patch("*** Add File: briefs/b.md", "+x"), cwd: R.lane });
    assert.equal(relative.denied, true);
    assert.ok(relative.reason.includes(path.join(R.lane, ".claude", "brief-rung.json")));
    // Each owner needs ITS OWN sidecar; one satisfied owner does not carry the other.
    declare(R.lane); declare(R.far);
    sidecar(R.lane, "briefs/b.md");
    const both = patch(`*** Add File: ${path.join(R.lane, "briefs", "b.md")}`, "+x", `*** Add File: ${path.join(R.far, "briefs", "b.md")}`, "+x");
    const half = codex({ ...both, cwd: R.clone });
    assert.ok(half.denied && half.reason.includes(path.join(R.far, ".claude", "brief-rung.json")), half.reason);
    assert.deepEqual(rungRows(R.lane), [], "a denied envelope spends nothing");
    sidecar(R.far, "briefs/b.md");
    assert.equal(codex({ ...both, cwd: R.clone }).denied, false);
    assert.deepEqual([rungRows(R.lane).length, rungRows(R.far).length], [2, 2]);
    // A lane's own bootstraps and its non-brief files owe nothing, as in the project.
    for (const rel of [".claude/brief-rung.json", ".claude/task-lane.json", "docs/notes.md", "src/a.mjs", "skills/x/CHIP_BRIEF.md"]) {
      assert.equal(brief(R, path.join(R.lane, rel)).denied, false, rel);
    }
  } finally { R.cleanup(); }
});

test("RUNG: under a declared root without a verified worktree a brief is still OWED, judged against the project with its absolute path", () => {
  const R = rig();
  try {
    declare(R.clone);
    const foreign = path.join(R.root, "foreign");
    git(R.other, "worktree", "add", "-q", "-b", "foreign", foreign);
    for (const target of [path.join(R.root, "plain", "briefs", "a.md"), path.join(R.root, "reviews", "chip-brief-x.md"),
      path.join(R.root, "briefs", "a.md"), path.join(foreign, "briefs", "a.md")]) {
      const bare = brief(R, target);
      assert.equal(bare.denied, true, `not a skip: ${target}`);
      assert.ok(bare.reason.includes(`with \`target\` the absolute path ${target}.`), bare.reason);
      assert.ok(bare.reason.includes(path.join(R.clone, ".claude", "brief-rung.json")));
      sidecar(R.clone, "briefs/a.md");
      assert.equal(brief(R, target).denied, true, "a relative target does not name this file");
      sidecar(R.clone, target);
      assert.equal(brief(R, target).denied, false, target);
      assert.equal(rungRows(R.clone).at(-1).target.slice(0, 40), target.slice(0, 40));
      rmSync(path.join(R.clone, ".claude", "brief-rung.json"));
    }
    for (const target of [path.join(R.root, "reviews", "notes.md"), path.join(R.root, "lane-x", "skills", "o", "CHIP_BRIEF.md"), path.join(R.root, "briefs", "a.txt")]) {
      assert.equal(brief(R, target).denied, false, `not a brief: ${target}`);
    }
    // Outside everything the repository owns stays the cross-repo guard's business, as before.
    assert.equal(brief(R, path.join(R.away, "plain", "briefs", "a.md")).denied, false);
  } finally { R.cleanup(); }
});

test("RUNG: configs. Both brief-directory lists apply in a lane, a valid root list survives a malformed sibling, and anything malformed fails closed", () => {
  const R = rig();
  try {
    config(R.clone, { worktreeRoots: [R.root], briefPathDirs: ["fromclone"] });
    config(R.lane, { briefPathDirs: ["fromlane"] });
    for (const dir of ["fromclone", "fromlane"]) assert.equal(brief(R, path.join(R.lane, dir, "x.md")).denied, true, dir);
    assert.equal(brief(R, path.join(R.clone, "fromlane", "x.md")).denied, false, "a lane's list does not reach back into the clone");
    const inRoot = path.join(R.root, "plain", "x.md"), laneDoc = path.join(R.lane, "x.md");
    for (const bad of [{ briefPathDirs: ["a/b"] }, { repairController: "yes" }]) {
      config(R.clone, { worktreeRoots: [R.root], ...bad });
      const v = brief(R, inRoot);
      assert.ok(v.denied && /is present but MALFORMED/.test(v.reason), `${JSON.stringify(bad)}: ${v.reason}`);
      assert.equal(brief(R, laneDoc).denied, true);
    }
    config(R.clone, { worktreeRoots: ["relative/root"] });
    assert.match(brief(R, path.join(R.clone, "x.md")).reason, /`worktreeRoots` is invalid/);
    config(R.clone, { worktreeRoots: [R.root] });
    config(R.lane, "{");
    const own = brief(R, laneDoc);
    assert.ok(own.denied && own.reason.includes(`The malformed file is ${path.join(R.lane, ".claude", "kit.config.json")}.`), own.reason);
    assert.equal(brief(R, path.join(R.clone, "x.md")).denied, false, "a lane's broken config does not reach the clone");
  } finally { R.cleanup(); }
});

test("RUNG: with the repair controller on, a source write in a worktree is admission-checked against the shared ledger", () => {
  const R = rig();
  try {
    config(R.clone, { worktreeRoots: [R.root], repairController: true });
    const target = path.join(R.lane, "src", "a.mjs");
    assert.equal(brief(R, target).denied, false, "no repair is live");
    // An unreadable repair ledger in the Git common directory must deny the lane's source write too.
    const ledgerFile = execFileSync(process.execPath, ["--input-type=module", "-e",
      `const m = await import(${JSON.stringify(new URL("../hooks/repair-dispatch-state.mjs", import.meta.url).href)}); process.stdout.write(m.repairLedgerPath(${JSON.stringify(R.lane)}));`], { encoding: "utf8" });
    put(ledgerFile, "not json\n");
    const v = brief(R, target);
    assert.equal(v.denied, true, "before v2.48.0 this write was outside the project and unchecked");
    assert.match(v.reason, /blocked the repair source write src\/a\.mjs/);
    assert.ok(v.reason.includes(`The target is in the worktree ${R.lane}`));
    assert.equal(brief(R, path.join(R.root, "plain", "a.mjs")).denied, false, "an unverified directory has no checkout a receipt could authorize; the lane guard blocks its code");
  } finally { R.cleanup(); }
});

test("guard-gate-ladder reads the declaration of the worktree that holds the command's cwd", () => {
  const R = rig();
  try {
    declare(R.lane, "T1");
    const ladder = (cwd, opts) => R.guard("guard-gate-ladder.mjs", { session_id: SID, cwd, tool_name: "Bash", tool_input: { command: "bash scripts/codex-gate.sh -o v -f p" } }, opts).context;
    mkdirSync(path.join(R.lane, "src", "deep"), { recursive: true });
    assert.match(ladder(R.lane), /declared tier T1 · task lane-task/);
    assert.match(ladder(path.join(R.lane, "src", "deep")), /declared tier T1/);
    symlinkSync(R.lane, path.join(R.away, "lane-alias"));
    assert.match(ladder(path.join(R.away, "lane-alias")), /declared tier T1/, "the physical cwd decides");
    assert.match(ladder(R.lane, { argv: ["--project-dir", R.clone], env: {} }), /declared tier T1/, "the Codex registration");
    assert.match(ladder(R.clone), /FAIL-CLOSED to T3/, "the clone's own (absent) declaration");
    assert.match(ladder(R.far), /FAIL-CLOSED to T3/);
    // Any cwd that is not a worktree of this repo falls back to the project dir.
    declare(R.clone, "T2");
    declare(R.other, "T0");
    for (const cwd of [R.other, R.away, R.root, undefined]) assert.match(ladder(cwd), /declared tier T2/, String(cwd));
    assert.match(ladder(R.far), /FAIL-CLOSED to T3/, "an undeclared lane never borrows the clone's tier");
  } finally { R.cleanup(); }
});
