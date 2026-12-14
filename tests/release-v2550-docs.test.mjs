// v2.55.0 KIT-LANDING-ORDER: the version, the release note, and the landing order in all five places:
// at a chip landing FIRST start the next approved chip's first step (in the background), THEN write the digest and report;
// a report ends a turn with nothing running only as the program's finished report.
// Mutation proof: scripts/mutate-landing-order.mjs (node scripts/mutate-landing-order.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(KIT, p), "utf8");
const squash = (s) => s.replace(/\s+/g, " ");
const flat = (p) => squash(read(p));
// A section runs from its own `## ` heading to the NEXT `## ` heading, and must be found: a pin cannot read past the heading.
const section = (file, heading) => {
  const raw = read(file);
  const i = raw.indexOf(`\n${heading}\n`);
  assert.ok(i >= 0, `${file}: ${heading} present`);
  const j = raw.indexOf("\n## ", i + heading.length + 2);
  assert.ok(j > i, `${file}: a heading follows ${heading}`);
  return squash(raw.slice(i, j));
};
const note = (r, from, to) => {
  const i = r.indexOf(from), j = r.indexOf(to);
  assert.ok(i >= 0 && j > i, `${from} sits before ${to}`);
  return r.slice(i, j);
};

test("version is 2.55.0 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.55.0");
  assert.equal(JSON.parse(read("package.json")).version, "2.55.0");
  assert.match(read("README.md"), /^# workflow-kit — v2\.55\.0$/m);
});

test("the release note states the order, the finished-report branch, the byte cost, the banked check and the adopter step", () => {
  const n = note(flat("README.md"), "## What's new in v2.55.0", "## What's new in v2.54.0");
  // ORDERED, as one instruction: two separate phrase checks also pass with the report put first.
  assert.match(n, /at every chip landing FIRST start the next approved chip's first step in the background \(dispatch its Builder or seat, or launch its work as a background task\), THEN write the digest \(`\/thread-restart` Step 1 only\) and report the landing\./);
  assert.match(n, /the PM does the dispatching; `skills\/architect-build\/SKILL\.md` has the Architect only make sure that first step is running before it reports/);
  assert.match(n, /needs no Owner yes/);
  assert.match(n, /With no approved chip left there is nothing to start: the report is the program's finished report/);
  assert.match(n, /Only the program's finished report may end a turn with nothing running/);
  assert.match(n, /KIT-LANDING-STOP-CHECK/);
  assert.match(n, /No hook, no `settings\.json` change/);
  // the v2.54.0 note no longer orders report-then-go-on
  const old = note(flat("README.md"), "## What's new in v2.54.0", "## What's new in v2.53.0");
  assert.doesNotMatch(old, /report it, write the digest/);
  assert.match(old, /start the next approved chip, write the digest, then report/);
});

const SKILLS = [
  ["PM skill", "skills/orchestrate/SKILL.md", "the PM FIRST starts the next approved chip's first step in the background (no Owner yes)"],
  // The PM is the only dispatcher (ROUTING.md): the Architect makes sure the step runs, so it is never dispatched twice.
  ["Architect skill", "skills/architect-build/SKILL.md", "the Architect FIRST ensures the next approved chip's first step is running (PM dispatches; no Owner yes)"],
];

for (const [name, file, start] of SKILLS) {
  test(`${name}: start the next approved chip, THEN digest, THEN report`, () => {
    const s = section(file, "## Thread restart");
    assert.ok(
      s.includes(`1. At EVERY chip landing ${start}, THEN writes a pointer-style digest (\`/thread-restart\` Step 1 only) and reports. Only the program's finished report (no chip left) may end a turn with nothing running.`),
      "the landing sentence is present, word for word",
    );
    // the old order and an Owner ask are gone
    assert.doesNotMatch(s, /reports the landing[^.]*and goes on to the next approved chip/);
    assert.doesNotMatch(s, /ask(s)? the Owner (for a yes )?to start/i);
    assert.doesNotMatch(s, /and stops/);
  });
}

test("the two skills stay inside their word budgets (they were at the cap in v2.54.0)", () => {
  const words = (f) => read(f).split(/\s+/).filter(Boolean).length;
  assert.ok(words("skills/orchestrate/SKILL.md") <= 1400, "orchestrate <= 1400 words");
  assert.ok(words("skills/architect-build/SKILL.md") <= 550, "architect-build <= 550 words");
});

test("CLAUDE template: start the next approved chip, THEN digest and report; no longer than v2.54.0", () => {
  const t = section("templates/CLAUDE.md.tmpl", "## Thread restart");
  assert.ok(t.includes("At EVERY chip landing start the next approved chip, THEN write a digest (`/thread-restart` Step 1 only) and report; at ~70% (the sensor's hard-stop banner) stop and restart."));
  assert.doesNotMatch(t, /and go on to the next approved chip|180k/);
  assert.match(t, /Codex twin: `AGENTS\.md` § Thread restart/);
  const line = read("templates/CLAUDE.md.tmpl").split("\n").find((l) => l.startsWith("At EVERY chip landing start the next"));
  assert.ok(line, "the sentence is its own paragraph line");
  assert.ok(Buffer.byteLength(line.split(" Codex twin:")[0]) <= 182, "adopter CLAUDE.md files sit at the 8 KiB cap: the sentence is no longer than v2.54.0's 182 bytes");
});

test("Codex template: the same order; the paragraph grows by at most 5 bytes and the file stays inside its cap", () => {
  const raw = read("templates/AGENTS.md.tmpl");
  const s = section("templates/AGENTS.md.tmpl", "## Thread restart");
  assert.ok(s.includes("At EVERY landing start the next approved chip, run `/thread-restart` Step 1 only, THEN report; run all of it only when a corrected thread returns to obsolete work"));
  assert.match(s, /No token sensor, so no percentage trigger/);
  assert.doesNotMatch(s, /and go on;|Owner yes|ask(s)? the Owner/i);
  const para = raw.split("\n").find((l) => l.startsWith("After any auto-compaction re-read the snapshot"));
  assert.ok(para, "the paragraph is one line");
  // adopters' AGENTS.md copy this paragraph and sit within 3-8 bytes of 8 KiB: v2.54.0's paragraph was 420 bytes
  assert.ok(Buffer.byteLength(para) <= 425, `the Thread restart paragraph is ${Buffer.byteLength(para)} bytes (v2.54.0: 420, budget +5)`);
  assert.ok(Buffer.byteLength(raw) <= 8192, "AGENTS.md.tmpl stays under the 8 KiB entry cap");
});

test("the four texts agree: each starts the chip before it reports", () => {
  for (const f of ["skills/orchestrate/SKILL.md", "skills/architect-build/SKILL.md", "templates/CLAUDE.md.tmpl", "templates/AGENTS.md.tmpl"]) {
    const s = section(f, "## Thread restart");
    assert.match(s, /(FIRST starts|FIRST ensures|start) the next approved chip/, f);
    assert.match(s, /THEN (writes a pointer-style digest|write a digest|report)/, f);
    assert.doesNotMatch(s, /report(s)? (it|the landing)[^.;]*(and|then) (go|goes) on/i, f);
  }
});
