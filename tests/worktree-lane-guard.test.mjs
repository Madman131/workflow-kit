// v2.48.0 (D-334): the write-time lane guards judge a write against the checkout that OWNS it. Every
// worktree here is a real `git worktree add`; every guard call is the real hook on a crafted payload.
// Before v2.48.0 each "undeclared lane" case below was ALLOWED, because a worktree read as "outside
// the repo" and the lane guard skipped it.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  confirmRepairBrief, deriveAggregateRepairState, loadRepairEventsForProject, recordAggregateDisposition,
  recordAggregatePanelClose, recordAggregatePanelOpen, recordAggregateRootExit, recordWorkerVerification, repairLedgerPath,
  verifyRepairWorkerWrite,
} from "../hooks/repair-dispatch-state.mjs";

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

// v2.48.1: the rung is the DISPATCHER's. Re-pinned from v2.48.0, which judged a worktree's brief against
// that worktree's sidecar, task-lane and ledger.
test("RUNG: from a canonical-clone session, a brief in another worktree is judged against the WRITER's sidecar, task-lane and ledger", () => {
  const R = rig();
  try {
    declare(R.clone);
    for (const lane of [R.lane, R.far]) {
      const target = path.join(lane, "briefs", "cs1.md");
      const bare = brief(R, target);
      assert.equal(bare.denied, true, `a brief in ${lane} owes the rung`);
      assert.ok(bare.reason.includes(`blocked the brief write ${target}: no verification sidecar`), bare.reason);
      assert.ok(bare.reason.includes(`The target is in the worktree ${lane} of this repository. The rung is the dispatcher's`), bare.reason);
      assert.ok(bare.reason.includes(`with \`target\` the absolute path ${target}.`), bare.reason);
      for (const name of ["brief-rung.json", "task-lane.json", "lane-ledger.jsonl"]) {
        assert.ok(bare.reason.includes(path.join(R.clone, ".claude", name)), `names the writer's ${name}`);
        assert.ok(!bare.reason.includes(path.join(lane, ".claude", name)), `never asks for the lane's ${name}`);
      }
      // THE LANE's sidecar, valid either way it could be spelled, authorizes nothing for this writer.
      for (const spelled of ["briefs/cs1.md", target]) {
        sidecar(lane, spelled);
        assert.equal(brief(R, target).denied, true, "the lane's sidecar is not the dispatcher's");
      }
      rmSync(path.join(lane, ".claude", "brief-rung.json"));
      // A relative target names the writer's own file, never the lane's.
      sidecar(R.clone, "briefs/cs1.md");
      assert.match(brief(R, target).reason, /was written for briefs\/cs1\.md, not for this dispatch/);
      // The WRITER's task-lane names the task the sidecar must carry, whatever the lane declares.
      put(path.join(lane, ".claude", "task-lane.json"), JSON.stringify({ mode: "in-thread", sessionId: SID, taskId: "lane-only-task", tier: "T2" }));
      sidecar(R.clone, target, { taskId: "lane-only-task" });
      assert.match(brief(R, target).reason, /does not match the current task-lane declaration/, "the lane's task id is not the writer's");
      sidecar(R.clone, target, { nonce: `once-${path.basename(lane)}` });
      const before = rungRows(R.clone).length;
      assert.equal(brief(R, target).denied, false);
      assert.deepEqual(rungRows(R.clone).slice(before).map((r) => [r.decision, r.nonce]),
        [["attempt", `once-${path.basename(lane)}`], ["allow", `once-${path.basename(lane)}`]]);
      assert.deepEqual(ledger(lane), [], "nothing of it lands in the lane's ledger");
      assert.match(brief(R, target).reason, /ALREADY been spent/, "one ritual, one dispatch, in the writer's own trail");
      rmSync(path.join(R.clone, ".claude", "brief-rung.json"));
    }
  } finally { R.cleanup(); }
});

test("RUNG: a nested in-project worktree, a relative Codex patch from a lane cwd, and two worktrees in one envelope are all judged", () => {
  const R = rig();
  try {
    declare(R.clone);
    const nested = path.join(R.clone, ".claude", "worktrees", "nested");
    git(R.clone, "worktree", "add", "-q", "-b", "nested", nested);
    // Relative to the clone this path starts with .claude/, which the instruction-root rule skips;
    // relative to the checkout that owns it, it is a brief. Detection reads the second.
    const inNested = path.join(nested, "briefs", "a.md");
    assert.ok(brief(R, inNested).reason.includes(`blocked the brief write ${inNested}:`));
    sidecar(R.clone, inNested);
    assert.equal(brief(R, inNested).denied, false, "and the writer's sidecar satisfies it");
    const codex = (payload) => R.guard("guard-brief-rung.mjs", { session_id: SID, ...payload }, { argv: ["--project-dir", R.clone], env: {} });
    const inLane = path.join(R.lane, "briefs", "b.md"), inFar = path.join(R.far, "briefs", "b.md");
    const relative = codex({ ...patch("*** Add File: briefs/b.md", "+x"), cwd: R.lane });
    assert.ok(relative.denied && relative.reason.includes(`blocked the brief write ${inLane}:`), relative.reason);
    assert.ok(relative.reason.includes(path.join(R.clone, ".claude", "brief-rung.json")));
    // Two files, two dispatches, ONE writer sidecar: as for two briefs in the project, the envelope is
    // refused on the one the sidecar does not name, and nothing is spent. v2.48.0 took one per lane.
    const both = patch(`*** Add File: ${inLane}`, "+x", `*** Add File: ${inFar}`, "+x");
    const spent = rungRows(R.clone).length;
    sidecar(R.clone, inLane);
    const half = codex({ ...both, cwd: R.clone });
    assert.ok(half.denied && half.reason.includes(`blocked the brief write ${inFar}:`), half.reason);
    assert.equal(rungRows(R.clone).length, spent, "a denied envelope spends nothing");
    for (const target of [inLane, inFar]) {
      sidecar(R.clone, target);
      assert.equal(codex({ ...patch(`*** Add File: ${target}`, "+x"), cwd: R.clone }).denied, false, "one write each passes");
    }
    // One brief named twice (relative and absolute spellings of one file) is still one dispatch.
    sidecar(R.clone, inLane);
    assert.equal(codex({ ...patch("*** Add File: briefs/b.md", "+x", `*** Update File: ${inLane}`, "@@", "-a", "+b"), cwd: R.lane }).denied, false);
    assert.deepEqual([ledger(R.lane), ledger(R.far), ledger(nested)], [[], [], []]);
    // A lane's own bootstraps and its non-brief files owe nothing, as in the project.
    for (const rel of [".claude/brief-rung.json", ".claude/task-lane.json", "docs/notes.md", "src/a.mjs", "skills/x/CHIP_BRIEF.md"]) {
      assert.equal(brief(R, path.join(R.lane, rel)).denied, false, rel);
    }
  } finally { R.cleanup(); }
});

// ── v2.48.1: the PM's permit path, through BOTH write guards ─────────────────────────────────────
const declareAs = (checkout, sessionId, taskId) => put(path.join(checkout, ".claude", "task-lane.json"),
  JSON.stringify({ mode: "in-thread", sessionId, taskId, tier: "T2" }));
// Every file under `dir` with its bytes, the worktree's own `.git` included.
const snapshot = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory())
  .map((e) => [path.relative(dir, path.join(e.parentPath, e.name)), readFileSync(path.join(e.parentPath, e.name), "utf8")])
  .sort(([x], [y]) => x.localeCompare(y));
// One Write as the harness gates it: the lane guard AND the brief rung both see it.
const bothGuards = (R, target, opts) => ({
  lane: R.guard("guard-lane-authoring.mjs", { session_id: SID, tool_name: "Write", tool_input: { file_path: target } }, opts),
  rung: brief(R, target, {}, opts),
});
const denials = ({ lane, rung }) => [lane.denied, rung.denied];

test("PERMIT PATH: a primary-rooted PM writes its own sidecar, then a brief into a worktree it does not hold", () => {
  const R = rig();
  try {
    declareAs(R.clone, SID, "pm-task");   // the PM, in the canonical clone
    const underRootUndeclared = path.join(R.root, "lane-new");
    git(R.clone, "worktree", "add", "-q", "-b", "lane-new", underRootUndeclared);
    declareAs(R.lane, "builder-session", "builder-task");   // a Builder's lane, under a declared root
    declareAs(R.far, "builder-session", "builder-task");    // and one outside every declared root
    const plain = path.join(R.root, "plain");
    put(path.join(plain, "keep.txt"));
    const cases = [["a Builder-declared lane", R.lane], ["a Builder-declared lane outside every root", R.far],
      ["an undeclared lane", underRootUndeclared], ["a non-worktree folder under a declared root", plain]];
    // The PM's sidecar is its own file: both guards pass it. A sidecar INSIDE the Builder's lane is
    // still refused by the lane guard, which this release does not change.
    const own = path.join(R.clone, ".claude", "brief-rung.json");
    assert.deepEqual(denials(bothGuards(R, own)), [false, false], "the PM can write its own sidecar");
    const theirs = bothGuards(R, path.join(R.lane, ".claude", "brief-rung.json"));
    assert.equal(stateOf(theirs.lane), "session-mismatch", "no exemption for a sidecar in another session's lane");
    for (const [label, dir] of cases) {
      const target = path.join(dir, "briefs", "chip.md");
      const untouched = snapshot(dir);
      rmSync(own, { force: true });
      const bare = bothGuards(R, target);
      assert.deepEqual(denials(bare), [false, true], `${label}: no sidecar of the PM's own is a DENY, from the rung`);
      assert.match(bare.rung.reason, /no verification sidecar/, label);
      assert.ok(bare.rung.reason.includes(own), `${label}: the deny names the PM's sidecar`);
      sidecar(R.clone, target, { taskId: "builder-task" });
      assert.match(bothGuards(R, target).rung.reason, /does not match the current task-lane declaration/, `${label}: the PM's task id binds`);
      sidecar(R.clone, target, { taskId: "pm-task", nonce: `pm-${label}` });
      assert.deepEqual(denials(bothGuards(R, target)), [false, false], `${label}: the PM's own sidecar PERMITS the brief through both guards`);
      assert.deepEqual(rungRows(R.clone).slice(-2).map((r) => [r.decision, r.nonce]), [["attempt", `pm-${label}`], ["allow", `pm-${label}`]], label);
      assert.deepEqual(snapshot(dir), untouched, `${label}: no ledger row, nonce or any other file there`);
    }
    assert.ok(!existsSync(path.join(underRootUndeclared, ".claude")), "the undeclared lane still has no .claude/");
  } finally { R.cleanup(); }
});

test("PERMIT PATH: a Builder-rooted brief (the project dir IS the lane) keeps its relative target, its own files and no new note", () => {
  const R = rig();
  try {
    declareAs(R.lane, SID, "builder-task");
    const opts = { env: { CLAUDE_PROJECT_DIR: R.lane } };
    const target = path.join(R.lane, "briefs", "report.md");
    const bare = bothGuards(R, target, opts);
    assert.deepEqual(denials(bare), [false, true]);
    assert.match(bare.rung.reason, /blocked the brief write briefs\/report\.md: no verification sidecar/);
    assert.doesNotMatch(bare.rung.reason, /The target is/, "in the project there is nothing to explain");
    assert.deepEqual(denials(bothGuards(R, path.join(R.lane, ".claude", "brief-rung.json"), opts)), [false, false]);
    sidecar(R.lane, target, { taskId: "builder-task" });
    assert.match(bothGuards(R, target, opts).rung.reason, /not for this dispatch/, "the absolute spelling is not the in-project target");
    sidecar(R.lane, "briefs/report.md", { taskId: "builder-task" });
    assert.deepEqual(denials(bothGuards(R, target, opts)), [false, false]);
    assert.deepEqual(rungRows(R.lane).map((r) => [r.decision, r.target]), [["attempt", "briefs/report.md"], ["allow", "briefs/report.md"]]);
    assert.deepEqual(ledger(R.clone), []);
  } finally { R.cleanup(); }
});

// D-352: one Write meets every guard registered on it, so the dispatcher's two writes (its own sidecar,
// then the brief) are only open when all three pass them.
const WRITE_GUARDS = ["guard-cross-repo-writes.mjs", "guard-lane-authoring.mjs", "guard-brief-rung.mjs"];
const registeredWriteGuards = () => JSON.parse(readFileSync(path.join(KIT, "templates", "settings.json"), "utf8"))
  .hooks.PreToolUse.find((group) => group.matcher.startsWith("Write|")).hooks
  .map((hook) => /\/(guard-[\w-]+\.mjs)/.exec(hook.command)?.[1]).filter(Boolean);
// guard-cross-repo-writes reads the path's spelling alone, and always allows these whatever is declared.
const alwaysAllowed = (R, file) => underScratch(file) ||
  [R.clone, path.join(os.homedir(), ".claude")].some((root) => file === root || file.startsWith(root + path.sep));

test("DISPATCHER PATH, all three write guards: under a declared root both writes pass; outside every root only guard-cross-repo-writes blocks the brief, and names the cure", () => {
  const R = rig();
  try {
    assert.deepEqual(registeredWriteGuards(), WRITE_GUARDS, "these are every guard the kit registers on a write");
    declareAs(R.clone, SID, "pm-task");
    for (const lane of [R.lane, R.far]) declareAs(lane, "builder-session", "builder-task");
    const own = path.join(R.clone, ".claude", "brief-rung.json");
    // [cross-repo, lane, rung] on one Write. `seen` is the path the cross-repo guard is shown.
    const allThree = (target, seen = target) => [R.crossRepo(seen), ...Object.values(bothGuards(R, target))];
    const denied = (verdicts) => verdicts.map((v) => v.denied);
    const reasons = (verdicts) => verdicts.map((v) => v.reason).join("\n");
    const passes = (verdicts, label) => assert.deepEqual(denied(verdicts), [false, false, false], `${label}: ${reasons(verdicts)}`);

    const inside = path.join(R.lane, "briefs", "chip.md");
    sidecar(R.clone, inside, { taskId: "pm-task" });
    passes(allThree(own), "under a declared root, the PM's own sidecar");
    passes(allThree(inside), "under a declared root, the brief");

    // OUTSIDE EVERY DECLARED ROOT. Where the rig's temp dir is itself an always-allowed scratch root,
    // the real path proves nothing, so the cross-repo guard is shown a stand-in outside all of them
    // (it never reads the disk). The other two guards always judge the real worktree.
    const outside = path.join(R.far, "briefs", "chip.md");
    const outsideRoot = alwaysAllowed(R, outside) ? path.join(path.parse(R.far).root, "kit-test-definitely-outside") : R.away;
    const seen = path.join(outsideRoot, "lane-far", "briefs", "chip.md");
    assert.equal(alwaysAllowed(R, seen), false, "precondition: the probe sits outside every always-allowed root");
    sidecar(R.clone, outside, { taskId: "pm-task" });
    passes(allThree(own), "outside every root, the PM's own sidecar is still its own file");
    const blocked = allThree(outside, seen);
    assert.deepEqual(denied(blocked), [true, false, false], reasons(blocked));
    assert.ok(blocked[0].reason.includes(`target ${seen} is outside this repo`), blocked[0].reason);
    assert.match(blocked[0].reason, /declare the root in `\.claude\/kit\.config\.json` `worktreeRoots` \(`init --worktree-roots <abs>`\) when it is a worktree of THIS repo/);
    // The cure, followed: the same write with that root declared. The deny above was about the
    // missing declaration and nothing else.
    config(R.clone, { worktreeRoots: [R.root, outsideRoot] });
    sidecar(R.clone, outside, { taskId: "pm-task" });
    passes(allThree(outside, seen), "with the root declared, the same brief");
  } finally { R.cleanup(); }
});

test("RUNG: the controller switch is the WRITER's for a brief and stays the OWNER's for a source write", () => {
  const R = rig();
  try {
    declare(R.clone);
    declare(R.lane);
    config(R.clone, { worktreeRoots: [R.root], repairController: false });
    config(R.lane, { repairController: true });
    const ledgerFile = execFileSync(process.execPath, ["--input-type=module", "-e",
      `const m = await import(${JSON.stringify(new URL("../hooks/repair-dispatch-state.mjs", import.meta.url).href)}); process.stdout.write(m.repairLedgerPath(${JSON.stringify(R.lane)}));`], { encoding: "utf8" });
    put(ledgerFile, "not json\n");
    const target = path.join(R.lane, "briefs", "a.md");
    sidecar(R.clone, target);
    const allowed = brief(R, target);
    assert.equal(allowed.denied, false, `the writer is opted out, so no repair ledger is read for its brief: ${allowed.reason}`);
    assert.equal(brief(R, path.join(R.lane, "src", "a.mjs")).denied, true, "the lane is opted in, so its source write is still checked");
    // And the other way round: an opted-in writer reads the (corrupt) ledger for a brief into an opted-out lane.
    config(R.clone, { worktreeRoots: [R.root], repairController: true });
    config(R.lane, { repairController: false });
    sidecar(R.clone, target);
    assert.match(brief(R, target).reason, /repair ledger|repository could hold a repair ledger/);
  } finally { R.cleanup(); }
});

test("RUNG: a live repair end to end. The PM's repair brief passes with an absolute target, confirm takes the lane's own path, and source admission stays the owner's", () => {
  const R = rig();
  try {
    config(R.clone, { worktreeRoots: [R.root], repairController: true });
    git(R.lane, "update-ref", "refs/remotes/origin/main", "HEAD");
    const base = git(R.lane, "rev-parse", "HEAD").trim();
    put(path.join(R.lane, "src", "x.mjs"), "export const x = 1;\n");
    git(R.lane, "add", "src/x.mjs");
    git(R.lane, "-c", "user.name=T", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "candidate");
    const commit = git(R.lane, "rev-parse", "HEAD").trim(), tree = git(R.lane, "rev-parse", "HEAD^{tree}").trim();
    const paths = ["src/x.mjs"];
    const expected = [["free", "free", "codex", "free"], ["a", "angle:a", "codex", "free"], ["b", "angle:b", "codex", "free"],
      ["external", "external", "claude", "folded"]].map(([seat_id, role, family, pass_type]) => ({ seat_id, role, family, pass_type, paths }));
    const options = { projectRoot: R.lane, sessionId: "orchestrator" };
    const id = { type: "aggregate_v2", task_id: "repair-task", changeset_id: "cs1" };
    const opened = recordAggregatePanelOpen({ ...id, kind: "panel_open", round: 1, phase: "repair_round", tier: "T2",
      frozen_commit: commit, frozen_tree: tree, base_ref: "origin/main", base_commit: base, expected_seats: expected,
      incoming_dispatch_event_id: null, incoming_worker_event_id: null, child_continuation_event_id: null, legacy_handoff_event_id: null }, options);
    assert.equal(opened.ok, true, opened.state);
    const closed = recordAggregatePanelClose({ ...id, kind: "panel_close", panel_open_event_id: opened.event_id,
      received_seats: expected.map(({ paths: inspected, ...seat }, i) => ({ ...seat, inspected_paths: inspected, reviewed_commit: commit,
        reviewed_tree: tree, verdict: i === 1 ? "NO-GO" : "GO", raw_finding_ids: i === 1 ? ["F1"] : [], artifact_receipt: `r-${i}`,
        artifact_sha256: String(i + 1).repeat(64), pre_loaded: false, packet_scope: "candidate-only" })) }, options);
    assert.equal(closed.ok, true, closed.state);
    const decided = recordAggregateDisposition({ ...id, kind: "disposition", panel_close_event_id: closed.event_id, pm_findings: [],
      finding_dispositions: { accepted: ["F1"], declined: [], note: [], followup: [] }, terminal_state: "CONTINUE",
      remediation_kind: "bounded", authorized_paths: paths, same_mechanism_repeated: false }, options);
    assert.equal(decided.ok, true, decided.state);
    const repair = { aggregate_controller: "aggregate_v2", task_id: "repair-task", changeset_id: "cs1",
      disposition_event_id: decided.event_id, panel_close_event_id: closed.event_id, next_round: 2, root_exit_event_id: null };
    const target = path.join(R.lane, "briefs", "fix.md");
    declareAs(R.clone, SID, "repair-task");
    declareAs(R.lane, "builder-session", "repair-task");
    sidecar(R.clone, target, { taskId: "repair-task" });
    assert.match(brief(R, target).reason, /repair and must bind/, "the writer's task is under repair: a build brief is refused");
    put(path.join(R.clone, ".claude", "brief-rung.json"), JSON.stringify({ sessionId: SID, target, nonce: "repair-brief",
      dispatch_kind: "repair", task_id: "repair-task", repair, checks: [{ command: "c", output: "o" }] }));
    const permitted = brief(R, target);
    assert.equal(permitted.denied, false, permitted.reason);
    put(target, "repair brief\n");
    // The controller records repo-relative paths, read from the checkout that holds the brief.
    const confirmed = confirmRepairBrief({ declaration: repair, brief_path: "briefs/fix.md" }, options);
    assert.equal(confirmed.ok, true, confirmed.state);
    // SOURCE admission is the owner's. The clone now declares a DIFFERENT task; had the writer's task
    // or root been used, the verified worker below would read as another program's path.
    declareAs(R.clone, SID, "pm-next-task");
    const source = (file) => R.guard("guard-brief-rung.mjs", { session_id: "builder-session", tool_name: "Write", tool_input: { file_path: path.join(R.lane, file) } });
    const unverified = source("src/x.mjs");
    assert.match(unverified.reason, /no typed worker-verification event/);
    assert.ok(unverified.reason.includes(`source-write admission reads THAT worktree's ${path.join(R.lane, ".claude", "task-lane.json")}`), unverified.reason);
    const worker = recordWorkerVerification({ task_id: "repair-task", repair_dispatch_event_id: confirmed.event_id },
      { projectRoot: R.lane, sessionId: "builder-session" });
    assert.equal(worker.ok, true, worker.state);
    const admitted = source("src/x.mjs");
    assert.equal(admitted.denied, false, admitted.reason);
    assert.match(source("src/outside.mjs").reason, /blocked the repair source write src\/outside\.mjs: this source path is outside the exact authorized-path set/);
    put(target, "changed after the worker verified it\n");
    assert.match(source("src/x.mjs").reason, /no longer matches the bytes/, "the brief bytes are read from the lane");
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

// ── v2.49.0 (D-352 finding 5): a historical round-four brief retried from ANOTHER worktree ────────
const stable = (v) => Array.isArray(v) ? `[${v.map(stable).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}`
    : JSON.stringify(v);
const stamped = (event) => ({ event_id: createHash("sha256").update(stable(event)).digest("hex"), event });
const HISTORICAL_BYTES = "historical repair 4\n";

// An ACCEPTED HISTORICAL round-four dispatch in `lane`: three real rounds, every row rewritten to the
// versionless grammar, then the round-four row a pre-policy controller stored (no `policy_version`, no
// `process_review_event_id`, a repo-relative target). Today's recorder will not mint it without a review.
function historicalRoundFour(lane) {
  const options = { projectRoot: lane, sessionId: "orchestrator" };
  const id = { type: "aggregate_v2", task_id: "repair-task", changeset_id: "cs1" };
  const ok = (result) => { assert.equal(result.ok, true, result.state); return result; };
  git(lane, "update-ref", "refs/remotes/origin/main", "HEAD");
  const base = git(lane, "rev-parse", "HEAD").trim(), paths = ["src/x.mjs"];
  const expected = [["free", "free", "codex", "free"], ["a", "angle:a", "codex", "free"], ["b", "angle:b", "codex", "free"],
    ["external", "external", "claude", "folded"]].map(([seat_id, role, family, pass_type]) => ({ seat_id, role, family, pass_type, paths }));
  const disposed = [];
  let incoming = { incoming_dispatch_event_id: null, incoming_worker_event_id: null };
  for (const round of [1, 2, 3]) {
    put(path.join(lane, "src", "x.mjs"), `export const x = ${round};\n`);
    git(lane, "add", "src/x.mjs");
    git(lane, "-c", "user.name=T", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", `candidate ${round}`);
    const commit = git(lane, "rev-parse", "HEAD").trim(), tree = git(lane, "rev-parse", "HEAD^{tree}").trim();
    const opened = ok(recordAggregatePanelOpen({ ...id, kind: "panel_open", round, phase: "repair_round", tier: "T2",
      frozen_commit: commit, frozen_tree: tree, base_ref: "origin/main", base_commit: base, expected_seats: expected,
      ...incoming, child_continuation_event_id: null, legacy_handoff_event_id: null }, options));
    const closed = ok(recordAggregatePanelClose({ ...id, kind: "panel_close", panel_open_event_id: opened.event_id,
      received_seats: expected.map(({ paths: inspected, ...seat }, i) => ({ ...seat, inspected_paths: inspected, reviewed_commit: commit,
        reviewed_tree: tree, verdict: i === 1 ? "NO-GO" : "GO", raw_finding_ids: i === 1 ? [`F${round}`] : [], artifact_receipt: `r-${i}`,
        artifact_sha256: String(i + 1).repeat(64), pre_loaded: false, packet_scope: "candidate-only" })) }, options));
    const decided = ok(recordAggregateDisposition({ ...id, kind: "disposition", panel_close_event_id: closed.event_id, pm_findings: [],
      finding_dispositions: { accepted: [`F${round}`], declined: [], note: [], followup: [] }, terminal_state: "CONTINUE",
      remediation_kind: round === 1 ? "bounded" : "root_replacement", authorized_paths: paths, same_mechanism_repeated: false }, options));
    const exit = round === 1 ? null : ok(recordAggregateRootExit({ ...id, kind: "root_exit", disposition_event_id: decided.event_id,
      shared_mechanism: "one shared defect", symptom_explanation: "symptoms", owner_state_yield_seams: ["seam"],
      replacement: "one correction", removed_workarounds: ["patch"], trigger_matrix: ["trigger closes"],
      closure_evidence: "evidence closes it" }, options));
    disposed.push({ disposition: decided.event_id, close: closed.event_id, exit: exit?.event_id ?? null });
    if (round === 3) break;
    const rel = `briefs/round-${round + 1}.md`;
    put(path.join(lane, rel), `repair ${round + 1}\n`);
    const receipt = ok(confirmRepairBrief({ declaration: { aggregate_controller: "aggregate_v2", task_id: "repair-task",
      changeset_id: "cs1", disposition_event_id: decided.event_id, panel_close_event_id: closed.event_id, next_round: round + 1,
      root_exit_event_id: exit?.event_id ?? null }, brief_path: rel }, options));
    const worker = ok(recordWorkerVerification({ task_id: "repair-task", repair_dispatch_event_id: receipt.event_id },
      { projectRoot: lane, sessionId: `worker-${round + 1}` }));
    incoming = { incoming_dispatch_event_id: receipt.event_id, incoming_worker_event_id: worker.event_id };
  }
  const remap = new Map();
  const rewrite = (v) => Array.isArray(v) ? v.map(rewrite)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, e]) => [k, rewrite(e)]))
      : typeof v === "string" ? (remap.get(v) ?? v) : v;
  const rows = loadRepairEventsForProject(lane).aggregate_events.map((row) => {
    const event = rewrite(row.event);
    delete event.policy_version;
    if (event.kind === "dispatch") delete event.process_review_event_id;
    if (event.kind === "disposition") delete event.same_mechanism_repeated;
    const legacy = stamped(event);
    remap.set(row.event_id, legacy.event_id);
    return legacy;
  });
  const third = disposed[2];
  const declaration = { aggregate_controller: "aggregate_v2", task_id: "repair-task", changeset_id: "cs1",
    disposition_event_id: remap.get(third.disposition), panel_close_event_id: remap.get(third.close),
    next_round: 4, root_exit_event_id: remap.get(third.exit) };
  const briefRel = "briefs/historical-round-4.md";
  put(path.join(lane, briefRel), HISTORICAL_BYTES);
  const { aggregate_controller, ...bound } = declaration;
  rows.push(stamped({ type: "aggregate_v2", kind: "dispatch", ...bound, recorded_at: "2026-01-01T00:00:00.000Z",
    session_id: "historical-orchestrator", source_round: 3, authorized_paths: paths, target_kind: "brief", target: briefRel,
    brief_sha256: createHash("sha256").update(HISTORICAL_BYTES).digest("hex"), brief_size: Buffer.byteLength(HISTORICAL_BYTES) }));
  const file = repairLedgerPath(lane);
  writeFileSync(file, `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`);
  const state = deriveAggregateRepairState(loadRepairEventsForProject(lane).aggregate_events, "repair-task");
  assert.deepEqual([state.active_dispatch?.event_id, state.active_dispatch?.next_round, state.active_dispatch?.policy_version,
    "process_review_event_id" in state.active_dispatch], [rows.at(-1).event_id, 4, undefined, false], "precondition: the historical row is ACCEPTED");
  return { declaration, briefRel, olderDisposition: remap.get(disposed[1].disposition), file, dispatchId: rows.at(-1).event_id };
}

// One repair sidecar in the WRITER's checkout, then the brief write through the real guard. `content` is what a Write leaves on disk (default:
// the accepted bytes); `null` sends a Write with no content; `payload` replaces the whole payload. The alias is decided on that content, never
// on the bytes on disk (D-379).
let retries = 0;
const retry = (R, target, declaration, { taskId = "repair-task", named = target, payload, argv, env, content = HISTORICAL_BYTES, writer = R.clone } = {}) => {
  put(path.join(writer, ".claude", "brief-rung.json"), JSON.stringify({ sessionId: SID, target: named, nonce: `retry-${++retries}`,
    dispatch_kind: "repair", task_id: taskId, repair: declaration, checks: [{ command: "c", output: "o" }] }));
  const write = { tool_name: "Write", tool_input: content === null ? { file_path: target } : { file_path: target, content } };
  return R.guard("guard-brief-rung.mjs", { session_id: SID, ...(payload ?? write) }, { argv, env: env ?? { CLAUDE_PROJECT_DIR: writer } });
};
const REVIEW_REQUIRED = /requires the exact fresh frontier process_review receipt/;
const CHANGED_SAME_SIZE = HISTORICAL_BYTES.replace("4", "5");

function historicalRig() {
  const R = rig();
  config(R.clone, { worktreeRoots: [R.root], repairController: true });
  declareAs(R.clone, SID, "repair-task");
  const H = historicalRoundFour(R.lane);
  return { R, H, target: path.join(R.lane, H.briefRel) };
}
const workerState = (H, R) => verifyRepairWorkerWrite({ task_id: "repair-task", session_id: "builder-session", target: "src/x.mjs" }, { projectRoot: R.lane });

test("RUNG: a Write of the accepted bytes into another worktree passes the historical retry, and nothing else does", () => {
  const { R, H, target } = historicalRig();
  try {
    const before = readFileSync(H.file, "utf8");
    const allowed = retry(R, target, H.declaration);
    assert.equal(allowed.denied, false, allowed.reason);
    assert.equal(readFileSync(H.file, "utf8"), before, "the retry appends nothing to the repair ledger");
    const rows = rungRows(R.clone).slice(-2);
    assert.deepEqual(rows.map((r) => r.decision), ["attempt", "allow"]);
    for (const row of rows) assert.ok(target.startsWith(row.target.split("…")[0]), `the rung row keeps the absolute target: ${row.target}`);
    // The alias is for the legacy match only: the sidecar still has to name the ABSOLUTE target.
    assert.match(retry(R, target, H.declaration, { named: H.briefRel }).reason, /was written for briefs\/historical-round-4\.md, not for this dispatch/);
    // The decision is the CONTENT, not the disk: a retry whose file is missing, or holds other bytes, still passes with the exact content.
    rmSync(target);
    assert.equal(retry(R, target, H.declaration).denied, false, "a missing file with the exact content is a legitimate retry write");
    put(target, CHANGED_SAME_SIZE);
    assert.equal(retry(R, target, H.declaration).denied, false, "an exact Write restores the accepted bytes");
    put(target, HISTORICAL_BYTES);
    // No alias without readable final content: Edit, MultiEdit, NotebookEdit, apply_patch, a Write with no or non-string content.
    const none = (label, payload, extra) => { const v = retry(R, target, H.declaration, { payload, ...extra }); assert.equal(v.denied, true, label); assert.match(v.reason, REVIEW_REQUIRED, label); };
    none("Edit", { tool_name: "Edit", tool_input: { file_path: target, old_string: "repair", new_string: "repair" } });
    none("MultiEdit", { tool_name: "MultiEdit", tool_input: { file_path: target, edits: [{ old_string: "repair", new_string: "repair" }] } });
    none("NotebookEdit", { tool_name: "NotebookEdit", tool_input: { notebook_path: target, new_source: HISTORICAL_BYTES } });
    none("apply_patch (Codex)", { ...patch(`*** Update File: ${target}`, "@@", "-historical repair 4", "+historical repair 4"), cwd: R.clone }, { argv: ["--project-dir", R.clone], env: {} });
    none("a Write with no content", undefined, { content: null });
    none("a Write whose content is not a string", { tool_name: "Write", tool_input: { file_path: target, content: 7 } });
    none("another tool name carrying content", { tool_name: "Create", tool_input: { file_path: target, content: HISTORICAL_BYTES } });
    // (d) The allowed brief admits no source write: only a verified worker gets one.
    const source = () => R.guard("guard-brief-rung.mjs", { session_id: "someone", tool_name: "Write", tool_input: { file_path: path.join(R.lane, "src", "x.mjs") } });
    assert.match(source().reason, /blocked the repair source write src\/x\.mjs: this exact source path is owned by another ACTIVE repair program/);
    declareAs(R.lane, "someone", "repair-task");
    assert.match(source().reason, /blocked the repair source write src\/x\.mjs: this session has no typed worker-verification event/);
    assert.equal(verifyRepairWorkerWrite({ task_id: "repair-task", session_id: "someone", target: "src/x.mjs" }, { projectRoot: R.lane }).state, "repair-worker-verification-missing");
  } finally { R.cleanup(); }
});

test("RUNG: a Write that changes the brief is denied while the old bytes sit on disk, and strands no worker", () => {
  const { R, H, target } = historicalRig();
  try {
    const worker = recordWorkerVerification({ task_id: "repair-task", repair_dispatch_event_id: H.dispatchId }, { projectRoot: R.lane, sessionId: "builder-session" });
    assert.equal(worker.ok, true, worker.state);
    assert.equal(workerState(H, R).ok, true, "precondition: the verified worker holds authority while the accepted bytes are on disk");
    const options = { projectRoot: R.lane, sessionId: "orchestrator" };
    const ledgerBefore = readFileSync(H.file, "utf8");
    // The PM's retry with an edited draft and a fresh nonce: same size, then another size, with the ACCEPTED bytes still on disk.
    for (const changed of [CHANGED_SAME_SIZE, `${HISTORICAL_BYTES}more\n`, ""]) {
      const denied = retry(R, target, H.declaration, { content: changed });
      assert.equal(denied.denied, true, `a Write of ${JSON.stringify(changed)} over the intact brief`);
      assert.match(denied.reason, REVIEW_REQUIRED);
      assert.equal(readFileSync(target, "utf8"), HISTORICAL_BYTES, "a denied write leaves the brief as it was");
      assert.equal(workerState(H, R).ok, true, "no stranded worker: its admission is unchanged after the denial");
      assert.equal(confirmRepairBrief({ declaration: H.declaration, brief_path: H.briefRel }, options).idempotent, true, "confirm still sees the accepted brief");
    }
    assert.equal(readFileSync(H.file, "utf8"), ledgerBefore, "nothing was appended to the repair ledger");
    // The identical-bytes retry is still ALLOWED, and leaves the worker where it was.
    assert.equal(retry(R, target, H.declaration).denied, false, "identical bytes");
    assert.equal(workerState(H, R).ok, true);
    // After the bytes change on disk by another route (a shell write): still denied, confirm refuses, the worker loses authority, and only the exact restore returns it.
    put(target, CHANGED_SAME_SIZE);
    assert.match(retry(R, target, H.declaration, { content: CHANGED_SAME_SIZE }).reason, REVIEW_REQUIRED, "still denied after");
    assert.equal(confirmRepairBrief({ declaration: H.declaration, brief_path: H.briefRel }, options).state, "aggregate-process-review-required");
    assert.deepEqual([workerState(H, R).ok, workerState(H, R).state], [false, "repair-brief-changed"]);
    assert.equal(retry(R, target, H.declaration).denied, false, "the exact Write is allowed");
    put(target, HISTORICAL_BYTES);   // the write the guard allowed
    assert.equal(workerState(H, R).ok, true, "and the worker is whole again");
  } finally { R.cleanup(); }
});

test("RUNG: the historical retry alias reaches no other path, task, disposition, changed content, linked or directory path, or unverified place", () => {
  const { R, H, target } = historicalRig();
  try {
    const refused = (label, verdict, why = REVIEW_REQUIRED) => {
      assert.equal(verdict.denied, true, label);
      assert.match(verdict.reason, why, label);
    };
    const other = path.join(R.lane, "briefs", "other.md");
    put(other, HISTORICAL_BYTES);
    refused("another path with the same bytes", retry(R, other, H.declaration));
    // The ledger keeps only the repo-relative path, so the same relative path in ANOTHER verified worktree with the exact accepted content is the same
    // retry (it writes identical bytes; the worker's brief is untouched). Changed content there is denied.
    assert.equal(retry(R, path.join(R.far, H.briefRel), H.declaration).denied, false, "same relative path, exact content, another verified worktree");
    refused("another worktree, changed content", retry(R, path.join(R.far, H.briefRel), H.declaration, { content: CHANGED_SAME_SIZE }));
    refused("another task", retry(R, target, { ...H.declaration, task_id: "other-task" }, { taskId: "other-task" }), /blocked the brief write/);
    refused("a task the writer does not declare", retry(R, target, H.declaration, { taskId: "other-task" }), /does not match the current task-lane declaration/);
    refused("another disposition", retry(R, target, { ...H.declaration, disposition_event_id: H.olderDisposition }), /cannot dispatch this brief/);
    refused("another root exit", retry(R, target, { ...H.declaration, root_exit_event_id: "a".repeat(64) }), /root-kind dispatch/);
    refused("a named process review", retry(R, target, { ...H.declaration, process_review_event_id: "b".repeat(64) }));
    // Unverified places: a plain folder, and ANOTHER repository's worktree, under a declared root, with the exact content.
    const foreign = path.join(R.root, "foreign");
    git(R.other, "worktree", "add", "-q", "-b", "foreign", foreign);
    for (const dir of [path.join(R.root, "plain"), foreign]) {
      put(path.join(dir, H.briefRel), HISTORICAL_BYTES);
      refused(`unverified ${dir}`, retry(R, path.join(dir, H.briefRel), H.declaration));
    }
    // A send is never a brief retry.
    refused("a send", R.guard("guard-brief-rung.mjs", { session_id: SID, tool_name: "mcp__x__send_message", tool_input: { session_id: "dest" } }),
      /blocked this cross-session send/);
    // A link AT the stored path: the write lands on the link's destination, which is another path.
    rmSync(target);
    symlinkSync(other, target);
    refused("the stored path is a link", retry(R, target, H.declaration, { named: other }));
    rmSync(target);
    mkdirSync(target);
    refused("the stored path is a directory", retry(R, target, H.declaration));
    rmSync(target, { recursive: true });
    put(target, HISTORICAL_BYTES);
    assert.equal(retry(R, target, H.declaration).denied, false, "and the restored file passes again");
  } finally { R.cleanup(); }
});

// Codex HARM 2: the reverse link. A .md spelled under an UNVERIFIED directory (a declared root) points into the verified checkout's accepted brief.
// The guard resolves the link before it places the target, so it sees the verified file; a path spelled through a link is never aliased.
test("RUNG: a link spelled under an unverified directory that points at the accepted brief gets no alias, through all three guards", () => {
  const { R, H, target } = historicalRig();
  try {
    const spelled = path.join(R.root, "plain", "briefs", "shortcut.md");
    mkdirSync(path.dirname(spelled), { recursive: true });
    symlinkSync(target, spelled);
    assert.equal(realpathSync(spelled), target, "precondition: the link resolves to the accepted brief in the verified worktree");
    const threeGuards = (content) => {
      const payload = { session_id: SID, tool_name: "Write", tool_input: { file_path: spelled, content } };
      put(path.join(R.clone, ".claude", "brief-rung.json"), JSON.stringify({ sessionId: SID, target, nonce: `link-${++retries}`, dispatch_kind: "repair",
        task_id: "repair-task", repair: H.declaration, checks: [{ command: "c", output: "o" }] }));
      return [R.guard("guard-cross-repo-writes.mjs", payload), R.guard("guard-lane-authoring.mjs", payload), R.guard("guard-brief-rung.mjs", payload)];
    };
    for (const [label, content] of [["the exact accepted bytes", HISTORICAL_BYTES], ["changed bytes", CHANGED_SAME_SIZE]]) {
      const [cross, lane, rung] = threeGuards(content);
      assert.deepEqual([cross.denied, lane.denied, rung.denied], [false, false, true], `${label}: the first two guards pass the spelling, the rung denies it (${rung.reason.slice(0, 120)})`);
      assert.match(rung.reason, REVIEW_REQUIRED, label);
    }
    assert.equal(readFileSync(target, "utf8"), HISTORICAL_BYTES, "nothing was written");
    // The same write spelled physically IS the retry the alias exists for.
    assert.equal(retry(R, target, H.declaration).denied, false);
  } finally { R.cleanup(); }
});

// Codex HARM 3 (D-381 H3): a session rooted in a SUBDIRECTORY of a checkout writes a brief under that checkout's top level. The resolver places it
// as another worktree. Parity is measured against the project-root session, which makes the same retry with a repo-relative target in its own checkout.
test("RUNG: a subdirectory-rooted session and the project-root session agree on the same-checkout historical retry", () => {
  const R = rig();
  try {
    config(R.clone, { worktreeRoots: [R.root], repairController: true });
    declareAs(R.clone, SID, "repair-task");
    const H = historicalRoundFour(R.clone);   // the program and its brief live in the canonical clone itself
    const sub = path.join(R.clone, "packages", "app");
    mkdirSync(sub, { recursive: true });
    config(sub, { repairController: true });
    declareAs(sub, SID, "repair-task");
    const abs = path.join(R.clone, H.briefRel);
    const rootSession = (content) => retry(R, abs, H.declaration, { named: H.briefRel, content });                                        // repo-relative target, project = the checkout
    const subSession = (content) => retry(R, abs, H.declaration, { named: abs, content, writer: sub });                                   // absolute target, project = packages/app
    const outcome = (v) => (v.denied ? (REVIEW_REQUIRED.test(v.reason) ? "denied:process-review" : `denied:${v.reason.slice(0, 80)}`) : "allowed");
    const table = {
      "exact bytes": [outcome(rootSession(HISTORICAL_BYTES)), outcome(subSession(HISTORICAL_BYTES))],
      "changed bytes": [outcome(rootSession(CHANGED_SAME_SIZE)), outcome(subSession(CHANGED_SAME_SIZE))],
    };
    console.log("H3 parity (project-root session | subdirectory session):", JSON.stringify(table));
    assert.deepEqual(table["exact bytes"], ["allowed", "allowed"], "the exact retry: parity");
    assert.equal(table["changed bytes"][1], "denied:process-review", "the subdirectory session never allows changed content");
    // The project-root session's same-checkout retry keeps its base behaviour (no byte check at all; v2.49.0 leaves it exactly as it was).
    assert.equal(table["changed bytes"][0], "allowed");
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
