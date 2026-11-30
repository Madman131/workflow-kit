// v2.48.0 MOST-RECENT MODELS (D-335). scripts/kit-models.json is the one place the kit names model
// ids. This file fails any kit-owned file that still names a retired id (path:line and the
// replacement), and holds the scripts, the doctrine and the seat files to that one source.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveWindow } from "../hooks/sensor-context-pressure.mjs";

const KIT = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => readFileSync(path.join(KIT, p), "utf8");
const flat = (p) => read(p).replace(/\s+/g, " ");
const MODELS = JSON.parse(read("scripts/kit-models.json"));
const currentIds = Object.values(MODELS.current).flatMap((family) => Object.values(family));

// THE DENY-LIST'S EXEMPTIONS, each by listed path with its reason. Everything else is scanned. An
// entry that no longer holds a retired id FAILS, so the list cannot outlive its reason.
const EXEMPT_PATHS = {
  "scripts/kit-models.json": "the deny-list itself, and the measured alias table",
  "hooks/sensor-context-pressure.mjs": "a context-WINDOW table of model families, not a seat binding (the new ids are checked below)",
  "tests/context-pressure.test.mjs": "old and dated ids are opaque inputs to the window-table tests",
  "tests/terminal-round-breaker.test.mjs": "old ids are opaque seat records in controller ledger fixtures",
  "tests/kit-controls-init.test.mjs": "old ids are opaque values passed through init's binding flags",
};
// Dated history: whole directories.
const EXEMPT_PREFIXES = { "docs/journal/": "dated design and review history" };
// README.md is exempt ONLY inside an older release's "What's new" section; the current release's
// section and every other part of the file are scanned.
function readmeExemptLines(text, version) {
  const exempt = new Set();
  let old = false;
  text.split("\n").forEach((line, i) => {
    if (/^## /.test(line)) {
      const m = /^## What's new in v(\d+\.\d+\.\d+)/.exec(line);
      old = Boolean(m) && m[1] !== version;
    }
    if (old) exempt.add(i + 1);
  });
  return exempt;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Matched on BOUNDARIES: a retired id is not found inside a longer one (…-5 is not …-5-5).
const retiredPatterns = Object.entries(MODELS.retired).map(([id, replacement]) => ({
  id, replacement, re: new RegExp(`(?<![A-Za-z0-9])${escapeRe(id)}(?![A-Za-z0-9]|[-.][A-Za-z0-9])`, "i"),
}));
const retiredIn = (line) => retiredPatterns.filter((p) => p.re.test(line));

function kitFiles() {
  return execFileSync("git", ["-C", KIT, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0").filter(Boolean);
}

test("no kit-owned file names a retired model id (path:line and the replacement)", () => {
  const version = read("VERSION").trim(), found = [], used = new Set();
  const files = kitFiles();
  assert.ok(files.length > 150 && files.includes("core/GATES.md"), `the scan must see the kit (${files.length} files)`);
  for (const rel of files) {
    let bytes;
    try { bytes = readFileSync(path.join(KIT, rel)); } catch (e) { if (e.code === "ENOENT") continue; throw e; }
    if (bytes.includes(0)) continue;   // binary
    const text = bytes.toString("utf8");
    const readmeExempt = rel === "README.md" ? readmeExemptLines(text, version) : null;
    const prefix = Object.keys(EXEMPT_PREFIXES).find((p) => rel.startsWith(p));
    text.split("\n").forEach((line, i) => {
      for (const hit of retiredIn(line)) {
        if (rel in EXEMPT_PATHS) used.add(rel);
        else if (prefix) used.add(prefix);
        else if (readmeExempt?.has(i + 1)) used.add("README.md (older sections)");
        else found.push(`${rel}:${i + 1} names retired "${hit.id}"; use "${hit.replacement}"`);
      }
    });
  }
  assert.deepEqual(found, [], `retired model ids:\n${found.join("\n")}`);
  for (const key of [...Object.keys(EXEMPT_PATHS), ...Object.keys(EXEMPT_PREFIXES), "README.md (older sections)"]) {
    assert.ok(used.has(key), `exemption "${key}" covers nothing any more: remove it`);
  }
});

test("the retired-id match works on boundaries, both ways", () => {
  const ids = (line) => retiredIn(line).map((p) => p.id);
  // Built from the table so this file holds no retired id of its own.
  for (const [retired, replacement] of Object.entries(MODELS.retired)) {
    assert.deepEqual(ids(`model: ${retired}.`), [retired], retired);
    assert.deepEqual(ids(`"${retired.toUpperCase()}"`), [retired], `${retired} in capitals`);
    assert.deepEqual(ids(`use ${replacement} here`), [], `${replacement} must not match a retired id inside it`);
    assert.deepEqual(ids(`x${retired}`), [], `${retired} glued to a word is a different token`);
  }
});

test("kit-models.json is coherent: no current id is retired, every replacement is current, plain ids only", () => {
  for (const id of currentIds) assert.ok(!(id in MODELS.retired), `current id ${id} is on the retired list`);
  for (const [id, replacement] of Object.entries(MODELS.retired)) assert.ok(currentIds.includes(replacement), `${id} is replaced by ${replacement}, which is not current`);
  for (const id of [...Object.values(MODELS.current.codex), ...Object.values(MODELS.current.claude), MODELS.current.gemini.id]) {
    assert.match(id, /^[A-Za-z0-9][A-Za-z0-9._-]*$/);
  }
  for (const family of ["codex", "claude", "gemini"]) assert.ok(MODELS.probes[family]?.length > 20, `${family} carries a probe receipt or says why not`);
});

test("GATES states the newest-model rule and names exactly the current ids in one paragraph", () => {
  const g = flat("core/GATES.md");
  assert.match(g, /\*\*SEATS BIND THE NEWEST MODEL OF THEIR FAMILY \(Owner rule\); a frontier Claude seat binds the newest Fable\.\*\*/);
  assert.match(g, /\*\*prove the exact id serves here\*\* with one recorded probe: it replied, and the served id was read from the CLI's own record of the run \(session record, result JSON or log\)\. Where a CLI echoes no served id, record what it did prove\./);
  assert.match(g, /Then move \*\*every repo's pins together\*\* and re-measure each friendly alias/);
  const at = g.indexOf("**Current ids**"), paragraph = g.slice(at, g.indexOf("*Both columns are capability-equal", at));
  assert.ok(at > 0 && paragraph.length > 100);
  const named = [...paragraph.matchAll(/`((?:gpt|claude)-[A-Za-z0-9.-]+)`/g)].map((m) => m[1]).sort();
  assert.deepEqual(named, [...Object.values(MODELS.current.codex), ...Object.values(MODELS.current.claude)].sort());
  assert.ok(paragraph.includes(`**Codex** workhorse \`${MODELS.current.codex.standard}\``));
  assert.ok(paragraph.includes(`frontier \`${MODELS.current.codex.highestStakes}\` for the highest-stakes cell only`));
  assert.ok(paragraph.includes(`**Claude** frontier \`${MODELS.current.claude.frontier}\``));
});

test("the Gemini seat follows the single source in both runners and in GATES", () => {
  const { displayName, id } = MODELS.current.gemini;
  const spoken = displayName.replace(/[()]/g, "");
  const g = read("core/GATES.md");
  assert.ok(g.includes(`uses ${spoken} through the Antigravity CLI`), "GATES § Gemini gate names the current model");
  assert.ok(g.split("\n").some((line) => line.startsWith(`\`${id}\` at \`high\` effort`)), "GATES § frozen transport names the current id");
  const sh = read("scripts/cold-review-gemini.sh"), mjs = read("scripts/gemini-frozen-gate.mjs");
  assert.match(sh, /^MODEL="\$\(node -e .*current\.gemini\.displayName.*# gate-binding-ok:/m);
  assert.match(mjs, /\.current\.gemini\.id;/);
  assert.match(mjs, /^const SUBSCRIPTION_MODEL = subscriptionModel\(\);$/m);
  assert.match(mjs, /SUBSCRIPTION_EFFORT = "high"/);
  for (const [file, text] of [["cold-review-gemini.sh", sh], ["gemini-frozen-gate.mjs", mjs]]) {
    assert.ok(!text.includes(displayName) && !text.includes(id), `${file} must not carry its own copy of the model name`);
  }
  // Behaviour: the shell runner sends exactly that name, seen in its own dry run banner.
  const r = spawnSync("bash", [path.join(KIT, "scripts", "cold-review-gemini.sh"), "--design", "README.md", "--dry-run", "--no-log"], { cwd: KIT, encoding: "utf8" });
  assert.ok(r.stdout.includes(`payload that would be sent to ${displayName}`), `${r.status} ${r.stderr.slice(0, 400)}`);
});

test("the seat files: the frontier consult pins the newest Fable by id; the cold reviewer's alias resolves to the newest Opus", () => {
  assert.match(read("agents/frontier-consult.md"), new RegExp(`^model: ${escapeRe(MODELS.current.claude.frontier)}$`, "m"));
  assert.notEqual(MODELS.claudeAliases.fable, MODELS.current.claude.frontier, "the reason for the pin; once the alias catches up, revisit it");
  const alias = /^model: ([a-z]+)$/m.exec(read("agents/cold-reviewer.md"))?.[1];
  assert.equal(alias, "opus");
  assert.equal(MODELS.claudeAliases[alias], MODELS.current.claude.opus, "an alias that lags must be replaced by the id");
  const p = flat("PORTABILITY.md");
  assert.ok(p.includes(`\`frontier-consult\` **pins the id \`${MODELS.current.claude.frontier}\`**`));
  assert.ok(p.includes(`it resolved to \`${MODELS.current.claude.opus}\`, the newest Opus`));
});

test("the context-window sensor knows the current seat ids", () => {
  for (const key of ["frontier", "opus", "sonnet"]) {
    assert.deepEqual(resolveWindow(10, MODELS.current.claude[key], {}), { window: 1_000_000, source: "known family" }, MODELS.current.claude[key]);
  }
});

// The runner is copied into a scratch dir with its guard shim; a fake `codex` records its argv and
// writes a passing reply. No model is called.
function gateRig(modelsText) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-models-gate-"));
  const scripts = path.join(dir, "scripts"), bin = path.join(dir, "bin"), argvLog = path.join(dir, "argv");
  mkdirSync(path.join(scripts, "codex-gate-guard"), { recursive: true });
  mkdirSync(bin);
  copyFileSync(path.join(KIT, "scripts", "codex-gate.sh"), path.join(scripts, "codex-gate.sh"));
  copyFileSync(path.join(KIT, "scripts", "codex-gate-guard", "claude"), path.join(scripts, "codex-gate-guard", "claude"));
  chmodSync(path.join(scripts, "codex-gate-guard", "claude"), 0o755);
  if (modelsText !== null) writeFileSync(path.join(scripts, "kit-models.json"), modelsText);
  writeFileSync(path.join(bin, "codex"), `#!/usr/bin/env bash
printf '%s\\n' "$*" > "$FAKE_ARGV"
out=""; prev=""
for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done
receipt="$(sed -n 's/^RECEIPT: //p' | tail -n 1)"
printf 'VERDICT: GO\\nINSPECTED SCOPE: a.txt\\nRECEIPT: %s\\n' "$receipt" > "$out"
printf '{"type":"thread.started","thread_id":"thread-1"}\\n'
`);
  chmodSync(path.join(bin, "codex"), 0o755);
  const run = (extra = []) => {
    rmSync(argvLog, { force: true });
    const r = spawnSync("bash", [path.join(scripts, "codex-gate.sh"), "-o", path.join(dir, "out.txt"), "-C", dir, ...extra, "--", "review"],
      { encoding: "utf8", env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_ARGV: argvLog } });
    let argv = null;
    try { argv = readFileSync(argvLog, "utf8").trim(); } catch { /* codex never ran */ }
    return { ...r, argv };
  };
  return { run, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test("codex-gate reads its default model from kit-models.json, and the warm-resume hint names the model and effort used", () => {
  const rig = gateRig(read("scripts/kit-models.json"));
  try {
    const bare = rig.run();
    assert.equal(bare.status, 0, bare.stderr);
    assert.ok(bare.argv.includes(`-m ${MODELS.current.codex.standard} `), bare.argv);
    assert.ok(bare.argv.includes("model_reasoning_effort=high"), bare.argv);
    assert.ok(bare.stderr.includes(`warm delta rounds: scripts/codex-gate.sh -o OUT2 -m ${MODELS.current.codex.standard} -e high -C REPO --resume thread-1`), bare.stderr);
    const bound = rig.run(["-m", "some-model", "-e", "low"]);
    assert.equal(bound.status, 0, bound.stderr);
    assert.ok(bound.argv.includes("-m some-model ") && bound.argv.includes("model_reasoning_effort=low"), bound.argv);
    assert.ok(bound.stderr.includes("-o OUT2 -m some-model -e low -C REPO --resume thread-1"), bound.stderr);
  } finally { rig.cleanup(); }
});

test("codex-gate FAILS CLOSED when the default cannot be read, before any model call; -m still overrides", () => {
  const model = (value) => JSON.stringify({ current: { codex: { standard: value } } });
  const cases = { missing: null, "not JSON": "{", "no key": "{}", "no family": '{"current":{}}', "a number-shaped null": model(null), empty: model(""),
    "an option": model("-c"), "two words": model("a b"), "shell text": model("a;id") };
  for (const [label, text] of Object.entries(cases)) {
    const rig = gateRig(text);
    try {
      const r = rig.run();
      assert.equal(r.status, 2, `${label}: ${r.stderr}`);
      assert.match(r.stderr, /cannot read a default model: .*kit-models\.json must hold a plain model id at current\.codex\.standard/, label);
      assert.equal(r.argv, null, `${label}: codex must not run`);
      const override = rig.run(["-m", "some-model", "-e", "high"]);
      assert.equal(override.status, 0, `${label} with -m: ${override.stderr}`);
    } finally { rig.cleanup(); }
  }
});

test("both Gemini runners fail closed without a readable model", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-models-gemini-"));
  try {
    mkdirSync(path.join(dir, "scripts"));
    for (const name of ["cold-review-gemini.sh", "gemini-frozen-gate.mjs"]) copyFileSync(path.join(KIT, "scripts", name), path.join(dir, "scripts", name));
    const sh = () => spawnSync("bash", [path.join(dir, "scripts", "cold-review-gemini.sh"), "--help"], { encoding: "utf8" });
    const mjs = () => spawnSync(process.execPath, [path.join(dir, "scripts", "gemini-frozen-gate.mjs")], { encoding: "utf8" });
    for (const text of [null, "{", '{"current":{"gemini":{}}}', '{"current":{"gemini":{"displayName":"a;b","id":"a b"}}}']) {
      if (text !== null) writeFileSync(path.join(dir, "scripts", "kit-models.json"), text);
      const a = sh(), b = mjs();
      assert.equal(a.status, 2, `${text}: ${a.stderr}`);
      assert.match(a.stderr, /cannot read the review model/);
      assert.notEqual(b.status, 0, `${text}: ${b.stderr}`);
      assert.match(b.stderr, /kit-models\.json/);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
