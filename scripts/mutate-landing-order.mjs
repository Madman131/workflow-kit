// workflow-kit — scripts/mutate-landing-order.mjs. Mutation proofs for the v2.55.0 landing order. Usage: node scripts/mutate-landing-order.mjs [kit root]
// Applies each mutation to one text file, runs tests/release-v2550-docs.test.mjs, expects a FAIL, restores the original bytes.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
const kit = path.resolve(process.argv[2] || ".");
const PM = "skills/orchestrate/SKILL.md", AR = "skills/architect-build/SKILL.md", CL = "templates/CLAUDE.md.tmpl", AG = "templates/AGENTS.md.tmpl", RM = "README.md";
const M = [];
for (const [f, who] of [[PM, "PM"], [AR, "Architect"]]) {
  const T = "Only the program's finished report (no chip left) may end a turn with nothing running.";
  M.push([`${who}: the report comes first again`, f, "THEN writes a pointer-style digest (`/thread-restart` Step 1 only) and reports.", "THEN reports and writes a pointer-style digest (`/thread-restart` Step 1 only)."]);
  M.push([`${who}: starting needs an Owner yes`, f, "no Owner yes)", "after an Owner yes)"]);
  M.push([`${who}: every landing must end running (no finished-report branch)`, f, T, "A landing never ends a turn with nothing running."]);
  M.push([`${who}: any landing may end with nothing running`, f, T, "A landing may end a turn with nothing running."]);
  // a real MOVE: the sentence leaves § Thread restart and reappears, intact, under the next heading
  M.push([`${who}: the exception moves under the next heading`, f, "", "", (s) => { const without = s.replace(" " + T, ""); const i = without.indexOf("\n## ", without.indexOf("\n## Thread restart\n") + 5); const j = without.indexOf("\n", i + 1); return without === s || i < 0 ? s : without.slice(0, j + 1) + T + "\n" + without.slice(j + 1); }]);
  M.push([`${who}: start step is not the first step`, f, "the next approved chip's first step", "the next approved chip's plan"]);
  M.push([`${who}: the first-step wording is lost (no FIRST)`, f, `${who} FIRST `, `${who} `]);
}
M.push(["PM: the start may be foreground work that ends with the report", PM, " in the background", ""]);
M.push(["Architect: it dispatches the next chip itself (the PM does too)", AR, "FIRST ensures the next approved chip's first step is running (PM dispatches; no Owner yes)", "FIRST starts the next approved chip's first step in the background (no Owner yes)"]);
M.push(["Architect: no longer has to see the step running", AR, "first step is running (PM dispatches;", "first step is planned (PM dispatches;"]);
M.push(["CLAUDE template: old report-then-go-on sentence", CL, "At EVERY chip landing start the next approved chip, THEN write a digest (`/thread-restart` Step 1 only) and report; at ~70% (the sensor's hard-stop banner)", "At EVERY chip landing report it, write a digest (`/thread-restart` Step 1 only) and go on to the next approved chip; at ~70% context (the sensor's hard-stop banner)"]);
M.push(["CLAUDE template: report first", CL, "THEN write a digest (`/thread-restart` Step 1 only) and report;", "THEN report it and write a digest (`/thread-restart` Step 1 only);"]);
M.push(["CLAUDE template: sentence grows past the cap budget", CL, "At EVERY chip landing start the next approved chip,", "At EVERY chip landing, before anything else, start the next approved chip and keep working,"]);
M.push(["AGENTS template: old 'and go on' sentence", AG, "At EVERY landing start the next approved chip, run `/thread-restart` Step 1 only, THEN report; run all", "Run `/thread-restart` Step 1 only at EVERY chip landing and go on; run all"]);
M.push(["AGENTS template: report first, digest after", AG, "run `/thread-restart` Step 1 only, THEN report; run all", "THEN report; run `/thread-restart` Step 1 only; run all"]);
M.push(["AGENTS template: report dropped from the order", AG, "Step 1 only, THEN report; run", "Step 1 only; run"]);
M.push(["AGENTS template: an Owner-yes prerequisite", AG, "At EVERY landing start the next approved chip,", "At EVERY landing, after an Owner yes, start the next approved chip,"]);
// padded OUTSIDE the restart paragraph, so only the file-cap assertion can kill it
M.push(["AGENTS template: file over the 8 KiB cap", AG, "## Gating budget and check-ins", "x".repeat(600) + "\n\n## Gating budget and check-ins"]);
M.push(["AGENTS template: paragraph 27 bytes longer (inside the file cap)", AG, "never resume superseded work.", "never resume superseded work, ever and always, whatever happens."]);
M.push(["README: v2.55.0 note puts the report before the dispatch", RM, "at every chip landing FIRST start the next approved chip's first step", "at every chip landing report the landing, then start the next approved chip's first step"]);
M.push(["README: v2.54.0 note orders report first again", RM, "start the next approved chip, write the digest, then report", "report it, write the digest"]);
M.push(["README: v2.55.0 note drops the finished-report branch", RM, "With no approved chip left there is nothing to start: the report is the program's finished report. Only the program's finished report may end a turn with nothing running.", "Every report ends a turn with nothing running."]);
M.push(["README: v2.55.0 note drops the banked check", RM, "KIT-LANDING-STOP-CHECK", "KIT-X"]);
const run = () => spawnSync(process.execPath, ["--test", "tests/release-v2550-docs.test.mjs"], { cwd: kit, encoding: "utf8" });
const failCount = (r) => { const m = /ℹ fail (\d+)/.exec(r.stdout || ""); return m ? Number(m[1]) : -1; };
const base = run();
if (base.status !== 0 || failCount(base) !== 0) { console.log(`BASELINE NOT GREEN (status ${base.status}, fail ${failCount(base)})`); process.exit(1); }
let bad = 0;
for (const [name, rel, from, to, edit] of M) {
  const file = path.join(kit, rel), orig = readFileSync(file, "utf8");
  const n = edit ? (edit(orig) === orig ? 0 : 1) : orig.split(from).length - 1;
  if (n !== 1) { console.log(`MUTANT NOT APPLICABLE (${n} matches): ${name}`); bad++; continue; }
  try { writeFileSync(file, edit ? edit(orig) : orig.replace(from, () => to)); const r = run(); const killed = r.status !== 0 && failCount(r) > 0; console.log(`${killed ? "killed  " : "SURVIVED"}  ${name}`); if (!killed) bad++; }
  finally { writeFileSync(file, orig); }
}
console.log(bad ? `${bad} mutant(s) not killed` : `all ${M.length} mutants killed`);
process.exit(bad ? 1 : 0);
