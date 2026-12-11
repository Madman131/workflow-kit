// workflow-kit — tests for the context-pressure PreToolUse sensor. Both polarities: a planted
// transcript at pressure produces the reminder as additionalContext (and only on bucket
// transitions), and every silence branch — below threshold, subagent payload, Codex-shaped
// payload, missing transcript, off switch — is observed as exit 0 with an EMPTY stdout.

import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { absLevelOf, banner, lastBoundary, levelOf, noteText, resolveWindow } from "../hooks/sensor-context-pressure.mjs";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = path.join(KIT, "hooks", "sensor-context-pressure.mjs");

function cleanEnv(extra = {}) {
  const e = { ...process.env };
  delete e.NODE_OPTIONS;
  for (const k of Object.keys(e)) if (k.startsWith("NODE_TEST") || k.startsWith("WORKFLOW_KIT_CONTEXT")) delete e[k];
  return { ...e, ...extra };
}
const usageLine = (tokens, model = "claude-test-1", extra = {}) => JSON.stringify({ type: "assistant", message: { id: `m${tokens}`, role: "assistant", model, usage: { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: tokens - 1000, output_tokens: 5 }, content: [{ type: "text", text: "x" }] }, ...extra });

test("resolveWindow trusts the override, then the marker, then the family list, then the size, then assumes", () => {
  assert.deepEqual(resolveWindow(10, "claude-test", { WORKFLOW_KIT_CONTEXT_WINDOW: "400000" }), { window: 400000, source: "override" });
  assert.equal(resolveWindow(10, "claude-sonnet-4-5 [1m]", {}).window, 1_000_000);
  assert.equal(resolveWindow(10, "us.anthropic.claude-fable-5-20260115-v1:0", {}).source, "known family");
  assert.equal(resolveWindow(10, "claude-fable-5-mini", {}).window, 200_000, "a letter suffix is a different model");
  assert.equal(resolveWindow(10, "claude-sonnet-5", {}).source, "known family", "Sonnet 5 ships a 1M window");
  assert.equal(resolveWindow(10, "notclaude-opus-5-20260115", {}).window, 200_000, "the family must start at a boundary, not mid-word");
  assert.equal(resolveWindow(10, "x", { WORKFLOW_KIT_CONTEXT_WINDOW: "1e6" }).source.startsWith("assumed"), true, "a malformed override is ignored, not parsed as 1");
  assert.equal(resolveWindow(350_000, "mystery", {}).source, "inferred from size (assumed 1M)");
  assert.match(resolveWindow(10, "mystery", {}).source, /assumed 200k/);
  assert.equal(levelOf(99_999, 200_000, 50, 70), 0);
  assert.equal(levelOf(100_000, 200_000, 50, 70), 1);
  assert.equal(levelOf(139_999, 200_000, 50, 70), 1);
  assert.equal(levelOf(140_000, 200_000, 50, 70), 2);
});

test("the sensor speaks at the threshold as additionalContext, once per level, and is silent on every other path", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-ctx-"));
  try {
    const transcript = path.join(dir, "t.jsonl");
    const state = path.join(dir, "state");
    const run = (payload, env = {}) => {
      const r = spawnSync(process.execPath, [HOOK], { cwd: dir, encoding: "utf8", input: typeof payload === "string" ? payload : JSON.stringify(payload),
        env: cleanEnv({ CLAUDE_PROJECT_DIR: dir, WORKFLOW_KIT_CONTEXT_STATE_DIR: state, ...env }) });
      assert.equal(r.status, 0, `exit 0 always: ${r.stderr}`);
      return r;
    };
    const speaks = (r) => r.stdout.includes("additionalContext");
    const base = { transcript_path: transcript, session_id: "sess-A", tool_name: "Edit", tool_input: { file_path: path.join(dir, "x.md") } };

    // Below threshold (200k assumed window, 50%): silent.
    writeFileSync(transcript, usageLine(80_000) + "\n");
    assert.equal(speaks(run(base)), false, "80k of 200k is below 50%");
    // At threshold: speaks, names the digest and the assumed window.
    writeFileSync(transcript, usageLine(100_000) + "\n");
    let r = run(base);
    assert.equal(speaks(r), true);
    const out = JSON.parse(r.stdout);
    assert.equal(out.hookSpecificOutput.hookEventName, "PreToolUse");
    assert.match(out.hookSpecificOutput.additionalContext, /^\*\*CONTEXT WINDOW WARNING — ~50%/);
    assert.match(out.hookSpecificOutput.additionalContext, /assumed 200k/);
    assert.match(r.stderr, /CONTEXT WINDOW WARNING/, "the same text goes to stderr for the transcript view");
    // Same level again: silent (each level fires once).
    writeFileSync(transcript, usageLine(115_000) + "\n");
    assert.equal(speaks(run(base)), false, "still level 1 — no repeat");
    writeFileSync(transcript, usageLine(121_000) + "\n");
    assert.equal(speaks(run(base)), false, "no 10%-step re-reminders any more");
    // 70%: the hard stop fires once.
    writeFileSync(transcript, usageLine(141_000) + "\n");
    r = run(base); assert.equal(speaks(r), true); assert.match(r.stdout, /HARD STOP ~71%/);
    writeFileSync(transcript, usageLine(148_000) + "\n");
    assert.equal(speaks(run(base)), false, "hard stop already fired");
    writeFileSync(transcript, usageLine(170_000) + "\n");
    assert.equal(JSON.parse(run(base).stdout).hookSpecificOutput.additionalContext, NOTE(170_000, 85), "crossing 150k later gives the note on its own, once");
    assert.equal(speaks(run(base)), false, "…and not again");
    // A different session has its own state: speaks at its first crossing.
    assert.equal(speaks(run({ ...base, session_id: "sess-B" })), true);
    // Window detection changes the denominator: a 1M family at 121k is 12% — silent.
    writeFileSync(transcript, usageLine(121_000, "claude-fable-5-20260101") + "\n");
    assert.equal(speaks(run({ ...base, session_id: "sess-C" })), false);
    writeFileSync(transcript, usageLine(520_000, "claude-fable-5-20260101") + "\n");
    r = run({ ...base, session_id: "sess-C" }); assert.equal(speaks(r), true); assert.match(r.stdout, /known family/);
    // Thresholds are tunable.
    writeFileSync(transcript, usageLine(45_000) + "\n");
    assert.equal(speaks(run({ ...base, session_id: "sess-D" }, { WORKFLOW_KIT_CONTEXT_THRESHOLD_PCT: "20" })), true, "20% of 200k is 40k");
    // A SUBAGENT's newest record does not measure the main session: main at 150k, then a sidechain
    // turn at 10k → still 75% → speaks; and a sidechain record at 190k after a main one at 20k → silent.
    writeFileSync(transcript, usageLine(150_000) + "\n" + usageLine(10_000, "claude-test-1", { isSidechain: true }) + "\n");
    r = run({ ...base, session_id: "sess-G" }); assert.equal(speaks(r), true); assert.match(r.stdout, /75%/);
    writeFileSync(transcript, usageLine(20_000) + "\n" + usageLine(190_000, "claude-test-1", { isSidechain: true }) + "\n");
    assert.equal(speaks(run({ ...base, session_id: "sess-H" })), false, "a subagent's context is not this session's pressure");
    // …nor does a subagent's MODEL pick the denominator: main 150k on a 200k model, then a sidechain
    // turn on a 1M family → still 75% of 200k → speaks.
    writeFileSync(transcript, usageLine(150_000) + "\n" + usageLine(10_000, "claude-fable-5-20260101", { isSidechain: true }) + "\n");
    r = run({ ...base, session_id: "sess-J" }); assert.equal(speaks(r), true, "the main session's model sets the window"); assert.match(r.stdout, /75%/);
    // A symlinked transcript path is out of model: silent.
    const linkT = path.join(dir, "link.jsonl"); symlinkSync(transcript, linkT);
    assert.equal(speaks(run({ ...base, session_id: "sess-K", transcript_path: linkT })), false, "symlinked transcript: silent");
    // A HIGHER level still fires after a window change: a warning at 120k on a 200k model (60%), then the same session on a 1M
    // model at 520k (over the absolute hard line) is level 2 > 1 and must speak. (History is never reset by a window change;
    // v2.52.0 moved this fixture from 180k, which is itself level 2, so it would no longer be a higher level.)
    writeFileSync(transcript, usageLine(120_000) + "\n");
    assert.equal(speaks(run({ ...base, session_id: "sess-I" })), true);
    writeFileSync(transcript, usageLine(520_000, "claude-fable-5-20260101") + "\n");
    r = run({ ...base, session_id: "sess-I" }); assert.equal(speaks(r), true, "a new denominator starts a new bucket series"); assert.match(r.stdout, /52%/);

    // SILENCE branches — exit 0 and EMPTY stdout, never a partial JSON.
    writeFileSync(transcript, usageLine(150_000) + "\n");
    for (const [label, payload, env] of [
      ["subagent payload (agent_id)", { ...base, session_id: "sess-E", agent_id: "sub-1" }, {}],
      ["subagent payload (agent_type)", { ...base, session_id: "sess-E", agent_type: "Explore" }, {}],
      ["non-regular transcript path", { ...base, session_id: "sess-E", transcript_path: dir }, {}],
      ["JSON primitive on stdin", "42", {}],
      ["Codex-shaped payload (no transcript_path)", { session_id: "sess-E", tool_name: "apply_patch", tool_input: { command: "*** Begin Patch" } }, {}],
      ["missing transcript", { ...base, session_id: "sess-E", transcript_path: path.join(dir, "absent.jsonl") }, {}],
      ["garbage stdin", "{nope", {}],
      ["off switch", { ...base, session_id: "sess-E" }, { WORKFLOW_KIT_CONTEXT_SENSOR: "false" }],
    ]) {
      r = run(payload, env);
      assert.equal(r.stdout, "", `${label}: silent`);
    }
    // …and the same session, with the switch back on, DOES speak — proving the silence above was the switch.
    assert.equal(speaks(run({ ...base, session_id: "sess-E" })), true);
    // A transcript with no usage record at all: silent (nothing to measure is not "under pressure").
    writeFileSync(transcript, JSON.stringify({ type: "user", message: { role: "user", content: "hi" } }) + "\n");
    assert.equal(speaks(run({ ...base, session_id: "sess-F" })), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("init installs the sensor and registers it on the write matcher once", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-ctx-adopt-"));
  try {
    const init = () => spawnSync(process.execPath, [path.join(KIT, "bin", "init.mjs"), "--target", dir, "--repo-name", "adopter",
      "--skip-codex-prompt", "--skip-codex-lane"], { encoding: "utf8", env: cleanEnv() });
    let r = init(); assert.equal(r.status, 0, r.stderr);
    const settings = () => JSON.parse(readFileSync(path.join(dir, ".claude", "settings.json"), "utf8"));
    const count = () => (settings().hooks?.PreToolUse ?? []).flatMap((g) => (g.matcher || "").includes("Edit") ? g.hooks ?? [] : [])
      .filter((h) => String(h.command).includes("sensor-context-pressure.mjs")).length;
    assert.equal(count(), 1, "registered once on the write matcher");
    r = init(); assert.equal(r.status, 0, r.stderr);
    assert.equal(count(), 1, "re-run does not duplicate");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("read-only state after the level fires: Stop never blocks, but the announcement still appears", () => {
  const t = rig();
  try {
    t.at(100_000); t.run(t.ups("ro"));
    const f = path.join(t.dir, "s", "workflow-kit-context-ro");
    assert.ok(existsSync(f), "the level fired and persisted");
    chmodSync(f, 0o444);
    let writable = true; try { writeFileSync(f, readFileSync(f)); } catch { writable = false; }
    if (!writable) {   // (skipped only where a superuser can write through 0444)
      for (let i = 0; i < 3; i++) assert.equal(t.run(t.stop("no banner", "ro")).stdout, "", `Stop ${i}: allow, never a repeat block`);
    }
    // (b) An announcement never blocks, so it still appears when its level cannot be remembered.
    t.at(150_000);
    assert.equal(t.ctx(t.run(t.ups("ro"))).split("\n")[0], HARD(75), "the hard stop is still announced with unwritable state");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

const WARN = (n) => `**CONTEXT WINDOW WARNING — ~${n}%: restart this thread at the next natural breakpoint (push / chip end)**`;
const HARD = (n) => `**CONTEXT WINDOW — HARD STOP ~${n}%: write the restart digest now and restart before further work**`;
function rig() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-ctx-lv-"));
  const transcript = path.join(dir, "t.jsonl");
  const state = path.join(dir, "s");
  const run = (payload, env = {}) => {
    const r = spawnSync(process.execPath, [HOOK], { cwd: dir, encoding: "utf8", input: typeof payload === "string" ? payload : JSON.stringify(payload),
      env: cleanEnv({ WORKFLOW_KIT_CONTEXT_STATE_DIR: state, ...env }) });
    assert.equal(r.status, 0, r.stderr);
    return r;
  };
  const at = (tokens) => writeFileSync(transcript, usageLine(tokens) + "\n");
  const ups = (sid = "s1") => ({ transcript_path: transcript, session_id: sid, hook_event_name: "UserPromptSubmit", prompt: "go" });
  const pre = (sid = "s1") => ({ transcript_path: transcript, session_id: sid, hook_event_name: "PreToolUse", tool_name: "Edit" });
  const stop = (msg, sid = "s1", extra = {}) => ({ transcript_path: transcript, session_id: sid, hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: msg, ...extra });
  const ctx = (r) => JSON.parse(r.stdout).hookSpecificOutput.additionalContext;
  return { dir, run, at, ups, pre, stop, ctx };
}

test("both banner texts are pinned verbatim, first line, with the verbatim instruction", () => {
  assert.equal(banner(1, 52), WARN(52));
  assert.equal(banner(2, 71), HARD(71));
  const t = rig();
  try {
    t.at(100_000);
    let c = t.ctx(t.run(t.ups()));
    assert.equal(c.split("\n")[0], WARN(50));
    assert.match(c, /^Put the line above VERBATIM as the FIRST line of your next message to the Owner\.$/m);
    t.at(150_000);
    c = t.ctx(t.run(t.ups()));
    assert.equal(c.split("\n")[0], HARD(75));
    assert.match(c, /^Put the line above VERBATIM as the FIRST line of your next message to the Owner\.$/m);
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("50 then 70 each fire once, across events; a direct jump to 70 fires only the hard stop and marks 50 done", () => {
  const t = rig();
  try {
    t.at(100_000);
    assert.equal(JSON.parse(t.run(t.ups()).stdout).hookSpecificOutput.hookEventName, "UserPromptSubmit");
    assert.equal(t.run(t.pre()).stdout, "", "PreToolUse after UserPromptSubmit at the same level: silent");
    t.at(145_000);
    assert.equal(t.ctx(t.run(t.pre())).split("\n")[0], HARD(73), "70 fires after 50");
    assert.equal(JSON.parse(t.run(t.pre()).stdout || "{}").hookSpecificOutput, undefined);
    // Direct jump on a fresh session.
    t.at(150_000);
    assert.equal(t.ctx(t.run(t.pre("j"))).split("\n")[0], HARD(75), "only the hard stop");
    t.at(100_000);
    assert.equal(t.run(t.pre("j")).stdout, "", "50 is marked done too (never fires after a jump)");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("Stop blocks when the banner is missing, allows and marks surfaced when present, blocks once, respects stop_hook_active, fails open", () => {
  const t = rig();
  try {
    t.at(100_000); t.run(t.ups());
    // Missing banner ⇒ block, with the banner in the reason.
    let r = t.run(t.stop("Done with the step."));
    let out = JSON.parse(r.stdout);
    assert.equal(out.decision, "block");
    assert.ok(out.reason.includes(WARN(50)));
    // One block per level: the same missing banner again is allowed.
    assert.equal(t.run(t.stop("Still no banner.")).stdout, "", "block cap: one per level");
    // Present banner (first line, trimmed) ⇒ allowed and surfaced.
    assert.equal(t.run(t.stop(`  ${WARN(50)}  \nrest`)).stdout, "");
    // Surfaced ⇒ a later message without the banner is not blocked.
    assert.equal(t.run(t.stop("plain")).stdout, "", "surfaced level never blocks again");
    // Surfaced without any block spent: the banner alone marks it, so a later bare message is not blocked.
    t.run(t.ups("q"));
    assert.equal(t.run(t.stop(WARN(50), "q")).stdout, "");
    assert.equal(t.run(t.stop("bare", "q")).stdout, "", "surfaced by the banner itself, no block was ever spent");
    // A banner that is not the FIRST line does not count (fresh session, exact first-line match).
    t.run(t.ups("k"));
    assert.equal(JSON.parse(t.run(t.stop(`intro\n${WARN(50)}`, "k")).stdout).decision, "block", "must be the first line");
    // stop_hook_active ⇒ allow, even with a missing banner and no block spent.
    t.run(t.ups("m"));
    assert.equal(t.run(t.stop("no banner", "m", { stop_hook_active: true })).stdout, "");
    assert.equal(JSON.parse(t.run(t.stop("no banner", "m")).stdout).decision, "block", "the active-skip spent nothing");
    // A hard stop after a surfaced warning blocks afresh, once.
    t.at(150_000); t.run(t.ups());
    out = JSON.parse(t.run(t.stop(WARN(50))).stdout);
    assert.equal(out.decision, "block");
    assert.ok(out.reason.includes(HARD(75)));
    // Fail-open: empty/malformed stdin, missing last_assistant_message, no state, off switch.
    t.run(t.ups("n"));
    for (const [label, payload, env] of [
      ["empty stdin", "", {}], ["malformed stdin", "{nope", {}],
      ["missing last_assistant_message", { transcript_path: "x", session_id: "n", hook_event_name: "Stop" }, {}],
      ["non-string last_assistant_message", t.stop(42, "n"), {}],
      ["no state for the session and no readable transcript", { ...t.stop("x", "never-seen"), transcript_path: "x" }, {}],
      ["off switch", t.stop("x", "n"), { WORKFLOW_KIT_CONTEXT_SENSOR: "false" }],
      ["subagent payload", t.stop("x", "n", { agent_id: "a" }), {}],
    ]) assert.equal(t.run(payload, env).stdout, "", `${label}: exit 0, no block`);
    assert.equal(JSON.parse(t.run(t.stop("x", "n")).stdout).decision, "block", "…and the state was untouched by those");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("init registers the sensor on UserPromptSubmit and Stop exactly once, upgrades an older settings file once, and re-init does not duplicate", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-ctx-ups-init-"));
  try {
    const prompts = path.join(dir, "codex-prompts");
    const init = (...more) => spawnSync(process.execPath, [path.join(KIT, "bin", "init.mjs"), "--target", dir, "--repo-name", "adopter",
      "--skip-codex-prompt", "--skip-codex-lane", "--codex-prompts-dir", prompts, ...more], { encoding: "utf8", env: cleanEnv() });
    const file = path.join(dir, ".claude", "settings.json");
    const settings = () => JSON.parse(readFileSync(file, "utf8"));
    const cmd = (event) => (settings().hooks?.[event] ?? []).flatMap((g) => g.hooks ?? []).filter((h) => String(h.command).includes("sensor-context-pressure.mjs")).length;
    let r = init(); assert.equal(r.status, 0, r.stderr);
    assert.equal(cmd("UserPromptSubmit"), 1);
    assert.equal(cmd("Stop"), 1);
    assert.equal(cmd("PreToolUse"), 1);
    // Upgrade path: an adopter file that has the v2.37.0 shape (no UserPromptSubmit group).
    const s = settings(); delete s.hooks.UserPromptSubmit;
    s.hooks.Stop[0].hooks = s.hooks.Stop[0].hooks.filter((h) => !String(h.command).includes("sensor-context-pressure")); writeFileSync(file, JSON.stringify(s, null, 2) + "\n");
    assert.equal(cmd("UserPromptSubmit"), 0); assert.equal(cmd("Stop"), 0);
    r = init("--force"); assert.equal(r.status, 0, r.stderr);
    assert.equal(cmd("UserPromptSubmit"), 1, "the upgrade adds the group once");
    r = init("--force"); assert.equal(r.status, 0, r.stderr);
    assert.equal(cmd("UserPromptSubmit"), 1, "re-init --force does not duplicate it");
    assert.equal(cmd("Stop"), 1, "the upgrade adds the Stop registration once; re-init does not duplicate it");
    assert.equal(settings().hooks.Stop.length, 1, "merged into the one Stop group");
    assert.equal(cmd("PreToolUse"), 1, "…nor the PreToolUse group");
    assert.equal(settings().hooks.UserPromptSubmit.length, 1, "one group, not several");
    // Never registered on Bash or send_message for this sensor.
    for (const g of settings().hooks.PreToolUse) if (g.matcher === "Bash" || String(g.matcher).includes("send_message")) assert.equal(JSON.stringify(g).includes("sensor-context-pressure"), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("v2.37.1 release: note wording and the paste-in snippet", () => {
  const readme = readFileSync(path.join(KIT, "README.md"), "utf8");
  const note = readme.slice(readme.indexOf("## What's new in v2.37.1"), readme.indexOf("## What's new in v2.37.0")).replace(/\s+/g, " ");
  assert.match(note, /\*\*Claude lane only\.\*\* This sensor is not registered in the Codex lane\. \(Corrected in v2\.40\.0: this bullet first said Codex sends no Stop payload\./);
  assert.match(note, /No `\.codex\/hooks\.json` entry changed in v2\.37\.1, so \*\*no re-trust\*\* then/);
  assert.match(note, /"UserPromptSubmit": \[/);
  assert.match(note, /"Stop": \[/);
  assert.match(note, /sensor-context-pressure\.mjs/);
});

// ---- v2.52.0: absolute lines, and the compaction epoch (probe: 352 desktop auto compactions, none below 200,493 tokens on a 1M model) ----
const M1 = "claude-fable-5-20260101";   // a known 1M-window family: the percent lines (500k/700k) are far above the app's real compaction point
const boundary = (id, extra = {}, meta = {}) => JSON.stringify({ type: "system", subtype: "compact_boundary", ...(id ? { uuid: id } : {}), timestamp: `2026-12-10T10:00:00.000Z`, compactMetadata: { trigger: "auto", preTokens: 250_000, ...meta }, ...extra });
const KABS = (n) => `${Math.round(n / 1000)}k`;
const NOTE = (tokens, pctv, line = "150k") => `CONTEXT NOTE — ~${KABS(tokens)} tokens (at or above the ${line} line; ~${pctv}% of the window): the app can auto-compact a large thread that sits idle for about an hour. Save or refresh your digest now and keep working; this is not an Owner banner.`;
const tpath = (t) => t.ups().transcript_path;
const speaks = (r) => r.stdout.includes("additionalContext");

test("the absolute NOTE: one line at 150k, pinned verbatim, never a banner, never stop or restart; env override moves it; the 180k line and its override are gone", () => {
  assert.equal(absLevelOf(149_999, 150_000), 0);
  assert.equal(absLevelOf(150_000, 150_000), 1);
  assert.equal(absLevelOf(5_000_000, 150_000), 1, "there is no second level");
  assert.equal(noteText(150_000, 150_000, 15), NOTE(150_000, 15));
  assert.doesNotMatch(noteText(190_000, 150_000, 19), /\b(stop|restart)\b|VERBATIM|FIRST line/i, "the note never tells a thread to stop, restart or open a message with it");
  const t = rig();
  try {
    const at = (n, model = M1) => writeFileSync(tpath(t), usageLine(n, model) + "\n");
    at(149_999);
    assert.equal(speaks(t.run(t.ups())), false, "just under the line on a 1M window (15%): silent");
    at(150_000);
    const c = t.ctx(t.run(t.ups()));
    assert.equal(c, NOTE(150_000, 15), "the whole message is the note: no banner line, no verbatim instruction");
    at(181_000);
    assert.equal(speaks(t.run(t.ups())), false, "no hard stop at 180k: the note fires once per epoch");
    at(300_000);
    assert.equal(speaks(t.run(t.ups())), false);
    // overrides move the line; a malformed one is ignored; the old hard-line override does nothing
    at(120_000);
    assert.equal(speaks(t.run(t.ups("o1"))), false, "120k is under the default 150k");
    assert.equal(t.ctx(t.run(t.ups("o2"), { WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS: "100000" })), NOTE(120_000, 12, "100k"), "override lowers the line, and the note names the line that fired");
    assert.equal(speaks(t.run(t.ups("o3"), { WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS: "1e5" })), false, "a malformed override falls back to 150k");
    at(160_000);
    assert.equal(t.ctx(t.run(t.ups("o4"), { WORKFLOW_KIT_CONTEXT_ABS_HARD_TOKENS: "170000" })), NOTE(160_000, 16), "the retired hard-line override changes nothing");
    at(400_000);
    assert.equal(speaks(t.run(t.ups("o4"), { WORKFLOW_KIT_CONTEXT_ABS_HARD_TOKENS: "170000" })), false, "…and no hard stop appears above it");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("the percent lines are untouched and enforced as before; the note joins the same message when both are new", () => {
  const t = rig();
  try {
    t.at(100_000);
    assert.equal(t.ctx(t.run(t.ups("a"))), `${WARN(50)}\nPut the line above VERBATIM as the FIRST line of your next message to the Owner.\n(100k of 200k tokens; window: assumed 200k — set WORKFLOW_KIT_CONTEXT_WINDOW. This sensor only reports.)`, "50%: the banner alone, no note below 150k");
    t.at(140_000);
    assert.equal(t.ctx(t.run(t.ups("c"))).split("\n")[0], HARD(70), "70%: the hard stop, still no note");
    assert.doesNotMatch(t.ctx(t.run(t.ups("c2"))), /CONTEXT NOTE/, "no note under 150k");
    t.at(160_000);   // percent says hard (80%) AND the 150k line is crossed: one message, the banner first, the note after
    const c = t.ctx(t.run(t.ups("d")));
    assert.equal(c.split("\n")[0], HARD(80));
    assert.ok(c.endsWith(`\n${NOTE(160_000, 80)}`), "the note follows the banner text");
    assert.equal(speaks(t.run(t.ups("d"))), false, "both done: silent");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("lastBoundary finds the newest system compact_boundary only, by uuid then timestamp, and ignores look-alikes", () => {
  const lookalike = JSON.stringify({ type: "user", uuid: "look-1", timestamp: "2026-12-10T09:00:00.000Z", message: { role: "user", content: "the word compact_boundary appears here" } });
  assert.equal(lastBoundary(lookalike + "\n"), null);
  assert.equal(lastBoundary(JSON.stringify({ type: "system", subtype: "informational", uuid: "look-2", content: "compact_boundary" }) + "\n"), null);
  const text = boundary("u1") + "\n" + lookalike + "\n" + boundary("u2") + "\n" + usageLine(1000) + "\n";
  const b = lastBoundary(text);
  assert.equal(b.id, "u2");
  assert.equal(text.slice(b.end).trim(), usageLine(1000), "end is just past the boundary line");
  assert.equal(lastBoundary(boundary(null) + "\n").id, "2026-12-10T10:00:00.000Z", "no uuid ⇒ the timestamp is the identity");
  assert.equal(lastBoundary(boundary(null, { timestamp: "" }) + "\n"), null, "no identity at all ⇒ not a boundary");
  assert.equal(lastBoundary("{broken compact_boundary\n"), null);
});

test("compaction epoch: a regrown thread is told again after a boundary — and not without one", () => {
  const t = rig();
  try {
    const f = tpath(t);
    writeFileSync(f, usageLine(190_000, M1) + "\n");
    assert.equal(t.ctx(t.run(t.ups())), NOTE(190_000, 19), "first epoch: the note");
    appendFileSync(f, usageLine(195_000, M1, {}).replace("m195000", "m195001") + "\n");
    assert.equal(speaks(t.run(t.ups())), false, "same epoch, regrown: silent (once per epoch)");
    // compaction: boundary, then the post-compaction turn at ~110k (below the line) — silent
    appendFileSync(f, boundary("b1") + "\n" + usageLine(110_000, M1) + "\n");
    assert.equal(speaks(t.run(t.ups())), false, "after the boundary the thread is small: silent");
    // regrowth past the line in the NEW epoch: speaks again, although the note fired before the boundary
    appendFileSync(f, usageLine(152_000, M1).replace("m152000", "m152001") + "\n");
    assert.equal(t.ctx(t.run(t.ups())), NOTE(152_000, 15), "the new epoch gives the note again");
    appendFileSync(f, usageLine(185_000, M1).replace("m185000", "m185001") + "\n");
    assert.equal(speaks(t.run(t.ups())), false, "…once");
    // the same boundary does not reset again
    appendFileSync(f, usageLine(190_000, M1).replace("m190000", "m190001") + "\n");
    assert.equal(speaks(t.run(t.ups())), false, "the same boundary is not a new epoch");
    // a second compaction resets once more
    appendFileSync(f, boundary("b2", {}, { trigger: "manual" }) + "\n" + usageLine(120_000, M1) + "\n" + usageLine(160_000, M1).replace("m160000", "m160001") + "\n");
    assert.equal(t.ctx(t.run(t.ups())), NOTE(160_000, 16), "a manual /compact boundary resets too");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("a boundary with no later main record stays silent — the stale pre-compact size is never measured", () => {
  const t = rig();
  try {
    const f = tpath(t);
    writeFileSync(f, usageLine(250_000, M1) + "\n" + boundary("b1") + "\n");
    assert.equal(speaks(t.run(t.ups())), false, "boundary is the newest record: nothing post-compaction to measure");
    writeFileSync(f, usageLine(250_000, M1) + "\n" + boundary("b1") + "\n" + usageLine(20_000, "claude-test-1", { isSidechain: true }) + "\n");
    assert.equal(speaks(t.run(t.ups())), false, "a subagent record after the boundary is not a main record");
    // …and with the boundary removed the same bytes DO speak (proving the silence was the boundary)
    writeFileSync(f, usageLine(250_000, M1) + "\n");
    assert.equal(speaks(t.run(t.ups("nb"))), true);
    // a post-compaction fired-level reset is also seen by Stop even when the call itself stays silent (an owed percent banner: 91% of an assumed 200k)
    writeFileSync(f, usageLine(182_000) + "\n");
    t.run(t.ups("sr"));
    appendFileSync(f, boundary("b9") + "\n");
    assert.equal(speaks(t.run(t.ups("sr"))), false);
    assert.equal(t.run(t.stop("no banner", "sr")).stdout, "", "the owed banner was cleared by the compaction: Stop does not block");
    writeFileSync(f, usageLine(182_000) + "\n");
    t.run(t.ups("sq"));
    assert.equal(JSON.parse(t.run(t.stop("no banner", "sq")).stdout).decision, "block", "without a boundary the same owed banner blocks");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("a boundary that has scrolled out of the 4 MiB tail resets nothing; a different boundary inside the tail does", () => {
  const t = rig();
  try {
    const f = tpath(t);
    const filler = JSON.stringify({ type: "user", message: { role: "user", content: "x".repeat(1000) } }) + "\n";
    const pad = filler.repeat(4500);   // ~4.5 MB
    writeFileSync(f, boundary("old") + "\n" + usageLine(190_000, M1) + "\n");
    assert.equal(speaks(t.run(t.ups())), true, "epoch 'old': hard stop fires");
    appendFileSync(f, pad + usageLine(195_000, M1).replace("m195000", "m195001") + "\n");
    assert.equal(lastBoundary(readFileSync(f, "utf8").slice(-4 * 1024 * 1024)), null, "setup: the boundary is out of the tail");
    assert.equal(speaks(t.run(t.ups())), false, "no boundary in the tail ⇒ no reset ⇒ the fired level stays");
    appendFileSync(f, boundary("new") + "\n" + usageLine(200_000, M1).replace("m200000", "m200001") + "\n");
    assert.equal(speaks(t.run(t.ups())), true, "a different boundary inside the tail ⇒ a new epoch");
    // a reset made by a call that stays silent is PERSISTED: boundary + small thread (silent), then the boundary scrolls out of the
    // tail and the thread regrows: it must speak (an in-memory-only reset would leave the old fired level in place)
    const pf = tpath(t).replace("t.jsonl", "p.jsonl");
    const pups = { ...t.ups("persist"), transcript_path: pf };
    writeFileSync(pf, usageLine(190_000, M1) + "\n");
    assert.equal(speaks(t.run(pups)), true, "epoch 0 fires");
    appendFileSync(pf, boundary("p1") + "\n" + usageLine(110_000, M1) + "\n");
    assert.equal(speaks(t.run(pups)), false, "small after the compaction: silent, and the reset is written");
    appendFileSync(pf, pad + usageLine(190_000, M1).replace("m190000", "m190003") + "\n");
    assert.equal(speaks(t.run(pups)), true, "boundary out of the tail, thread regrown: the persisted reset lets it speak");
    // uuid-less boundaries: same timestamp is the same epoch, a different timestamp is a new one
    const u = tpath(t).replace("t.jsonl", "u.jsonl");
    writeFileSync(u, boundary(null) + "\n" + usageLine(190_000, M1) + "\n");
    const ups = { ...t.ups("ts"), transcript_path: u };
    assert.equal(speaks(t.run(ups)), true);
    appendFileSync(u, usageLine(191_000, M1) + "\n");
    assert.equal(speaks(t.run(ups)), false, "same timestamp identity: no reset");
    appendFileSync(u, boundary(null, { timestamp: "2026-12-10T11:00:00.000Z" }) + "\n" + usageLine(190_000, M1).replace("m190000", "m190002") + "\n");
    assert.equal(speaks(t.run(ups)), true, "a different timestamp identity: reset");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

// ---- v2.52.0 repair: Stop measures, a window change keeps the absolute history, synthetic records, the exact tail cutoff, exact override text ----
test("the absolute note prints an override that is not a whole thousand exactly, and says 'at or above'", () => {
  assert.match(noteText(1_500, 1_200, 0), /\(at or above the 1200-token line;/);
  assert.match(noteText(181_000, 150_000, 18), /\(at or above the 150k line;/);
  const t = rig();
  try {
    writeFileSync(tpath(t), usageLine(1_500, M1) + "\n");
    const c = t.ctx(t.run(t.ups(), { WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS: "1200" }));
    assert.match(c, /^CONTEXT NOTE — ~2k tokens \(at or above the 1200-token line;/);
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("a window change never re-announces or re-blocks a level already fired in the epoch: the 182k hard stop on an assumed 200k window is silent at 201k on an inferred 1M window", () => {
  const t = rig();
  try {
    const f = tpath(t);
    writeFileSync(f, usageLine(182_000) + "\n");                       // claude-test-1: window ASSUMED 200k
    assert.equal(t.ctx(t.run(t.ups())).split("\n")[0], HARD(91), "first announcement: percent line (91% of an assumed 200k)");
    assert.equal(JSON.parse(t.run(t.stop("no banner")).stdout).decision, "block", "the owed banner blocks once");
    writeFileSync(f, usageLine(201_000) + "\n");                       // over 200k ⇒ the window is INFERRED as 1M: a different denominator
    assert.equal(speaks(t.run(t.ups())), false, "no second announcement of the same hard stop");
    assert.equal(t.run(t.stop("no banner either")).stdout, "", "…and no second Stop block");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("Stop measures the transcript: the note, first crossed in a turn with no earlier event, blocks ONCE and says to keep working; a waiting stop whose level did not change never does", () => {
  const t = rig();
  try {
    const f = tpath(t);
    writeFileSync(f, usageLine(100_000, M1) + "\n");
    assert.equal(speaks(t.run(t.ups())), false, "10% of 1M, below the line: silent");
    // the turn grows past 150k with no hook event in between (reads only), then Stop
    writeFileSync(f, usageLine(190_000, M1).replace("m190000", "m190001") + "\n");
    const out = JSON.parse(t.run(t.stop("Working.")).stdout);
    assert.equal(out.decision, "block", "newly crossed at Stop: block once");
    assert.equal(out.reason, NOTE(190_000, 19), "the block carries the note and nothing else: no owed-banner instruction");
    assert.equal(t.run(t.stop("Working.")).stdout, "", "one block per epoch: the same crossing again is silent");
    assert.equal(t.run(t.ups()).stdout, "", "the note was recorded: UserPromptSubmit does not give it again");
    // a note given by an earlier event is never enforced at Stop: a message that does not open with it is fine
    writeFileSync(f, usageLine(100_000, M1) + "\n");
    t.run(t.ups("w"));
    writeFileSync(f, usageLine(155_000, M1).replace("m155000", "m155001") + "\n");
    assert.equal(speaks(t.run(t.ups("w"))), true, "the event gives the note");
    assert.equal(t.run(t.stop("Working.", "w")).stdout, "", "given by an event ⇒ a waiting stop is never blocked for it");
    // stop_hook_active: no block, nothing spent
    writeFileSync(f, usageLine(100_000, M1) + "\n"); t.run(t.ups("a"));
    writeFileSync(f, usageLine(160_000, M1).replace("m160000", "m160001") + "\n");
    assert.equal(t.run(t.stop("Working.", "a", { stop_hook_active: true })).stdout, "", "never inside a Stop continuation");
    assert.equal(JSON.parse(t.run(t.stop("Working.", "a")).stdout).reason, NOTE(160_000, 16), "…and the active skip spent nothing");
    // silence branches at Stop with the note newly owed
    writeFileSync(f, usageLine(190_000, M1).replace("m190000", "m190009") + "\n");
    for (const [label, payload, env] of [
      ["subagent payload", t.stop("Working.", "z1", { agent_id: "a" }), {}],
      ["off switch", t.stop("Working.", "z2"), { WORKFLOW_KIT_CONTEXT_SENSOR: "false" }],
      ["no last_assistant_message", { transcript_path: f, session_id: "z3", hook_event_name: "Stop" }, {}],
      ["symlinked transcript", { ...t.stop("Working.", "z4"), transcript_path: (() => { const l = f.replace("t.jsonl", "ln.jsonl"); symlinkSync(f, l); return l; })() }, {}],
      ["missing transcript", { ...t.stop("Working.", "z5"), transcript_path: path.join(t.dir, "absent.jsonl") }, {}],
    ]) assert.equal(t.run(payload, env).stdout, "", `${label}: silent`);
    // a below-threshold Stop is silent
    writeFileSync(f, usageLine(100_000, M1) + "\n");
    assert.equal(t.run(t.stop("Working.", "low")).stdout, "", "10% of 1M: a waiting stop with no level is silent");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("Stop reconciles a compaction BEFORE enforcing an owed banner", () => {
  const t = rig();
  try {
    const f = tpath(t);
    writeFileSync(f, usageLine(182_000) + "\n");       // 91% of an assumed 200k: a percent banner is owed
    assert.equal(speaks(t.run(t.ups())), true, "banner owed");
    appendFileSync(f, boundary("bz") + "\n");           // compaction lands before the Stop, with no UserPromptSubmit between
    assert.equal(t.run(t.stop("Working.")).stdout, "", "the compaction cleared the owed banner: no stale block");
    appendFileSync(f, usageLine(110_000, M1).replace("m110000", "m110001") + "\n");
    assert.equal(t.run(t.stop("Working.")).stdout, "", "post-compaction and small: silent");
    appendFileSync(f, usageLine(190_000, M1).replace("m190000", "m190002") + "\n");
    assert.equal(JSON.parse(t.run(t.stop("Working.")).stdout).decision, "block", "regrown in the new epoch: Stop gives the note once");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("a zero-usage <synthetic> assistant record does not mask the real context size", () => {
  const t = rig();
  try {
    const f = tpath(t);
    const synthetic = JSON.stringify({ type: "assistant", message: { id: "syn1", role: "assistant", model: "<synthetic>", usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: "text", text: "x" }] } });
    writeFileSync(f, usageLine(190_000, M1) + "\n" + synthetic + "\n");
    assert.equal(speaks(t.run(t.ups())), true, "the real 190k record is measured, not the empty synthetic one");
    writeFileSync(f, synthetic + "\n");
    assert.equal(speaks(t.run(t.ups("only"))), false, "only a synthetic record: nothing to measure");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("a boundary that starts exactly at the 4 MiB cutoff is kept; a partial first line is still dropped", () => {
  const t = rig();
  try {
    const f = tpath(t);
    const MIB4 = 4 * 1024 * 1024;
    const filler = (n) => JSON.stringify({ type: "user", message: { role: "user", content: "x".repeat(n) } }) + "\n";
    writeFileSync(f, usageLine(190_000, M1) + "\n");
    assert.equal(speaks(t.run(t.ups())), true, "epoch 0: hard stop fires");
    // layout: [prefix][boundary line][post-boundary usage line][filler] where boundary+rest is EXACTLY 4 MiB
    const B = boundary("exact") + "\n";
    const U = usageLine(190_000, M1).replace("m190000", "m190077") + "\n";
    const n = MIB4 - Buffer.byteLength(B) - Buffer.byteLength(U) - Buffer.byteLength(filler(0));
    const tail = B + U + filler(n);
    assert.equal(Buffer.byteLength(tail), MIB4, "setup: the tail is exactly 4 MiB");
    const prefix = filler(500);
    writeFileSync(f, prefix + tail);
    assert.equal(speaks(t.run(t.ups())), true, "the boundary at the exact cutoff resets the epoch: regrown thread speaks");
    // one byte earlier the boundary line's first byte falls OUTSIDE the tail: the line is partial, is dropped, and does not reset
    const t2 = rig();
    try {
      const f2 = tpath(t2);
      writeFileSync(f2, boundary("old") + "\n" + usageLine(190_000, M1) + "\n");
      assert.equal(speaks(t2.run(t2.ups())), true, "epoch 'old': hard stop fires");
      const fill2 = filler(n + 1 - 0);                 // one byte longer filler than the exact case ⇒ the whole tail shifts one byte
      const body = prefix + B + U + fill2;
      assert.equal(Buffer.byteLength(body) - Buffer.byteLength(prefix + B + U + filler(n)), 1, "setup: one byte of shift");
      writeFileSync(f2, body);
      assert.equal(speaks(t2.run(t2.ups())), false, "the boundary's first byte is outside the tail: dropped as partial, no reset, the fired level stays");
    } finally { rmSync(t2.dir, { recursive: true, force: true }); }
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

// ---- v2.52.0 kill-pass: the state machine over EVENT SEQUENCES. Invariant: within one epoch each level is announced at most once and blocked at most once. ----
test("sequence table: every row asserts the exact announce/block outcome per event, and no level is announced or blocked twice in an epoch", () => {
  const M = M1;                               // a 1M-window family; the default fixture model is an assumed-200k one
  const ROWS = [
    ["a window change keeps the history; the note on 1M is never enforced at Stop, a percent level on 200k still is", [
      { w: [185_000, M], ev: "ups", want: "note" }, { ev: "stop", msg: "no banner", want: "none" },
      { w: [120_000], ev: "stop", msg: "Working.", want: "block1" }, { w: [185_000, M], ev: "stop", msg: "Working.", want: "none" }, { ev: "ups", want: "none" }]],
    ["a percent hard stop on a 200k model, then 155k on 1M: the owed banner blocks once and the note rides on that block", [
      { w: [145_000], ev: "ups", want: "ann2" }, { w: [155_000, M], ev: "stop", msg: "Working.", want: "block2+note" }, { ev: "stop", msg: "Working.", want: "none" }]],
    ["a surfaced percent warning at 120k; the note at 155k is its own announcement; no hard stop at 185k", [
      { w: [120_000], ev: "ups", want: "ann1" }, { ev: "stop", msg: WARN(60), want: "none" }, { w: [155_000, M], ev: "ups", want: "note" },
      { w: [185_000, M], ev: "ups", want: "none" }, { ev: "stop", msg: "Working.", want: "none" }]],
    ["ladder on 1M: below the line, at it and far above it, across PreToolUse / UserPromptSubmit / Stop", [
      { w: [100_000, M], ev: "ups", want: "none" }, { w: [155_000, M], ev: "pre", want: "note" }, { w: [175_000, M], ev: "ups", want: "none" },
      { w: [185_000, M], ev: "pre", want: "none" }, { w: [300_000, M], ev: "ups", want: "none" }, { ev: "stop", msg: "x", want: "none" }, { ev: "stop", msg: "x", want: "none" }]],
    ["a turn of reads crosses the line between two prompts: Stop gives the note once", [
      { w: [100_000, M], ev: "ups", want: "none" }, { a: [190_000, M], ev: "stop", msg: "Working.", want: "blocknote" }, { ev: "stop", msg: "Working.", want: "none" }, { ev: "ups", want: "none" }]],
    ["a compaction between UserPromptSubmit and Stop; regrowth gives the note once at Stop", [
      { w: [190_000, M], ev: "ups", want: "note" }, { b: "c1", ev: "stop", msg: "Working.", want: "none" },
      { a: [190_000, M], ev: "stop", msg: "Working.", want: "blocknote" }, { ev: "stop", msg: "Working.", want: "none" }]],
    ["a boundary scrolled out of the tail resets nothing", [
      { w: [190_000, M], ev: "ups", want: "note" }, { pad: true, a: [195_000, M], ev: "stop", msg: "Working.", want: "none" }, { ev: "stop", msg: "Working.", want: "none" }, { ev: "ups", want: "none" }]],
    ["no boundary at all: a dip and regrowth within the epoch stays silent", [
      { w: [190_000, M], ev: "ups", want: "note" }, { a: [100_000, M], ev: "ups", want: "none" }, { a: [190_000, M], ev: "ups", want: "none" }]],
    ["an unreadable transcript at Stop is silent and does not spend the owed percent block", [
      { w: [145_000], ev: "ups", want: "ann2" }, { ev: "stop", msg: "x", unreadable: true, want: "none" }, { ev: "stop", msg: "x", want: "block2" }]],
    ["an unreadable transcript at Stop does not spend the note block either", [
      { w: [100_000, M], ev: "ups", want: "none" }, { a: [190_000, M], ev: "stop", msg: "x", unreadable: true, want: "none" }, { ev: "stop", msg: "x", want: "blocknote" }]],
    ["stop_hook_active at a newly crossed line blocks nothing and spends nothing", [
      { w: [100_000, M], ev: "ups", want: "none" }, { a: [190_000, M], ev: "stop", active: true, msg: "Working.", want: "none" },
      { ev: "stop", msg: "Working.", want: "blocknote" }, { ev: "stop", msg: "Working.", want: "none" }]],
    ["stop_hook_active at a newly crossed PERCENT level blocks nothing and spends nothing", [
      { w: [90_000], ev: "ups", want: "none" }, { a: [130_000], ev: "stop", active: true, msg: "Working.", want: "none" },
      { ev: "stop", msg: "Working.", want: "block1" }, { ev: "stop", msg: "Working.", want: "none" }]],
    ["a percent banner as the first line surfaces the level: waiting stops after it are silent", [
      { w: [145_000], ev: "ups", want: "ann2" }, { ev: "stop", msg: `${HARD(73)}\nrest`, want: "none" }, { ev: "stop", msg: "Working.", want: "none" }, { ev: "stop", msg: "Working.", want: "none" }]],
    ["the note and a percent level cross in one turn: one block carries the banner demand and the note", [
      { w: [90_000], ev: "ups", want: "none" }, { a: [160_000], ev: "stop", msg: "Working.", want: "block2+note" }, { ev: "stop", msg: "Working.", want: "none" }]],
    ["the note and a percent level cross in one event: one message carries both", [
      { w: [90_000], ev: "ups", want: "none" }, { a: [160_000], ev: "ups", want: "ann2+note" }, { ev: "stop", msg: "Working.", want: "block2" }, { ev: "stop", msg: "Working.", want: "none" }]],
    ["a percent banner announced at 145k and surfaced at Stop when the thread is at 155k does not hide the now-due note", [
      { w: [145_000], ev: "ups", want: "ann2" }, { w: [155_000, M], ev: "stop", msg: `${HARD(73)}\nrest`, want: "blocknote" }, { ev: "stop", msg: "Working.", want: "none" }]],
    ["a percent banner surfaced at Stop does not hide an owed note", [
      { w: [90_000], ev: "ups", want: "none" }, { a: [160_000], ev: "stop", msg: `${HARD(80)}\nrest`, want: "blocknote" }, { ev: "stop", msg: "Working.", want: "none" }]],
    ["a model switch (1M to 200k) never re-announces a level or the note fired in the epoch", [
      { w: [145_000], ev: "ups", want: "ann2" }, { w: [190_000, M], ev: "ups", want: "note" }, { w: [145_000], ev: "ups", want: "none" }]],
    ["v2.51.0 state, no boundary in the tail: its fired level stands, its owed banner blocks once", [
      { seed: { window: 200_000, fired: 2, surfaced: 0, blocked: 0, banner: HARD(75) } },
      { w: [190_000, M], ev: "ups", want: "note" }, { ev: "stop", msg: "x", want: "block2" }, { ev: "stop", msg: "x", want: "none" }]],
    ["v2.51.0 state, a boundary in the tail: it resets once, and the regrown thread is given the note", [
      { seed: { window: 200_000, fired: 2, surfaced: 0, blocked: 0, banner: HARD(75) } },
      { w: [190_000, M], b: "c9", a: [190_000, M], ev: "ups", want: "note" }, { ev: "ups", want: "none" }]],
    ["v2.51.0 state, a boundary and a small thread: the reset is written, so regrowth later speaks", [
      { seed: { window: 200_000, fired: 2, surfaced: 0, blocked: 0, banner: HARD(75) } },
      { w: [190_000, M], b: "c9", a: [110_000, M], ev: "ups", want: "none" }, { a: [190_000, M], ev: "ups", want: "note" }]],
    ["two compactions: each epoch gives the note once", [
      { w: [155_000, M], ev: "ups", want: "note" }, { a: [190_000, M], ev: "ups", want: "none" }, { ev: "stop", msg: "x", want: "none" },
      { b: "c1", a: [110_000, M], ev: "ups", want: "none" }, { a: [155_000, M], ev: "ups", want: "note" }, { a: [190_000, M], ev: "stop", msg: "x", want: "none" },
      { b: "c2", a: [190_000, M], ev: "stop", msg: "x", want: "blocknote" }, { ev: "ups", want: "none" }]],
  ];
  // classify a hook's stdout: an announcement (additionalContext) or a block; the banner level (0 = none) and whether the note is in it
  const parts = (text, isBlock) => {
    const lines = text.split("\n");
    const bannerLine = isBlock ? (/^The context-window banner is owed/.test(lines[0]) ? lines[1] : "") : (lines[0].startsWith("**CONTEXT WINDOW") ? lines[0] : "");
    return { L: bannerLine ? (/HARD STOP/.test(bannerLine) ? 2 : 1) : 0, note: /^CONTEXT NOTE — /m.test(text) };
  };
  for (const [name, steps] of ROWS) {
    const t = rig(); const sid = `seq-${ROWS.findIndex((r) => r[0] === name)}`;
    try {
      const f = tpath(t); let n = 0; let epoch = 0; const ann = new Set(), blk = new Set(); let noteGiven = 0;
      const rec = (tokens, model) => usageLine(tokens, model).replace(/"id":"m\d+"/, `"id":"q${++n}"`) + "\n";
      const filler = JSON.stringify({ type: "user", message: { role: "user", content: "x".repeat(1000) } }) + "\n";
      steps.forEach((st, i) => {
        const at = `${name} · step ${i + 1}`;
        if (st.seed) { mkdirSync(path.join(t.dir, "s"), { recursive: true }); writeFileSync(path.join(t.dir, "s", `workflow-kit-context-${sid}`), JSON.stringify(st.seed)); }
        if (st.w) writeFileSync(f, rec(...st.w));
        if (st.b) { appendFileSync(f, boundary(st.b) + "\n"); epoch++; ann.clear(); blk.clear(); noteGiven = 0; }
        if (st.pad) appendFileSync(f, filler.repeat(4500));
        if (st.a) appendFileSync(f, rec(...st.a));
        if (!st.ev) return;
        const base = st.ev === "stop" ? t.stop(st.msg, sid, st.active ? { stop_hook_active: true } : {}) : st.ev === "pre" ? t.pre(sid) : t.ups(sid);
        const r = t.run(st.unreadable ? { ...base, transcript_path: path.join(t.dir, "absent.jsonl") } : base);
        let got = "none";
        const isAnn = r.stdout.includes("additionalContext"), isBlk = r.stdout.includes('"decision":"block"');
        if (isAnn || isBlk) {
          const text = isAnn ? t.ctx(r) : JSON.parse(r.stdout).reason;
          const { L, note } = parts(text, isBlk);
          const kind = isBlk ? "block" : "ann";
          const set = isBlk ? blk : ann;
          if (L) { assert.ok(!set.has(L), `${at}: level ${L} ${kind === "ann" ? "announced" : "blocked"} twice in epoch ${epoch}`); set.add(L); }
          if (note) { assert.equal(noteGiven, 0, `${at}: the note was given twice in epoch ${epoch}`); noteGiven = 1; }
          got = [L ? `${kind}${L}` : "", note ? (L ? "note" : (isBlk ? "blocknote" : "note")) : ""].filter(Boolean).join("+");
        } else assert.equal(r.stdout, "", `${at}: silence is an empty stdout`);
        assert.equal(got, st.want, at);
      });
    } finally { rmSync(t.dir, { recursive: true, force: true }); }
  }
});

test("a tool call whose structured input merely contains a synthetic-model field keeps its record; a real synthetic record is still skipped", () => {
  const t = rig();
  try {
    const f = tpath(t);
    const real = JSON.parse(usageLine(190_000, M1));
    real.message.content = [{ type: "tool_use", id: "tu1", name: "Agent", input: { model: "<synthetic>", prompt: "x" } }];
    writeFileSync(f, JSON.stringify(real) + "\n");
    assert.equal(speaks(t.run(t.ups())), true, "the nested look-alike does not discard the 190k record");
    const synthetic = JSON.stringify({ type: "assistant", message: { id: "syn2", role: "assistant", model: "<synthetic>", usage: { input_tokens: 0, output_tokens: 0 }, content: [] } });
    writeFileSync(f, usageLine(190_000, M1) + "\n" + synthetic + "\n");
    assert.equal(speaks(t.run(t.ups("b"))), true, "a real synthetic record is skipped");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test("with unwritable state a newly discovered Stop level never blocks, however many Stops see it", () => {
  const t = rig();
  try {
    const f = tpath(t);
    writeFileSync(f, usageLine(190_000, M1) + "\n");
    const env = { WORKFLOW_KIT_CONTEXT_STATE_DIR: path.join(t.dir, "t.jsonl", "cannot-be-a-directory") };   // a path under a regular file: mkdir fails
    for (let i = 0; i < 3; i++) assert.equal(t.run(t.stop("Working."), env).stdout, "", `Stop ${i}: the block could not be recorded, so it is never spent`);
    assert.equal(JSON.parse(t.run(t.stop("Working.")).stdout).decision, "block", "…and with writable state the same Stop does block once");
    // the same for a newly crossed PERCENT level (91% of an assumed 200k)
    writeFileSync(f, usageLine(182_000) + "\n");
    for (let i = 0; i < 3; i++) assert.equal(t.run(t.stop("Working.", "pl"), env).stdout, "", `percent Stop ${i}: never spent when it cannot be recorded`);
    assert.equal(JSON.parse(t.run(t.stop("Working.", "pl")).stdout).decision, "block", "…and with writable state it blocks once");
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});
