// v2.51.0 KIT-SEAT-EFFORT: the version, the effort the two Claude seat files bind, the doctrine that a seat's effort is the REQUESTED value and
// never its self-report, the probe script and its receipt, and the release note. The probe's behaviour against a real `claude` is the script
// itself (node scripts/probe-seat-effort.mjs): it needs the CLI, so this file pins only what can be read without one.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(KIT, p), "utf8");
const flat = (p) => read(p).replace(/\s+/g, " ");
const front = (p) => Object.fromEntries((read(p).match(/^---\n([\s\S]*?)\n---/)?.[1] || "").split("\n").map((l) => l.match(/^(\w+):\s*(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
// The seat files and the cell of core/GATES.md § Model · effort matrix each binds (a test holds the file to the cell).
const SEATS = { "agents/cold-reviewer.md": "high", "agents/frontier-consult.md": "xhigh" };

test("version is 2.51.0 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.51.0");
  assert.equal(JSON.parse(read("package.json")).version, "2.51.0");
  assert.match(read("README.md"), /^# workflow-kit — v2\.51\.0$/m);
});

test("every kit seat file declares a valid effort, and the two Claude seats bind their matrix cells", () => {
  const files = readdirSync(path.join(KIT, "agents")).filter((f) => f.endsWith(".md")).map((f) => `agents/${f}`).sort();
  assert.deepEqual(files, Object.keys(SEATS).sort(), "a new kit seat file must be added to SEATS with its matrix cell");
  for (const [file, cell] of Object.entries(SEATS)) {
    const fm = front(file);
    assert.ok(EFFORTS.includes(fm.effort), `${file}: effort must be one of ${EFFORTS.join("/")}, got ${fm.effort}`);
    assert.equal(fm.effort, cell, `${file}: effort is its matrix cell`);
    assert.ok(fm.model, `${file}: model is declared beside the effort`);
  }
  // the matrix names the same cells: workhorse high, frontier xhigh
  const g = flat("core/GATES.md");
  assert.match(g, /\| \*\*Ordinary new T2[^|]*\| \*\*workhorse · high\*\* \| \*\*workhorse · high\*\* \|/);
  assert.match(g, /\| \*\*Action flag[^|]*\| \*\*frontier · xhigh\*\* \| \*\*frontier · xhigh\*\* \|/);
});

test("the doctrine says a Claude seat's effort is what was requested, and a self-report is logged as reported", () => {
  const g = flat("core/GATES.md");
  const i = g.indexOf("A CLAUDE SEAT'S EFFORT IS WHAT THE HARNESS REQUESTED");
  assert.ok(i > 0, "the GATES bullet exists");
  const b = g.slice(i, g.indexOf("**`max` and `ultra` are NOT standing defaults", i));
  for (const must of ["NEVER EVIDENCE", "`requested: <value> via <agent file | Agent parameter | CLI --effort flag>`", "`reported:`", "workflow-kit's `scripts/probe-seat-effort.mjs`", "workflow-kit's `docs/SEAT_EFFORT_PROBE.md`",
    "overrides the file", "INHERITS the spawning session's effort", "`cold-reviewer` seat file binds `effort: high`", "`frontier-consult` seat file binds `effort: xhigh`", "passes `effort` on the Agent call", "host not probed", "Not proven"])
    assert.ok(b.includes(must), `GATES bullet names ${must}`);
  // the doctrine adopters carry must never name a kit-only file bare
  for (const f of ["core/GATES.md", "core/REVIEW.md", "templates/BINDINGS.md.tmpl", "skills/orchestrate/CHIP_BRIEF.md", "skills/orchestrate/RUNG_ZERO.md"])
    for (const m of flat(f).matchAll(/(.{16})(scripts\/probe-seat-effort\.mjs|docs\/SEAT_EFFORT_PROBE\.md)/g))
      assert.equal(m[1] === "workflow-kit's `", true, `${f} names ${m[2]} without "workflow-kit's"`);
  assert.match(flat("core/REVIEW.md"), /concrete model\/effort \(Claude: requested, never self-reported\)/);
  assert.match(flat("skills/orchestrate/CHIP_BRIEF.md"), /silently substituting\.\*\* \(Claude: requested, never self-reported\.\)/);
  assert.match(flat("skills/orchestrate/RUNG_ZERO.md"), /a Claude seat's: requested via file or parameter, never self-reported/);
  assert.match(flat("templates/BINDINGS.md.tmpl"), /A Claude seat's effort is what was requested, never its own word for it \(log `requested: <value> via <agent file \| Agent parameter \| CLI --effort flag>`; its own word is `reported:`, never the effort/);
});

test("the probe script refuses to pretend: a missing claude is exit 2, and it names the cases and the mock", () => {
  const r = spawnSync(process.execPath, ["scripts/probe-seat-effort.mjs", "--claude", "claude-binary-that-does-not-exist"], { cwd: KIT, encoding: "utf8" });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /cannot run/);
  const s = read("scripts/probe-seat-effort.mjs");
  // the probe's expectations are fixed in the script (never read back from the file it tests) and equal the files' own effort lines
  for (const [file, cell] of Object.entries(SEATS)) assert.ok(s.includes(`file: "${file}", pinned: "${cell}"`), `${file} is expected at ${cell} in the probe`);
  assert.doesNotMatch(s, /fm\(/, "no expectation is read from the seat file");
  assert.match(s, /spawned at low/); assert.match(s, /spawned at high/);
  for (const must of ["ANTHROPIC_BASE_URL", "output_config?.effort", "agents/cold-reviewer.md", "agents/frontier-consult.md", "seat file with no effort:"])
    assert.ok(s.includes(must), `probe carries ${must}`);
});

test("the receipt records the measurement and what it does not prove", () => {
  const d = flat("docs/SEAT_EFFORT_PROBE.md");
  for (const must of ["Claude Code 2.1.312", "`output_config.effort`", "claude-opus-5-5", "claude-fable-5-2", "the parameter wins", "`--effort` sets the session's effort (proven through inheritance, CLI only)", "`via CLI --effort flag`", "INHERITED from the spawning session", "Does not prove",
    "that the API serves the requested effort", "node scripts/probe-seat-effort.mjs"])
    assert.ok(d.includes(must), `receipt names ${must}`);
});

test("the release note states the finding, the binding, the record rule, the adopter step and the old-guard row", () => {
  const r = flat("README.md");
  const n = r.slice(r.indexOf("## What's new in v2.51.0"), r.indexOf("## What's new in v2.50.0"));
  assert.ok(n.length > 400, "the v2.51.0 note exists");
  for (const must of ["scripts/probe-seat-effort.mjs", "docs/SEAT_EFFORT_PROBE.md", "`effort: high`", "`effort: xhigh`", "inherits the spawning session's effort", "`requested: <value> via <agent file | Agent parameter | CLI --effort flag>`",
    "`reported:`", "Byte-copy the two seat files", "SIZE MISMATCH"]) assert.ok(n.includes(must), `note names ${must}`);
  assert.match(r, /\| long complete v2\.50\.0 report answering a short question \| block, "SIZE MISMATCH" \| pass \| pass \| pass \|/);
});
