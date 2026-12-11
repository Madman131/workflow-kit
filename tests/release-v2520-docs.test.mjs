// v2.52.0 KIT-CONTEXT-ALARM: the version, the release note, the probe receipt, and the kit texts that state the sensor's behaviour.
// The sensor itself is pinned by tests/context-pressure.test.mjs (and mutation-proved by scripts/mutate-context-alarm.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(KIT, p), "utf8");
const flat = (p) => read(p).replace(/\s+/g, " ");

test("version is 2.52.0 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.52.0");
  assert.equal(JSON.parse(read("package.json")).version, "2.52.0");
  assert.match(read("README.md"), /^# workflow-kit — v2\.52\.0$/m);
});

test("the release note states the lines, the reset, the no-idle-warning decision and the adopter step", () => {
  const r = flat("README.md");
  assert.ok(r.indexOf("## What's new in v2.52.0") < r.indexOf("## What's new in v2.51.0"));
  const n = r.slice(r.indexOf("## What's new in v2.52.0"), r.indexOf("## What's new in v2.51.0"));
  assert.match(n, /150,000 tokens and hard-stops at 180,000/);
  assert.match(n, /WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS/);
  assert.match(n, /WORKFLOW_KIT_CONTEXT_ABS_HARD_TOKENS/);
  assert.match(n, /`compact_boundary`/);
  assert.match(n, /No idle warning, on purpose/);
  assert.match(n, /Stop measures too \(best effort\)/);
  assert.match(n, /never at a window change/);
  assert.match(n, /the app can auto-compact large threads/);
  assert.match(n, /no `settings\.json` change and no new hook event/i);
});

test("the hook header states the absolute lines, the epoch and why there is no idle warning", () => {
  const h = read("hooks/sensor-context-pressure.mjs").replace(/\n\/\/ ?/g, " ").replace(/\s+/g, " ");
  assert.match(h, /WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS \(default 150000\)/);
  assert.match(h, /WORKFLOW_KIT_CONTEXT_ABS_HARD_TOKENS \(default 180000\)/);
  assert.match(h, /so there is NO idle warning/i);
  assert.match(h, /UNPROVEN/);
  assert.match(h, /that has scrolled out of the tail resets nothing/);
  assert.match(h, /History resets ONLY at a compaction or a new session — never at a window change/);
  assert.match(h, /BEST EFFORT: whether the desktop writes the final assistant record before it runs Stop is UNPROVEN/);
});

test("the skills and the template tell an agent about the absolute lines", () => {
  // skills/orchestrate/SKILL.md is deliberately NOT edited: it is mirrored into ~/.claude/skills and ~/.agents/skills (npm run check:orchestrate-user), so an edit needs a global write.
  for (const f of ["skills/architect-build/SKILL.md"]) {
    const s = flat(f);
    assert.match(s, /; 150k\/180k tokens fire too\./, f);
    assert.match(s, /~70% stop and restart before further work/, f);
  }
  assert.match(flat("templates/CLAUDE.md.tmpl"), /at ~70% context or ~180k tokens \(the sensor's hard-stop banner\) stop and restart/);
});

test("the probe receipt names its evidence, its numbers and what it does not prove", () => {
  const d = flat("docs/CONTEXT_ALARM_PROBE.md");
  assert.match(d, /1,042 transcripts/);
  assert.match(d, /200,493/);
  assert.match(d, /334 \(95%\)/);
  assert.match(d, /\*\*Not proven\.\*\*/);
  assert.match(d, /\*\*Definitions\.\*\*/);
  assert.match(d, /SIGNED/);
  assert.match(d, /94 of 94/);
  assert.match(d, /\*\*How far the probe reaches\.\*\*/);
  assert.match(d, /scripts\/probe-compactions\.mjs/);
  assert.match(d, /scripts\/mutate-context-alarm\.mjs/);
});
