// v2.57.0: /consult and /panel ship as one body plus a shim per lane, and the runner they name works
// from a freshly adopted repo on a computer that is not the author's. NO MODEL IS CALLED: every CLI
// here is a stub under a scratch HOME, and the command run is the one the installed skill documents.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import assert from "node:assert/strict";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(KIT, p), "utf8");
const RUNNER = ".agents/skills/consult/scripts/expert.py";
const SYSTEM_PATH = "/usr/bin:/bin";
const root = mkdtempSync(path.join(os.tmpdir(), "kit-expert-panel-"));
after(() => rmSync(root, { recursive: true, force: true }));

const cleanEnv = () => { const e = { ...process.env }; delete e.NODE_OPTIONS; for (const k of Object.keys(e)) if (k.startsWith("NODE_TEST")) delete e[k]; return e; };
const repo = path.join(root, "adopter"), prompts = path.join(root, "codex-prompts");
mkdirSync(repo);
const init = spawnSync(process.execPath, [path.join(KIT, "bin", "init.mjs"), "--target", repo, "--repo-name", "adopter", "--codex-prompts-dir", prompts, "--skip-codex-lane"], { encoding: "utf8", env: cleanEnv() });

// What each real CLI prints for one clean answer, in the shape the runner parses.
const ANSWER = {
  codex: [{ type: "thread.started" }, { type: "turn.started" }, { type: "item.completed", item: { type: "reasoning", text: "thinking" } }, { type: "item.completed", item: { type: "agent_message", text: "from-codex" } }, { type: "turn.completed", usage: { output_tokens: 1 } }],
  claude: [{ type: "result", subtype: "success", is_error: false, num_turns: 1, modelUsage: { "claude-fable-5-2": {} }, usage: {}, result: "from-claude" }],
  agy: [{ init: { model: "gemini-4-neon-high", permission_mode: "request-review" } }, { event: "step_update", step_update: { step_type: "agent_response" } }, { event: "result", result: { status: "SUCCESS", response: "from-agy", usage: {} } }],
};
let n = 0;
// A computer: a HOME, the CLIs in ~/.local/bin, and optionally some only on PATH.
function computer({ local = [], onPath = [], answers = {} } = {}) {
  const home = path.join(root, `home-${n++}`), log = path.join(home, "log"), bin = path.join(home, "elsewhere"), runtime = path.join(home, "runtime");
  mkdirSync(log, { recursive: true });
  // A CLI from a package manager starts through a runtime (node, say) that sits in another PATH folder.
  mkdirSync(runtime);
  writeFileSync(path.join(runtime, "stub-runtime"), "#!/bin/sh\nexit 0\n");
  chmodSync(path.join(runtime, "stub-runtime"), 0o755);
  const put = (dir, name) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(log, `${name}.reply`), (answers[name] ?? ANSWER[name]).map((e) => JSON.stringify(e)).join("\n") + "\n");
    writeFileSync(path.join(dir, name), `#!/bin/sh\n${dir === bin ? "stub-runtime || exit 97\n" : ""}printf '%s\\n' "$@" > '${log}/${name}.argv'\n/usr/bin/env > '${log}/${name}.env'\ncat > '${log}/${name}.stdin'\ncat '${log}/${name}.reply'\n`);
    chmodSync(path.join(dir, name), 0o755);
  };
  for (const c of local) put(path.join(home, ".local", "bin"), c);
  for (const c of onPath) put(bin, c);
  return { log, env: { HOME: home, PATH: `${bin}:${runtime}:${SYSTEM_PATH}`, TMPDIR: root, OPENAI_API_KEY: "invalid", ANTHROPIC_API_KEY: "invalid", GEMINI_API_KEY: "invalid" } };
}
const launched = (pc) => readdirSync(pc.log).filter((f) => f.endsWith(".argv")).map((f) => f.slice(0, -5)).sort();
const sh = (pc, script) => {
  const r = spawnSync("/bin/sh", ["-c", script], { cwd: repo, encoding: "utf8", env: pc.env });
  let out = null; try { out = JSON.parse(r.stdout); } catch { /* a usage error prints no JSON */ }
  return { status: r.status, out, stderr: r.stderr };
};
const ask = (pc, args, brief = "BRIEF-7731 $(echo NOPE)") => sh(pc, `python3 -IB ${RUNNER} ${args} <<'END_T'\n${brief}\nEND_T\n`);
const documented = (skill) => { const m = /```sh\n([\s\S]*?)```/.exec(readFileSync(path.join(repo, ".agents", "skills", skill, "SKILL.md"), "utf8")); assert.ok(m, `${skill} documents one command`); return m[1]; };
const byAdviser = (out) => Object.fromEntries(out.responses.map((r) => [r.adviser, r]));

test("init puts both commands, for both lanes, and the runner into a new repo", () => {
  assert.equal(init.status, 0, init.stderr);
  for (const s of ["consult", "panel"]) {
    assert.equal(readFileSync(path.join(repo, ".agents", "skills", s, "SKILL.md"), "utf8"), read(`skills/${s}/SKILL.md`));
    for (const [lane, dst] of [["claude", path.join(repo, ".claude", "skills", s, "SKILL.md")], ["codex", path.join(prompts, `${s}.md`)]]) {
      assert.ok(existsSync(dst), `${lane} ${s} shim installed`);
      assert.match(readFileSync(dst, "utf8"), new RegExp(`^---\\nname: ${s}\\n[\\s\\S]*\\.agents/skills/${s}/SKILL\\.md`));
    }
  }
  assert.equal(readFileSync(path.join(repo, RUNNER), "utf8"), read("skills/consult/scripts/expert.py"));
  assert.match(init.stdout + init.stderr, /all resolve on disk/);
});

test("the documented /panel command asks all three once, with one brief, on stdin only", () => {
  const pc = computer({ local: ["codex", "claude", "agy"] });
  const r = sh(pc, documented("panel"));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.status, "complete");
  assert.deepEqual(r.out.responses.map((x) => x.answer), ["from-codex", "from-claude", "from-agy"]);
  assert.deepEqual(launched(pc), ["agy", "claude", "codex"]);
  const file = (f) => readFileSync(path.join(pc.log, f), "utf8");
  const packet = file("codex.stdin");
  assert.match(packet, /rainy-day radio show/);
  assert.equal(file("claude.stdin"), packet);
  assert.equal(JSON.parse(file("agy.stdin")).message.content, packet);
  for (const c of ["codex", "claude", "agy"]) {
    assert.doesNotMatch(file(`${c}.argv`), /rainy-day/, `${c}: the brief is never an argument`);
    assert.doesNotMatch(file(`${c}.env`), /_API_KEY=/, `${c}: no API key is passed on`);
  }
});

test("the documented /consult command asks only the named adviser, and shell text in a brief stays text", () => {
  const pc = computer({ local: ["codex", "claude", "agy"] });
  const r = sh(pc, documented("consult"));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(launched(pc), ["agy"]);
  const two = computer({ local: ["claude"] });
  assert.equal(ask(two, "consult Claude").out.responses[0].answer, "from-claude");
  assert.match(readFileSync(path.join(two.log, "claude.stdin"), "utf8"), /BRIEF-7731 \$\(echo NOPE\)/);
});

test("another computer: a CLI found only on PATH is used, one not installed is named, the rest still answer", (t) => {
  const pc = computer({ local: ["codex"], onPath: ["claude"] });
  // The runner also looks in the machine-wide folders, which a scratch HOME cannot hide: never reach a real agy.
  if (["/opt/homebrew/bin", "/usr/local/bin", ...SYSTEM_PATH.split(":")].some((d) => existsSync(path.join(d, "agy")))) return t.skip("this host has a machine-wide agy");
  const r = ask(pc, "panel --mode plan");
  assert.equal(r.status, 3, r.stderr);
  assert.equal(r.out.status, "partial");
  const a = byAdviser(r.out);
  assert.equal(a.astra.answer, "from-codex");
  assert.equal(a.fable.answer, "from-claude");
  assert.equal(a.neon.status, "missing");
  assert.equal(a.neon.reason, "The agy CLI is not installed on this computer.");
});

test("nothing is sent without a named adviser, with a credential, or for an unknown mode", () => {
  const pc = computer({ local: ["codex", "claude", "agy"] });
  for (const [args, brief] of [["consult"], ["consult someone"], ["panel astra"], ["panel --mode spot"], ["panel", "api_key=EXAMPLE-INVALID"], ["panel", " "]]) {
    const r = ask(pc, args, brief);
    assert.equal(r.status, 2, `${args}: ${r.stderr}`);
  }
  assert.deepEqual(launched(pc), []);
});

test("an answer from another model, or one that took an action, is reported missing and never retried", () => {
  const pc = computer({ local: ["codex", "claude", "agy"], answers: {
    codex: [{ type: "item.completed", item: { type: "command_execution" } }, ...ANSWER.codex],
    claude: [{ ...ANSWER.claude[0], modelUsage: { other: {} } }],
    agy: [{ init: { ...ANSWER.agy[0].init, model: "other" } }, ...ANSWER.agy.slice(1)],
  } });
  const r = ask(pc, "panel");
  assert.equal(r.status, 4, r.stderr);
  const a = byAdviser(r.out);
  assert.equal(a.astra.reason, "Unexpected Codex action.");
  assert.equal(a.fable.reason, "Claude model mismatch.");
  assert.equal(a.neon.reason, "Gemini model mismatch.");
});

test("the runner's model ids follow the kit's, and the text names no person", () => {
  const src = read("skills/consult/scripts/expert.py"), models = JSON.parse(read("scripts/kit-models.json"));
  const id = (k) => new RegExp(`"${k}": \\("[a-z]+", "([^"]+)"\\)`).exec(src)?.[1];
  assert.equal(id("fable"), models.current.claude.frontier);
  assert.equal(id("neon"), models.current.gemini.id);
  assert.match(id("astra"), /^gpt-[\d.]+-astra$/);
  assert.ok(!(id("astra") in models.retired));
  for (const s of ["consult", "panel"]) {
    const body = read(`skills/${s}/SKILL.md`);
    assert.doesNotMatch(body, /\bJosh\b|\$HOME/, `${s} fits any repo's Owner and any computer`);
    assert.match(body, /Do not use this inside a gate/);
  }
});
