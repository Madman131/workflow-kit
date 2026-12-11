// workflow-kit — scripts/mutate-context-alarm.mjs. Mutation proofs for hooks/sensor-context-pressure.mjs (v2.52.0, reworked v2.54.0). Usage: node scripts/mutate-context-alarm.mjs [kit root]
// Applies each mutation to the hook, runs tests/context-pressure.test.mjs, expects a FAIL, restores from the original bytes.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
const kit = path.resolve(process.argv[2] || ".");
const hook = path.join(kit, "hooks", "sensor-context-pressure.mjs");
const orig = readFileSync(hook, "utf8");
const M = [
  ["abs level never fires", "return tokens >= line ? 1 : 0;", "return 0;"],
  ["abs line off by one (>)", "return tokens >= line ? 1 : 0;", "return tokens > line ? 1 : 0;"],
  ["abs line always fires", "return tokens >= line ? 1 : 0;", "return tokens > 0 ? 1 : 0;"],
  ["abs line default drifts back to 180k", 'absTokens(process.env, "WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS", 150_000)', 'absTokens(process.env, "WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS", 180_000)'],
  ["the percent level takes the absolute line into account", "const level = levelOf(tokens, window, warn, hard);", "const level = Math.max(levelOf(tokens, window, warn, hard), absLevelOf(tokens, absLine) * 2);"],
  ["the note is never given by an event", "const noteNew = o.absLevel > 0 && !st.note;", "const noteNew = false;"],
  ["the note repeats at every event", "const noteNew = o.absLevel > 0 && !st.note;", "const noteNew = o.absLevel > 0;"],
  ["the note is not remembered by an event", "...(noteNew ? { note: 1 } : {}) });", "});"],
  ["the note replaces the percent banner when both are new", "const text2 = [levelNew ? message(", "const text2 = [levelNew && !noteNew ? message("],
  ["the note says stop", "Save or refresh your digest now and keep working;", "Stop and restart now;"],
  ["the note asks to be the first line", "this is not an Owner banner.`;", "put this line VERBATIM as the FIRST line of your next message.`;"],
  ["Stop never gives the note", "  if (!noteOwed) return ALLOW();\n", "  return ALLOW();\n"],
  ["Stop's note ignores stop_hook_active", "o.absLevel > 0 && !ev.stop_hook_active && !(st && st.note);", "o.absLevel > 0 && !(st && st.note);"],
  ["Stop's note block spends nothing", "if (!writeState(loc.stateDir, loc.stateFile, { ...st, note: 1 })) return ALLOW();", "if (false) return ALLOW();"],
  ["Stop's note block is spent even when it cannot be recorded", "if (!writeState(loc.stateDir, loc.stateFile, { ...st, note: 1 })) return ALLOW();", "writeState(loc.stateDir, loc.stateFile, { ...st, note: 1 });"],
  ["the note rides a percent block without being recorded (new level)", "{ ...next, blocked: o.level, ...(noteOwed ? { note: 1 } : {}) })) return ALLOW();", "{ ...next, blocked: o.level })) return ALLOW();"],
  ["the note rides a percent block without being recorded (owed banner)", "{ ...st, blocked: st.fired, ...(noteOwed ? { note: 1 } : {}) })) return ALLOW();", "{ ...st, blocked: st.fired })) return ALLOW();"],
  ["the note never rides a percent block", "return block(owed(o.bannerText) + tail);", "return block(owed(o.bannerText));"],
  ["an already-announced banner surfaced at Stop swallows an owed note", "if (msg.split(\"\\n\")[0].trim() === st.banner.trim()) { st = { ...st, surfaced: st.fired }; writeState(loc.stateDir, loc.stateFile, st); }", "if (msg.split(\"\\n\")[0].trim() === st.banner.trim()) { st = { ...st, surfaced: st.fired }; writeState(loc.stateDir, loc.stateFile, st); return ALLOW(); }"],
  ["the note never rides an owed-banner block", "return block(owed(st.banner) + tail);", "return block(owed(st.banner));"],
  ["the note is dropped from a combined announcement", "noteNew ? o.noteText : \"\"]", "\"\"]"],
  ["a surfaced banner at Stop swallows an owed note", "writeState(loc.stateDir, loc.stateFile, st); }\n    else {", "writeState(loc.stateDir, loc.stateFile, st); return ALLOW(); }\n    else {"],
  ["no reset at a new boundary", "if (cb && loc && st && st.compact !== cb.id) {", "if (false) {"],
  ["reset not persisted when the call stays silent", "    writeState(loc.stateDir, loc.stateFile, st);          // persisted even", "    // writeState(loc.stateDir, loc.stateFile, st);          // persisted even"],
  ["reset when the boundary is missing from the tail", ["if (cb && loc && st && st.compact !== cb.id) {", "compact: cb.id };\n    writeState"], ["if (loc && st && st.compact !== (cb ? cb.id : undefined)) {", "compact: cb ? cb.id : undefined };\n    writeState"]],
  ["stale pre-compact size measured (no post-boundary cut)", "(cb ? text.slice(cb.end) : text).split", "text.split"],
  ["any record type counts as a boundary", 'if (e && e.type === "system" && e.subtype === "compact_boundary") {', 'if (e) {'],
  ["boundary identity ignores the timestamp fallback", '(typeof e.timestamp === "string" ? e.timestamp : "")', '""'],
  ["boundary identity is always the same", "if (id) found = { id, end: Math.min(nl + 1, text.length) };", 'if (id) found = { id: "x", end: Math.min(nl + 1, text.length) };'],
  ["first boundary wins instead of the newest", "if (id) found = { id, end: Math.min(nl + 1, text.length) };", "if (id && !found) found = { id, end: Math.min(nl + 1, text.length) };"],
  ["Stop never measures (newly crossed level ignored)", "if (o.tokens > 0 && o.level > 0 && !ev.stop_hook_active && o.level > ((st && st.fired) || 0)) {", "if (false) {"],
  ["Stop repeats at an unchanged level (>= instead of >)", "o.level > ((st && st.fired) || 0)) {", "o.level >= ((st && st.fired) || 0)) {"],
  ["Stop's new-level block ignores stop_hook_active", "if (o.tokens > 0 && o.level > 0 && !ev.stop_hook_active &&", "if (o.tokens > 0 && o.level > 0 &&"],
  ["Stop's new-level block spends no block", "{ ...next, blocked: o.level, ...(noteOwed", "{ ...next, ...(noteOwed"],
  ["synthetic records are measured", '.filter((l) => !isSynthetic(l))', ".filter((l) => true)"],
  ["the tail always drops its first line", "if (buf[0] === 0x0a) return buf.subarray(1).toString(\"utf8\");", "if (false) return \"\";"],
  ["an override that is not a whole thousand is rounded", "const lineText = line % 1000 === 0 ?", "const lineText = true ?"],
  ["history resets at every event (no state kept)", "return o.st || { fired: 0", "return { fired: 0"],
  ["Stop falls back to the saved banner when the transcript is unreadable", "if (!o) return ALLOW();", "if (!o) { const s0 = readState(loc.stateFile); if (s0 && s0.fired > (s0.surfaced || 0) && typeof s0.banner === \"string\") { process.stdout.write(JSON.stringify({ decision: \"block\", reason: s0.banner })); process.exit(0); } return ALLOW(); }"],
  ["a nested synthetic-model field drops the record (raw-line match)", 'try { const e = JSON.parse(line); return !!(e && e.message && e.message.model === "<synthetic>"); } catch { return false; }', 'return /"model"\\s*:\\s*"<synthetic>"/.test(line);'],
  ["a newly discovered Stop level blocks even when the block cannot be recorded", "if (!writeState(loc.stateDir, loc.stateFile, { ...next, blocked: o.level, ...(noteOwed ? { note: 1 } : {}) })) return ALLOW();", "writeState(loc.stateDir, loc.stateFile, { ...next, blocked: o.level, ...(noteOwed ? { note: 1 } : {}) });"],
  ["abs warn env override ignored", 'absTokens(process.env, "WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS", 150_000)', "150_000"],
  ["the retired hard-line override is honoured again", "const absLine = absTokens(process.env, \"WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS\", 150_000);", "const absLine = absTokens(process.env, \"WORKFLOW_KIT_CONTEXT_ABS_HARD_TOKENS\", absTokens(process.env, \"WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS\", 150_000));"],
  ["malformed abs override parsed loosely", 'const v = /^\\d+$/.test(raw) ? Number(raw) : NaN;\n  return Number.isSafeInteger', 'const v = parseInt(raw, 10);\n  return Number.isSafeInteger'],
];
const run = () => spawnSync(process.execPath, ["--test", "tests/context-pressure.test.mjs"], { cwd: kit, encoding: "utf8" });
const failCount = (r) => { const m = /ℹ fail (\d+)/.exec(r.stdout || ""); return m ? Number(m[1]) : -1; };
let bad = 0;
const base = run();
if (base.status !== 0 || failCount(base) !== 0) { console.log(`BASELINE NOT GREEN (status ${base.status}, fail ${failCount(base)}): no mutant can be judged`); process.exit(1); }
for (const [name, from, to] of M) {
  const pairs = Array.isArray(from) ? from.map((f, i) => [f, to[i]]) : [[from, to]];
  let mutated = orig, setupBad = false;
  for (const [f, g] of pairs) {
    if (!mutated.includes(f)) { console.log(`SETUP ERROR (pattern absent): ${name}`); setupBad = true; break; }
    if (mutated.split(f).length !== 2 && !name.startsWith("malformed")) { console.log(`SETUP ERROR (pattern not unique): ${name}`); setupBad = true; break; }
    mutated = mutated.replace(f, g);
  }
  if (setupBad) { bad++; continue; }
  writeFileSync(hook, mutated);
  const r = run();
  const killed = r.status !== 0 && failCount(r) > 0;      // an intended assertion failure, not a spawn error or a crash of the runner
  console.log(`${killed ? "KILLED  " : "SURVIVED"} ${name}${killed ? ` (${failCount(r)} test(s) red)` : ""}`);
  if (!killed) bad++;
}
writeFileSync(hook, orig);
const same = readFileSync(hook, "utf8") === orig;
console.log(`restored: ${same}; mutants ${M.length}; problems ${bad}`);
process.exit(bad || !same ? 1 : 0);
