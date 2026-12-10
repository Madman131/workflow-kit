// workflow-kit — scripts/mutate-context-alarm.mjs. Mutation proofs for hooks/sensor-context-pressure.mjs (v2.52.0). Usage: node scripts/mutate-context-alarm.mjs [kit root]
// Applies each mutation to the hook, runs tests/context-pressure.test.mjs, expects a FAIL, restores from the original bytes.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
const kit = path.resolve(process.argv[2] || ".");
const hook = path.join(kit, "hooks", "sensor-context-pressure.mjs");
const orig = readFileSync(hook, "utf8");
const M = [
  ["abs level never fires", "  if (tokens >= hardTokens) return 2;", "  if (false) return 2;\n  return 0;"],
  ["abs warn line off by one (>)", "  if (tokens >= warnTokens) return 1;", "  if (tokens > warnTokens) return 1;"],
  ["abs hard line off by one (>)", "  if (tokens >= hardTokens) return 2;", "  if (tokens > hardTokens) return 2;"],
  ["level ignores the absolute lines", "const level = Math.max(pctLevel, absLevel);", "const level = pctLevel;"],
  ["level ignores the percent lines", "const level = Math.max(pctLevel, absLevel);", "const level = absLevel;"],
  ["level is the LOWER of the two", "const level = Math.max(pctLevel, absLevel);", "const level = Math.min(pctLevel, absLevel);"],
  ["abs banner never used", "absLevel > pctLevel ? absBanner(", "false ? absBanner("],
  ["abs banner used whenever abs fires", "absLevel > pctLevel ? absBanner(", "absLevel > 0 ? absBanner("],
  ["no reset at a new boundary", "if (cb && loc && st && st.compact !== cb.id) {", "if (false) {"],
  ["reset not persisted when the call stays silent", "    writeState(loc.stateDir, loc.stateFile, st);          // persisted even", "    // writeState(loc.stateDir, loc.stateFile, st);          // persisted even"],
  ["reset when the boundary is missing from the tail", ["if (cb && loc && st && st.compact !== cb.id) {", "compact: cb.id };\n    writeState"], ["if (loc && st && st.compact !== (cb ? cb.id : undefined)) {", "compact: cb ? cb.id : undefined };\n    writeState"]],
  ["stale pre-compact size measured (no post-boundary cut)", "(cb ? text.slice(cb.end) : text).split", "text.split"],
  ["any record type counts as a boundary", 'if (e && e.type === "system" && e.subtype === "compact_boundary") {', 'if (e) {'],
  ["boundary identity ignores the timestamp fallback", '(typeof e.timestamp === "string" ? e.timestamp : "")', '""'],
  ["boundary identity is always the same", "if (id) found = { id, end: Math.min(nl + 1, text.length) };", 'if (id) found = { id: "x", end: Math.min(nl + 1, text.length) };'],
  ["first boundary wins instead of the newest", "if (id) found = { id, end: Math.min(nl + 1, text.length) };", "if (id && !found) found = { id, end: Math.min(nl + 1, text.length) };"],
  ["Stop never measures (newly crossed level ignored)", "if (o && o.tokens > 0 && o.level > 0 && !ev.stop_hook_active && o.level > ((st && st.fired) || 0)) {", "if (false) {"],
  ["Stop repeats at an unchanged level (>= instead of >)", "o.level > ((st && st.fired) || 0)) {", "o.level >= ((st && st.fired) || 0)) {"],
  ["Stop's new-level block ignores stop_hook_active", "if (o && o.tokens > 0 && o.level > 0 && !ev.stop_hook_active &&", "if (o && o.tokens > 0 && o.level > 0 &&"],
  ["Stop's new-level block spends no block", "{ ...next, blocked: o.level }", "{ ...next }"],
  ["window change clears the absolute history too", "const cap = (v) => Math.min(Number(v) || 0, o.absLevel);", "const cap = (v) => 0;"],
  ["window change keeps the whole history", "const cap = (v) => Math.min(Number(v) || 0, o.absLevel);", "const cap = (v) => Number(v) || 0;"],
  ["synthetic records are measured", '.filter((l) => !SYNTHETIC.test(l))', ".filter((l) => true)"],
  ["the tail always drops its first line", "if (buf[0] === 0x0a) return buf.subarray(1).toString(\"utf8\");", "if (false) return \"\";"],
  ["an override that is not a whole thousand is rounded", "const lineText = line % 1000 === 0 ?", "const lineText = true ?"],
  ["abs warn env override ignored", 'absTokens(process.env, "WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS", 150_000)', "150_000"],
  ["abs hard env override ignored", 'absTokens(process.env, "WORKFLOW_KIT_CONTEXT_ABS_HARD_TOKENS", 180_000)', "180_000"],
  ["malformed abs override parsed loosely", 'const v = /^\\d+$/.test(raw) ? Number(raw) : NaN;\n  return Number.isSafeInteger', 'const v = parseInt(raw, 10);\n  return Number.isSafeInteger'],
];
let bad = 0;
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
  const r = spawnSync(process.execPath, ["--test", "tests/context-pressure.test.mjs"], { cwd: kit, encoding: "utf8" });
  const killed = r.status !== 0;
  console.log(`${killed ? "KILLED  " : "SURVIVED"} ${name}`);
  if (!killed) bad++;
}
writeFileSync(hook, orig);
const same = readFileSync(hook, "utf8") === orig;
console.log(`restored: ${same}; mutants ${M.length}; problems ${bad}`);
process.exit(bad || !same ? 1 : 0);
