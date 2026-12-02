// v2.50.0 KIT-OWNER-UPDATES: the version, rules 8 and 10 of the OWNER_COMMS template (the Owner's approved text, carried word for word with the
// name and pronouns generalised), the MPD paragraph and the BINDINGS Deploy step, where each portable skill points, the hook files'
// contract and the release note. Behaviour is pinned in tests/owner-divider.test.mjs and tests/stop-notice.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const flat = (p) => read(p).replace(/\s+/g, " ");
const words = (p) => read(p).split(/\s+/).filter(Boolean).length;
const TMPL = "templates/OWNER_COMMS.md.tmpl";
const O = "{{OWNER_NAME}}";
const BASE = "64061e29f7475f863bae91ee859ddb46bf9ef910";
const note = () => { const r = flat("README.md"); return r.slice(r.indexOf("## What's new in v2.50.0"), r.indexOf("## What's new in v2.49.0")); };
const rule = (n) => { const t = flat(TMPL); return n === 8 ? t.slice(t.indexOf("8. **Questions and recommendations never blend in"), t.indexOf("9. **A wall of text")) : t.slice(t.indexOf("10. **Keep "), t.indexOf("shorthand — THEIRS")); };

test("version is 2.50.0 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.50.0");
  assert.equal(JSON.parse(read("package.json")).version, "2.50.0");
  assert.match(read("README.md"), /^# workflow-kit — v2\.50\.0$/m);
});

// Every sentence of the approved rule's sections 1, 2, 4 and the Always paragraph, with {{OWNER_NAME}} for the name and "they" for he/his/him.
const RULE10 = [
  `${O} gives an instruction and walks away.`,
  "While the thread works, they glance at its checklist.",
  "When it needs them, they read **only the newest report** and never scroll above it.",
  "**1. While you work: the checklist is the only update.**",
  "Keep the thread's checklist current (Claude: the task list; Codex: the plan tool).",
  `Write each step in plain words, so ${O} can see "what it's doing, how it's coming along and how much is left".`,
  'Tick steps as they finish, add new ones as they appear, and put progress news into the step itself (e.g. "Full test run on the combined result: passing so far").',
  "Never clear or restart the checklist.",
  "Finished steps stay ticked, so the list stays on screen as a record when the work is done; new work adds steps below.",
  `While the thread waits on ${O}, its last step reads "Waiting on you: <what for>".`,
  `A turn that stops only to wait on your own work (a builder, a review, a test run, another thread), or has nothing new for ${O}, updates the checklist and writes no update sentences: no divider, no summary, no asks.`,
  'If a closing line is unavoidable, it is the one word "Working." The last report still stands.',
  `**2. When the thread stops for ${O}: one report.**`,
  `The thread stops for ${O} when it needs their decision or authorization, when the work is finished, when it is blocked or has found a risk, or when it answers a message from them.`,
  "End that turn with the report. It opens with these two lines:",
  `*******INFORMATION FOR ${O}******** Update <n> · <time> · everything since your message at <time>.`,
  `Then a recap in bullets, written in a layman's words so ${O} truly understands it and remembers the details.`,
  `Each bullet opens with its point in **bold**: a plain sentence that ${O} can read on its own and skip the rest.`,
  "After the bold comes one short sentence of detail at most, with no technical terms.",
  "No padding, at most seven bullets, in three parts, in this order:",
  `**What we're working on and why:** the goal, and why it matters to ${O}.`,
  "**What's done:** everything since their last message, not just this turn.",
  "**Where we are:** what is left, and what the asks below unblock.",
  'The newest report stands alone, so never write "as above".',
  "Number reports 1, 2, 3 in the thread, and take times from the clock.",
  `A report that only answers a quick question from ${O} may answer it in a bullet or two and skip the recap.`,
  "**3. Then `---` and `## Needs you`.** Every ask lives here, and only here, written as rule 8 says.",
  "**4. Ping their phone with every report.** Send one push notification (Claude: `PushNotification`) of under 200 characters that names the thread and what it needs, e.g. \"Kit: 1 approval needed: push MRR's update?\".",
  "Never ping for a checklist update. Where no push tool exists, skip it.",
  `**Always.** Use ${O}'s words: say what the thing does for them, and leave out commit numbers, branch, chip and seat names; a commit number appears only inside a line they must paste.`,
  `${O} answers in the thread they are reading, and that thread carries their answer onward; send them to another thread only when the app refuses a relayed answer, then name the thread and give one line to paste.`,
  "If the app adds a next-step box, its question is one ask's text copied word for word.",
];
const RULE8 = [
  "List every open ask once, NEW asks first, each tagged **NEW** or **open since <time>**.",
  `Number them 1, 2, 3 in every report, starting again at 1 each time; ${O}'s reply uses the newest report's numbers.`,
  `An open ask keeps its exact wording until ${O} answers it.`,
  "One ask is a bold plain question, the exact reply to type, and one line of why with your recommendation. Letter its options a), b), c).",
  `\`**AUTHORIZATION NEEDED:**\` opens an ask for a go-ahead only ${O} can give (a push, money, credentials, anything irreversible). Say in plain words what a yes allows; they reply \`1 yes\`.`,
  "Under it write three one-sentence lines, the only compliance check in the report: **Rule #1** (the harm or need), **KISS / Root cause** (why this is the smallest fix for the cause), **Zoom Out** (why it is worth the cost, and where it stops). A check that fails says so.",
  "`**ACTION NEEDED:**` opens a step they must take themselves. Put the command or paste line in its own code block.",
  "With no asks, the section is one line: **Nothing needed from you.**",
];

test("rule 10 carries every sentence of the approved text, in order, with the name and pronouns generalised", () => {
  const r10 = rule(10);
  assert.ok(r10.startsWith(`10. **Keep ${O} informed: the checklist while you work, one report when you stop for them.**`));
  let at = 0;
  for (const s of RULE10) { const i = r10.indexOf(s, at); assert.ok(i >= 0, `present, in order: ${s}`); at = i + s.length; }
  assert.equal((read(TMPL).match(/^10\. /gm) || []).length, 1);
  assert.doesNotMatch(read(TMPL), /^11\. /m);
  assert.match(read(TMPL), /^ {5}\*{7}INFORMATION FOR \{\{OWNER_NAME\}\}\*{8}\n {5}Update <n> · <time> · everything since your message at <time>\.$/m, "the two opening lines are literal lines in a fence");
  assert.ok(r10.includes("The house form writes the name in capitals; the sensor matches the name in any case."));
});

test("rule 8 carries every sentence of the approved ask rule, in order, and the kit sentences that do not contradict it", () => {
  const r8 = rule(8);
  let at = 0;
  for (const s of RULE8) { const i = r8.indexOf(s, at); assert.ok(i >= 0, `present, in order: ${s}`); at = i + s.length; }
  for (const s of [
    "every ask lives in `## Needs you` (rule 10), and only there.",
    `An ask is for a matter that is genuinely ${O}'s to decide; routine delegated actions proceed without asking.`,
    "Recommend decline or defer if the principles argue against the action. An exact packet link may supplement the ask, never replace it.",
    `A defect or missing route in the installed workflow kit is such a step: name the gap, its evidence path and the project action it holds, if any. ${O} forwards it to the Workflow-Kit Architect for remediation.`,
    "These are the only two labels, and an ask never trails a paragraph of prose.",
    "This is no licence to re-issue tool prompts, retry a rejected transmission or widen an authorization.",
  ]) assert.ok(r8.includes(s), s);
});

test("the retired text is gone: permanent numbers, one wording, the one-line no-change report, Still working, the Compliance check section", () => {
  const t = flat(TMPL);
  for (const re of [/Numbers are permanent/i, /numbers permanent/i, /One wording/, /at every stop/, /No change since my last message/, /Still working/i, /## Compliance check/, /four parts/i, /A turn with nothing new is the divider/, /No ask is re-listed/, /next unused number/]) assert.doesNotMatch(t, re, String(re));
  assert.match(t, /Never clear or restart the checklist\./, "the restart sentence is in");
  assert.match(t, /A turn that stops only to wait on your own work/);
});

test("the name is generalised: no literal Josh and no he/his/him in the template", () => {
  const raw = read(TMPL);
  assert.doesNotMatch(raw, /Josh/);
  assert.doesNotMatch(raw.replace(/`[^`\n]*`/g, ""), /\b(?:he|his|him|himself)\b/i);
  assert.ok((raw.match(/\{\{OWNER_NAME\}\}/g) || []).length >= 20);
});

test("the MPD paragraph in rule 8 and the BINDINGS Deploy step section say what a go-ahead with mpd approves", () => {
  const r8 = rule(8);
  for (const s of [
    'A go-ahead that carries "mpd" approves, for that exact head only, the push, `gh pr create`, `gh pr merge --merge` and the repo\'s own deploy step where it has one (`core/BINDINGS.md` § Deploy step).',
    "It is void if the head moves.",
    'A go-ahead without "mpd" covers the push only.',
    "Each command runs as one plain call.",
    `A command the classifier denies goes to ${O} as an \`**ACTION NEEDED:**\` with the exact command; never route around a denial.`,
    'An authorization ask names its deploy step in plain words, or says "nothing deploys".',
  ]) assert.ok(r8.includes(s), s);
  const b = flat("templates/BINDINGS.md.tmpl");
  assert.match(b, /## Deploy step \(what "mpd" covers\) \{\{DEPLOY_STEP\}\} A go-ahead that carries "mpd" \(`core\/OWNER_COMMS\.md` rule 8\) approves this step, for the exact head it names, after the push, `gh pr create` and `gh pr merge --merge`\. Measure the step from this repo: "nothing deploys" is a valid answer\./);
});

test("init leaves {{DEPLOY_STEP}} as a visible placeholder and names it in the post-run checklist", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "kit-v2500-"));
  const prompts = mkdtempSync(path.join(os.tmpdir(), "kit-v2500-prompts-"));
  try {
    execFileSync("git", ["init", "-q", dir]);
    const r = spawnSync(process.execPath, [path.join(KIT, "bin", "init.mjs"), "--target", dir, "--repo-name", "adopter", "--owner-name", "Alex", "--codex-prompts-dir", prompts, "--skip-codex-prompt"],
      { encoding: "utf8", env: { ...process.env, PATH: [path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter) } });
    assert.equal(r.status, 0, r.stderr);
    assert.match(readFileSync(path.join(dir, "core", "BINDINGS.md"), "utf8"), /## Deploy step \(what "mpd" covers\)\n\{\{DEPLOY_STEP\}\}/);
    assert.match(r.stdout + r.stderr, /core\/BINDINGS\.md \{\{DEPLOY_STEP\}\} — what runs after a merge, measured from this repo/);
    const owner = readFileSync(path.join(dir, "core", "OWNER_COMMS.md"), "utf8");
    assert.match(owner, /^10\. \*\*Keep Alex informed: the checklist while you work, one report when you stop for them\.\*\*/m);
    assert.match(owner, /Alex gives an instruction and walks away\./);
    assert.doesNotMatch(owner, /\{\{OWNER_NAME\}\}/);
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(prompts, { recursive: true, force: true }); }
});

test("the portable skills point at rules 8 and 10 and restate neither; /orchestrate keeps its checklist duty, within its budget", () => {
  const s = flat("skills/orchestrate/SKILL.md");
  assert.match(s, /governed solely by `core\/OWNER_COMMS\.md` rules 8 and 10, not mirrored here/);
  assert.match(s, /an Owner pause updates the checklist and writes no report, then quiet \(rule 10\)\. An Owner ask goes in the report's `## Needs you` \(rules 8, 10\)/);
  assert.match(s, /Never let two chips write one repo\./, "unrelated doctrine is not cut to make room");
  assert.match(s, /a rung you did not name is a rung you did not run\./, "unrelated doctrine is not cut to make room");
  for (const f of ["skills/orchestrate/SKILL.md", "skills/orchestrate/CHIP_BRIEF.md", "skills/orchestrate/PROTOCOLS.md", "skills/closeout/ARCHIVE.md", "skills/architect-build/ROUTING.md", "skills/humanize/SKILL.md", "skills/humanize/BULLET.md", "skills/grilling/SKILL.md"]) {
    assert.doesNotMatch(read(f), /Numbers are permanent|numbers permanent|No change since my last message|Still working|Compliance check|four-part|four parts|What happened\*\*|DECISION NEEDED/, `${f} teaches no retired form`);
  }
  for (const [file, budget] of [["skills/orchestrate/SKILL.md", 1400], ["skills/orchestrate/CHIP_BRIEF.md", 1000], ["skills/orchestrate/PROTOCOLS.md", 2400], ["skills/humanize/SKILL.md", 450], ["skills/humanize/BULLET.md", 425], ["skills/closeout/ARCHIVE.md", 650], ["skills/architect-build/ROUTING.md", 900]]) {
    assert.match(read(file), new RegExp(`Word budget:? ?${budget}\\b`), `${file} still declares ${budget}`);
    assert.ok(words(file) <= budget, `${file}: ${words(file)} words`);
  }
});

test("the hooks keep the contract: stopNudge exported, the stale test requires it, (c) is gone, the off switches and the fail-open posture hold", async () => {
  const g = read("hooks/guard-owner-comms.mjs"), s = read("hooks/sensor-stop-notice.mjs");
  assert.match(g, /export function stopNudge\(/);
  assert.match(g, /export function hasOwnerDivider\(/);
  assert.match(g, /export function lastDividerIndex\(/);
  assert.doesNotMatch(g, /export function dividerReason\(/);
  assert.match(g, /WORKFLOW_KIT_OWNER_DIVIDER !== "false"/);
  assert.match(g, /WORKFLOW_KIT_COMMS_GUARD === "false"/);
  assert.match(g, /input\.stop_hook_active === false/);
  assert.match(s, /typeof g\.stopNudge !== "function" \|\| typeof g\.ownerContract !== "function"/);
  assert.match(s, /WORKFLOW_KIT_OWNER_DIVIDER === "false"/);
  assert.match(s, /ev\.stop_hook_active !== false\) return ALLOW\(\)/);
  assert.doesNotMatch(s, /C_REASON|earlierAsk|endsWithLabel|agnosticLastDivider|hasDividerLine/, "(c) and its helpers are removed, not dormant");
  assert.doesNotMatch(s, /import\s+[^;]*guard-owner-comms/, "the sensor still loads its sibling dynamically, never statically");
  const mod = await import("../hooks/guard-owner-comms.mjs");
  for (const r of [mod.askWithoutReportReason("Josh"), mod.incompleteReportReason("Josh", ["x"])]) assert.doesNotMatch(r, /numbers permanent|No change since my last message|Still working|## Compliance check|last thing in the message/i);
  // The registrations did not change since v2.49.0 (history, not the working tree: a later release may edit them on purpose).
  // R6: a missing base object FAILS this test (a shallow clone must not turn the pin into a pass).
  try { execFileSync("git", ["-C", KIT, "cat-file", "-e", `${BASE}^{commit}`], { stdio: "ignore" }); } catch { assert.fail(`base commit ${BASE} is not in this checkout: fetch full history; this pin compares against it`); }
  const diff = execFileSync("git", ["-C", KIT, "diff", "--name-only", BASE, "HEAD", "--", "templates/settings.json", "codex", "hooks/payload-targets.mjs"], { encoding: "utf8" });
  assert.equal(diff.trim(), "", "no settings, Codex config or payload-targets change, so no adopter re-trusts");
  // …and the Codex Stop registration is GENERATED in bin/init.mjs: the lines that register the Stop hook must be byte-identical to base.
  const regLines = (src) => src.split("\n").filter((l) => /sensor-stop-notice|^\s*Stop: \[/.test(l));
  // kit-guard:no-install — this only reads bin/init.mjs from git (`git show`); it never runs it
  const atBase = regLines(execFileSync("git", ["-C", KIT, "show", `${BASE}:bin/init.mjs`], { encoding: "utf8" })), now = regLines(read("bin/init.mjs"));
  assert.ok(atBase.length >= 3 && atBase.some((l) => /entry\("sensor-stop-notice\.mjs"/.test(l)), "the extraction finds the registration lines at base");
  assert.deepEqual(now, atBase, "the Codex Stop registration source in bin/init.mjs is byte-identical to v2.49.0");
});

test("round 2 text: rule 1 says the report's first bullet, the dormancy claims are scoped, and the plain-prose limit is stated", () => {
  const t = flat(TMPL);
  assert.match(t, /that is the length of the answer in the report's first bullet \(rule 10\)\./);
  assert.match(t, /\*\*The answer still leads, in the report's first bullet; rule 10 lays out the message\.\*\*/);
  for (const f of [TMPL, "hooks/guard-owner-comms.mjs", "skills/humanize/BULLET.md", "README.md", "PORTABILITY.md"]) assert.doesNotMatch(flat(f).replace(/## What's new in v2\.49\.0[\s\S]*/, ""), /first recap bullet/, `${f}: the quick-answer report may skip the recap, so rule 1 says first bullet`);
  const n = note();
  assert.match(n, /In Claude the whole guard is dormant until `core\/OWNER_COMMS\.md` names the Owner; in Codex only check \(d\) is \(it needs the contract\), while \(a\) and \(b\) still run without one\./);
  assert.doesNotMatch(n, /Both stay dormant until/);
  const p = flat("PORTABILITY.md");
  assert.match(p, /3\. \*\*It is dormant until armed, and it samples three things\.\*\*/);
  assert.doesNotMatch(p, /only ever samples two failure modes|an ask must be bolded, bulleted and labeled/);
  assert.match(p, /an ask is a bold plain question under `## Needs you` and only `\*\*AUTHORIZATION NEEDED:\*\*` and `\*\*ACTION NEEDED:\*\*` carry labels/);
  assert.match(p, /only \(d\) needs the Owner contract: without one it is dormant while \(a\) and \(b\) still run/);
  for (const [name, text] of [["README note", n], ["PORTABILITY", p]]) {
    assert.match(text, /A question asked in plain prose, with no label and no `## Needs you` section, passes unseen in both lanes|a question asked in plain prose, with no label and no `## Needs you` section, passes unseen in both lanes/i, `${name}: the plain-prose limit`);
    assert.match(text, /A label or an opener quoted inside a code fence/i, `${name}: fenced quotes`);
    assert.match(text, /(?:NEW|`\*\*NEW\*\*`)[^.]*tag/, `${name}: the tag`);
    assert.match(text, /wraps over several source lines/, `${name}: wrapped bold`);
  }
  assert.match(read("hooks/guard-owner-comms.mjs").replace(/\n\/\/\s*/g, " "), /a question asked in plain prose, with no label and no `## Needs you`, is not seen and passes in both lanes/);
  assert.match(n, /its fence stripping is now linear/);
});

test("the release note says what changed, the mixed-version behaviour, the limits and the adopter steps", () => {
  const n = note();
  assert.ok(n.length > 5000, "the v2.50.0 note sits above v2.49.0's");
  for (const re of [
    /Rule 10 of `core\/OWNER_COMMS\.md` is rewritten; rule 8 stays the ask rule\./,
    /a turn that only waits on its own work writes no update sentences/,
    /ONE report: the divider `\*{7}INFORMATION FOR <OWNER>\*{8}`, an `Update <n> · <time> · everything since your message at <time>\.` line/,
    /\*\*What it replaces\.\*\*.*"Numbers are permanent".*"No change since my last message".*"Still working"/,
    /\*\*MPD \(rule 8, one paragraph; a `## Deploy step` section in the BINDINGS template\)\.\*\*.*"mpd".*for that exact head only/,
    /`init` leaves `\{\{DEPLOY_STEP\}\}` in `core\/BINDINGS\.md` as a visible placeholder/,
    /`guard-owner-comms\.mjs` exports `stopNudge\(text, ownerName\)`; both lanes call it\. A stop that only waits .* \*\*passes\*\*/,
    /\*\*an ask with no report\*\*.*\*\*an incomplete report\*\*/,
    /`dividerReason` is gone/,
    /\*\*Trigger \(c\), "an earlier labeled ask stays last", is removed, not made dormant:\*\*/,
    /when a label clears \(b\) but the final has no divider, \(d\) still blocks it/,
    /A sibling `guard-owner-comms\.mjs` without `stopNudge` \(v2\.49\.0 or older\) is STALE: \(d\) is skipped with a stderr warning/,
    /\*\*Mixed versions, executed\.\*\*/,
    /BLOCKED with "OWNER DIVIDER MISSING"/,
    /get one "REPORT INCOMPLETE" nudge/,
    /also warns "stale" \(the guard no longer exports `dividerReason`\) and still runs its old \(c\)/,
    /swap the Owner's global rule files LAST: an old hook nudges a waiting stop/,
    /\*\*Known limits\.\*\*.*`\*\*Update 3 · \.\.\.\*\*`.*is no Update line/,
    /or the next one when the first is the \*\*NEW\*\* \/ \*\*open since <time>\*\* tag/,
    /\*\*Not changed\.\*\* No `templates\/settings\.json` or `\.codex\/hooks\.json` entry/,
    /\*\*hooks first, the Owner's global rule files last\*\*/,
    /Byte-copy `hooks\/guard-owner-comms\.mjs` and `hooks\/sensor-stop-notice\.mjs` into BOTH `\.claude\/hooks\/` and `\.codex\/hooks\/` \(byte-identical; show a blob proof/,
    /never `init --force` over local files/,
    /Record the repo's deploy step once in `core\/BINDINGS\.md`/,
    /kit = fast-forward the primary clone, then `npm run sync:orchestrate-user`; PA = the My Desk PM fast-forwards the primary and copies `\.codex\/hooks` after the SL check; macro-tracker = fast-forward the primary, no server restart; health-hub = fast-forward the clone under D-377 \(no restart, nothing under `src\/`\); restock-watch = fast-forward under D-382 \(no launchd load\); LPB and nexusbot = nothing deploys; MRR = measured in its leg/,
    /\*\*Last, the Owner side:\*\* swap the Owner's global rule files/,
    /`npm run sync:orchestrate-user` is the kit's own script, so run it in a workflow-kit checkout, not in an adopter/,
  ]) assert.match(n, re);
  assert.doesNotMatch(n, /Numbers are permanent\.\*\*|One wording\.\*\*/, "the note names the retired text only as retired");
});

test("history is untouched: the v2.49.0 and v2.48.1 notes are still in the README", () => {
  const r = read("README.md");
  assert.match(r, /^## What's new in v2\.49\.0 — one four-part message layout for the Owner, and small repairs$/m);
  assert.match(r, /^## What's new in v2\.48\.1 — a PM can dispatch a brief into another session's worktree again$/m);
  assert.ok(r.indexOf("## What's new in v2.50.0") < r.indexOf("## What's new in v2.49.0"));
});
