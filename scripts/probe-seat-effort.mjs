#!/usr/bin/env node
// scripts/probe-seat-effort.mjs — prove, from OUTSIDE a Claude seat, what effort the harness REQUESTED for it.
//
//   node scripts/probe-seat-effort.mjs [--claude <bin>]        exit 0 all cases hold · 1 a case differs · 2 cannot run
//
// WHY: a seat cannot read its own effort (measured: Claude seats passed `high` called themselves "low"), so its
// self-report is never evidence. The harness's own API request is: it carries `output_config.effort`. This script
// starts a LOCAL mock of the Messages API (the Messages API is redirected to loopback and the key is a dummy; other outgoing connections are not blocked), points `claude -p` at it
// with ANTHROPIC_BASE_URL, has a main session at `medium` spawn each seat through the Agent tool, and reads the
// effort off the seat's own request. KIT-ONLY: it reads the seat files from this repo's agents/, so adopters do not copy it. Cases: the two kit seat files as shipped (file frontmatter), the Agent tool's
// `effort` parameter over a file, and a seat file with no `effort:` (it INHERITS the spawning session's effort).
// WHAT IT DOES NOT PROVE: that the API honours the request, or that another host (desktop app, SDK) sends the same
// request. Rerun after every Claude Code upgrade; the receipt is docs/SEAT_EFFORT_PROBE.md. It costs no tokens.
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bin = process.argv.includes("--claude") ? process.argv[process.argv.indexOf("--claude") + 1] : "claude";
// The expected values are FIXED here (the cells of core/GATES.md § Model · effort matrix), never read back from the file under test: a seat
// file that lost its `effort:` line must show DIFFERS, not pass against itself. tests/release-v2510-docs.test.mjs holds the files to these.
const MAIN = "medium"; // differs from both pinned values, so an inherited effort cannot pass for a pinned one
const SEATS = [
  { seat: "cold-reviewer", file: "agents/cold-reviewer.md", pinned: "high", marker: "You are a blind cold reviewer here" },
  { seat: "frontier-consult", file: "agents/frontier-consult.md", pinned: "xhigh", marker: "You are the frontier consult seat" },
];
const CASES = [
  ...SEATS.map((s) => ({ ...s, label: `${s.seat} as shipped`, param: null, expect: s.pinned, main: MAIN })),
  { ...SEATS[0], label: "cold-reviewer + Agent effort=low", param: "low", expect: "low", main: MAIN },
  // Inheritance: two different spawning efforts, so a CLI that sends one fixed value for an unpinned seat cannot pass both.
  { seat: "no-effort", file: null, marker: "PROBE-NO-EFFORT", label: "seat file with no effort:, spawned at low", param: null, expect: "low", main: "low" },
  { seat: "no-effort", file: null, marker: "PROBE-NO-EFFORT", label: "seat file with no effort:, spawned at high", param: null, expect: "high", main: "high" },
];

const sse = (type, d) => `event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`;
function mock(state) {
  return http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) { res.writeHead(404); return res.end("{}"); }
    if (req.url.includes("count_tokens")) { res.writeHead(200, { "content-type": "application/json" }); return res.end('{"input_tokens":10}'); }
    const j = JSON.parse(Buffer.concat(chunks).toString());
    const sys = typeof j.system === "string" ? j.system : JSON.stringify(j.system || "");
    const agentTool = (j.tools || []).map((t) => t.name).find((n) => n === "Agent" || n === "Task");
    const spawnIt = agentTool && !JSON.stringify(j.messages || "").includes("tool_result");
    if (state.spawned && sys.includes(state.c.marker)) state.seen.push({ model: j.model, effort: j.output_config?.effort });
    if (spawnIt) state.spawned = true; // a seat request counts only after the main session has been told to spawn it
    const input = { subagent_type: state.c.seat, description: "probe", prompt: "ok", ...(state.c.param ? { effort: state.c.param } : {}) };
    const msg = { id: "msg_mock", type: "message", role: "assistant", model: j.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
    if (!j.stream) { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ ...msg, content: [spawnIt ? { type: "tool_use", id: "toolu_01MOCK", name: agentTool, input } : { type: "text", text: "ok" }], stop_reason: spawnIt ? "tool_use" : "end_turn" })); }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(sse("message_start", { message: msg }));
    res.write(sse("content_block_start", { index: 0, content_block: spawnIt ? { type: "tool_use", id: "toolu_01MOCK", name: agentTool, input: {} } : { type: "text", text: "" } }));
    res.write(sse("content_block_delta", { index: 0, delta: spawnIt ? { type: "input_json_delta", partial_json: JSON.stringify(input) } : { type: "text_delta", text: "ok" } }));
    res.write(sse("content_block_stop", { index: 0 }));
    res.write(sse("message_delta", { delta: { stop_reason: spawnIt ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }));
    res.write(sse("message_stop", {})); res.end();
  });
}

const ver = spawnSync(bin, ["--version"], { encoding: "utf8" });
if (ver.error || ver.status !== 0) { console.error(`probe-seat-effort: cannot run "${bin}" (${ver.error?.message || "exit " + ver.status})`); process.exit(2); }
const state = { c: null, seen: [], spawned: false };
const server = mock(state);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const root = mkdtempSync(path.join(os.tmpdir(), "seat-probe-"));
let failed = 0;
console.log(`claude ${ver.stdout.trim()} · main session effort per case · Messages API redirected to a local mock, dummy key`);
console.log("| case | seat model | requested effort | expected | result |\n|---|---|---|---|---|");
try {
  for (const [i, c] of CASES.entries()) {
    const work = path.join(root, `case${i}`); mkdirSync(path.join(work, ".claude", "agents"), { recursive: true });
    if (c.file) copyFileSync(path.join(KIT, c.file), path.join(work, ".claude", "agents", `${c.seat}.md`));
    else writeFileSync(path.join(work, ".claude", "agents", `${c.seat}.md`), `---\nname: ${c.seat}\ndescription: Probe seat.\nmodel: sonnet\ntools: []\n---\n${c.marker}. Reply ok.\n`);
    state.c = c; state.seen = []; state.spawned = false;
    await new Promise((resolve) => {
      const p = spawn(bin, ["-p", "--model", "sonnet", "--effort", c.main, "--no-session-persistence", "--allowedTools", "Agent", "--output-format", "json", "go"],
        { cwd: work, stdio: ["ignore", "ignore", "ignore"], env: { ...process.env, ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`, ANTHROPIC_API_KEY: "sk-ant-dummy-local-mock" } });
      const t = setTimeout(() => p.kill(), 120000); p.on("close", () => { clearTimeout(t); resolve(); });
    });
    const got = state.seen[0];
    const ok = state.seen.length >= 1 && state.seen.every((r) => r.effort === c.expect);
    if (!ok) failed++;
    console.log(`| ${c.label} | ${got?.model ?? "-"} | ${got?.effort ?? "NO SEAT REQUEST SEEN"} | ${c.expect} | ${ok ? "OK" : "DIFFERS"} |`);
  }
} finally { server.close(); rmSync(root, { recursive: true, force: true }); }
console.log(failed ? `\n${failed} case(s) DIFFER: the doctrine's effort claim is not proven for this Claude Code build.` : "\nAll cases hold: the effort is requested as the seat file or the Agent parameter says.");
process.exit(failed ? 1 : 0);
