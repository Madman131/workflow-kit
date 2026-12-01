// v2.48.1: the version, the release note, the pointer on v2.48.0's brief-rung bullet and the portability
// line. Behaviour is pinned in worktree-lane-guard.test.mjs and observed in acceptance/plant-the-bug.sh.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const flat = (p) => read(p).replace(/\s+/g, " ");
const section = (from, to) => { const r = flat("README.md"); return r.slice(r.indexOf(from), r.indexOf(to)); };

test("version is 2.48.1 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.48.1");
  assert.equal(JSON.parse(read("package.json")).version, "2.48.1");
  assert.match(read("README.md"), /^# workflow-kit — v2\.48\.1$/m);
});

test("the release note says what was wrong, the fix, what did not change, the residual and the adopter steps", () => {
  const n = section("## What's new in v2.48.1", "## What's new in v2.48.0");
  assert.ok(n.length > 1500, "the v2.48.1 note sits above v2.48.0's");
  assert.match(n, /\*\*What was wrong \(v2\.48\.0\)\.\*\*/);
  assert.match(n, /`guard-lane-authoring` denied that write \(`session-mismatch`\)\. A PM had no Write-tool route\./);
  assert.match(n, /the rung is the DISPATCHER's obligation; only source-write admission belongs to the worktree's owner/);
  assert.match(n, /is judged against the writer's root/);
  assert.match(n, /with the ABSOLUTE path as `target`/);
  assert.match(n, /\*\*Prerequisite:\*\* the destination worktree must sit under a declared `worktreeRoots` entry, else `guard-cross-repo-writes` blocks the write, as before/);
  assert.match(n, /\*\*Not changed\.\*\*/);
  assert.match(n, /Source-write admission stays with the owner\./);
  assert.match(n, /`guard-lane-authoring` has NO exemption for a sidecar in another session's lane/);
  assert.match(n, /run `confirm-repair-brief\.mjs --confirm` from the checkout that holds the brief, with its repo-relative `brief_path`/);
  assert.match(n, /may send a build brief into a worktree whose task has one/);
  assert.match(n, /take v2\.48\.1's `hooks\/guard-brief-rung\.mjs` into `\.claude\/hooks\/` and `\.codex\/hooks\/` together/);
  assert.match(n, /Coming from v2\.47\.0, follow the v2\.48\.0 steps below with this release's blobs/);
});

test("the live docs do not leave the v2.48.0 placement standing", () => {
  const old = section("## What's new in v2.48.0", "## What's new in v2.47.0");
  assert.match(old, /\*\*Corrected in v2\.48\.1 \(above\):\*\* a brief in another worktree is judged against the DISPATCHER's checkout/);
  assert.match(flat("PORTABILITY.md"), /\*\*A brief's rung is the dispatcher's \(v2\.48\.1\)\.\*\*/);
  const header = read("hooks/guard-brief-rung.mjs").split("\nimport ")[0].replace(/\n\/\/ ?/g, " ").replace(/\s+/g, " ");
  assert.match(header, /THE RUNG IS THE DISPATCHER'S\./);
  assert.match(header, /SOURCE-WRITE ADMISSION IS THE OWNER'S/);
  assert.doesNotMatch(header, /is judged against THAT worktree's sidecar, task-lane and ledger|one ritual per ledger/);
});
