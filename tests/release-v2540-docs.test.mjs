// v2.54.0 KIT-NO-PAUSE: the version, the release note, and the kit texts that say a landing never stops a thread.
// The sensor itself is pinned by tests/context-pressure.test.mjs (and mutation-proved by scripts/mutate-context-alarm.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(KIT, p), "utf8");
const flat = (p) => read(p).replace(/\s+/g, " ");
const section = (s, from) => { const i = s.indexOf(from); assert.ok(i >= 0, `${from} present`); return s.slice(i, i + 1600); };

test("version is 2.54.0 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.54.0");
  assert.equal(JSON.parse(read("package.json")).version, "2.54.0");
  assert.match(read("README.md"), /^# workflow-kit — v2\.54\.0$/m);
});

test("the release note states the landing rule, the one line, what stayed and the adopter step", () => {
  const r = flat("README.md");
  assert.ok(r.indexOf("## What's new in v2.54.0") < r.indexOf("## What's new in v2.53.0"));
  const n = r.slice(r.indexOf("## What's new in v2.54.0"), r.indexOf("## What's new in v2.53.0"));
  assert.match(n, /A landing never stops a thread/);
  assert.match(n, /nothing is pushed without it/);
  assert.match(n, /ONE absolute line at 150,000 tokens/);
  assert.match(n, /never says stop or restart/);
  assert.match(n, /The 180,000 line and `WORKFLOW_KIT_CONTEXT_ABS_HARD_TOKENS` are gone/);
  assert.match(n, /The 50% and 70% lines are exactly as they were/);
  assert.match(n, /one-time Stop announcement stays/);
  assert.match(n, /orchestrate user-install parity/);
  assert.match(n, /No `settings\.json` change and no new hook event/);
});

test("the hook header says the line is a note, why it never stops a thread, and keeps the Stop announcement", () => {
  const h = read("hooks/sensor-context-pressure.mjs").replace(/\n\/\/ ?/g, " ").replace(/\s+/g, " ");
  assert.match(h, /ONE absolute NOTE at 150000 tokens/);
  assert.match(h, /save or refresh the digest and KEEP WORKING\. It never says stop or restart, is not an Owner banner and is not enforced as a first line/);
  assert.match(h, /WHY NOT STOP \(v2\.54\.0\)/);
  assert.doesNotMatch(h, /ABS_HARD_TOKENS \(default/);
});

test("a landing never stops a thread: the PM skill, the Architect skill and the CLAUDE template", () => {
  const pm = section(flat("skills/orchestrate/SKILL.md"), "## Thread restart");
  const ar = section(flat("skills/architect-build/SKILL.md"), "## Thread restart");
  for (const [who, s] of [["PM", pm], ["Architect", ar]]) {
    assert.match(s, /writes a pointer-style digest via `\/thread-restart` and goes on to the next approved chip/, who);
    assert.match(s, /goes on to the next approved chip, even while a push GO is pending \(nothing is pushed without it\)/, who);
    assert.doesNotMatch(s, /and stops/, `${who}: the landing no longer ends in a stop`);
    assert.doesNotMatch(s, /150k\/180k|180k/, who);
  }
  {
    assert.match(ar, /the 150k-token note says save or refresh the digest and keep working/);
  }
  const t = section(flat("templates/CLAUDE.md.tmpl"), "## Thread restart");
  assert.match(t, /At EVERY chip landing report the landing, write a pointer-style digest via `\/thread-restart` and go on to the next chip; at ~70% context \(the sensor's hard-stop banner\) stop and restart\./);
  assert.doesNotMatch(t, /and stop;|180k/);
  // the adopter CLAUDE.md caps are tight: the new line is no longer than the old one (189 bytes for the changed sentence)
  const sentence = read("templates/CLAUDE.md.tmpl").split("\n").find((l) => l.startsWith("At EVERY chip landing report the landing")).split(" Codex twin:")[0];
  assert.ok(Buffer.byteLength(sentence) <= 189, `the template sentence is ${Buffer.byteLength(sentence)} bytes`);
});

test("the Codex template: digest at a landing and go on; restart only after a compaction or a corrected thread", () => {
  const s = section(flat("templates/AGENTS.md.tmpl"), "## Thread restart");
  assert.match(s, /at EVERY chip landing and go on; restart only after an auto-compaction or when a corrected thread returns to obsolete work/);
  assert.match(s, /No token sensor, so no percentage trigger/);
});
