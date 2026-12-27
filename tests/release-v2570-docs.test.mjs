// v2.57.0: the version, the release note, and the inventory line for /consult and /panel. What the two
// commands do is tested in expert-panel-skill.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(KIT, p), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");

test("version is 2.57.0 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.57.0");
  assert.equal(JSON.parse(read("package.json")).version, "2.57.0");
  assert.match(read("README.md"), /^# workflow-kit — v2\.57\.0$/m);
});

test("the release note says what ships, what it needs and that no rollout is owed", () => {
  const r = flat(read("README.md"));
  const i = r.indexOf("## What's new in v2.57.0"), j = r.indexOf("## What's new in v2.56.1");
  assert.ok(i >= 0 && j > i);
  const n = r.slice(i, j);
  assert.match(n, /never a gate, a gate seat, or permission to act/);
  assert.match(n, /Python 3\.9 or later and a signed-in `codex`, `claude` and `agy`/);
  assert.match(n, /Nothing is owed: the Owner does not want a rollout/);
});

test("the copied-verbatim inventory names both commands", () => {
  assert.match(flat(read("PORTABILITY.md")), /`\/kill-pass`, `\/consult`, `\/panel`; `\/consult` carries its runner, `skills\/consult\/scripts\/expert\.py`/);
});
