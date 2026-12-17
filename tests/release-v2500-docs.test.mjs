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
const rule = (n) => { const t = flat(TMPL); return n === 8 ? t.slice(t.indexOf("8. **Questions and recommendations never blend in"), t.indexOf("9. **A wall of text")) : t.slice(t.indexOf("10. **How "), t.indexOf("shorthand — THEIRS")); };


// ---- The approved rule, embedded VERBATIM (sha256 ac3149936dd3ae23c0f0f0003beefba177f8c996a40250ca7b0e01ef789bbe18 as approved), sections 1, 2, 4 and the
// Always paragraph, the instruction sentence, the heading and the first sentence of section 3 (the section-3 bullets are rule 8's, below). The kit
// generalises it by exactly the SUBS below and adds exactly the ADDITIONS below; the template's rule must EQUAL the result, so an ADDED, dropped or
// changed sentence anywhere in the rule turns the test red (it is a whole-rule comparison, not a list of sentences that must be present).
const APPROVED_10 = `10. **How Josh is kept informed.**
Josh gives an instruction and walks away. While the thread works, he glances at its checklist. When it needs him, he reads **only the newest report** and never scrolls above it.

**1. While you work: the checklist is the only update.**
- Keep the thread's checklist current (Claude: the task list; Codex: the plan tool). Write each step in plain words, so Josh can see "what it's doing, how it's coming along and how much is left". Tick steps as they finish, add new ones as they appear, and put progress news into the step itself (e.g. "Full test run on the combined result: passing so far").
- Never clear or restart the checklist. Finished steps stay ticked, so the list stays on screen as a record when the work is done; new work adds steps below. While the thread waits on Josh, its last step reads "Waiting on you: <what for>".
- A turn that stops only to wait on your own work (a builder, a review, a test run, another thread), or has nothing new for Josh, updates the checklist and writes no update sentences: no divider, no summary, no asks. If a closing line is unavoidable, it is the one word "Working." The last report still stands.

**2. When the thread stops for Josh: one report.**
- The thread stops for Josh when it needs his decision or authorization, when the work is finished, when it is blocked or has found a risk, or when it answers a message from him.
- End that turn with the report. It opens with these two lines:

  \`\`\`
  *******INFORMATION FOR JOSH********
  Update <n> · <time> · everything since your message at <time>.
  \`\`\`

- Then a recap in bullets, written in a layman's words so Josh truly understands it and remembers the details. Each bullet opens with its point in **bold**: a plain sentence that Josh can read on its own and skip the rest. After the bold comes one short sentence of detail at most, with no technical terms. No padding, at most seven bullets, in three parts, in this order:
  - **What we're working on and why:** the goal, and why it matters to Josh.
  - **What's done:** everything since his last message, not just this turn.
  - **Where we are:** what is left, and what the asks below unblock.
- The newest report stands alone, so never write "as above". Number reports 1, 2, 3 in the thread, and take times from the clock. A report that only answers a quick question from Josh may answer it in a bullet or two and skip the recap.

**3. Then \`---\` and \`## Needs you\`.** Every ask lives here, and only here.

**4. Ping his phone with every report.** Send one push notification (Claude: \`PushNotification\`) of under 200 characters that names the thread and what it needs, e.g. "Kit: 1 approval needed: push MRR's update?". Never ping for a checklist update. Where no push tool exists, skip it.

**Always.** Use Josh's words: say what the thing does for him, and leave out commit numbers, branch, chip and seat names; a commit number appears only inside a line he must paste. Josh answers in the thread he is reading, and that thread carries his answer onward; send him to another thread only when the app refuses a relayed answer, then name the thread and give one line to paste. If the app adds a next-step box, its question is one ask's text copied word for word.`;
// Section 3's bullets, the ask rule.
const APPROVED_8 = `- List every open ask once, in the order it was first asked: a NEW ask goes at the end, never above an open one. Tag each **NEW** or **open since <time>**. Number them 1, 2, 3 in every report, starting again at 1 each time; an answered ask drops out and the rest keep their order. Josh's reply uses the newest report's numbers. An open ask keeps its exact wording until Josh answers it.
- One ask is a bold plain question, the exact reply to type, and one line of why with your recommendation. Letter its options a), b), c).
- \`**AUTHORIZATION NEEDED:**\` opens an ask for a go-ahead only Josh can give (a push, money, credentials, anything irreversible). Say in plain words what a yes allows; he replies \`1 yes\`. Under it write three one-sentence lines, the only compliance check in the report: **Rule #1** (the harm or need), **KISS / Root cause** (why this is the smallest fix for the cause), **Zoom Out** (why it is worth the cost, and where it stops). A check that fails says so.
- \`**ACTION NEEDED:**\` opens a step he must take himself. Put the command or paste line in its own code block.
- With no asks, the section is one line: **Nothing needed from you.**`;
// The ALLOWED substitutions (name and pronouns), applied in order to the approved text.
const SUBS = [["Josh", O], ["JOSH", O], ["he glances", "they glance"], ["needs him, he reads", "needs them, they read"], ["never scrolls", "never scroll"], ["needs his decision", "needs their decision"], ["from him", "from them"],
  ["since his last", "since their last"], ["he replies", "they reply"], ["he must take himself", "they must take themselves"], ["Ping his phone", "Ping their phone"], ["for him", "for them"], ["line he must paste", "line they must paste"],
  ["he is reading", "they are reading"], ["carries his answer", "carries their answer"], ["send him", "send them"]];
const generalise = (s) => SUBS.reduce((x, [a, b]) => x.split(a).join(b), s);
// The kit's ADDITIONS, each a stated exact string that must be present in the template and is removed before the comparison.
const ADD_10 = [" The house form writes the name in capitals; the sensor matches the name in any case.", ", written as rule 8 says"];
const ADD_8 = [
  // the lead and the kit sentences that sit inside the bullets
  `A proposal to fix something offers "leave it" first, with how often it would happen; the push ask lists what was left. Give case-specific reasons, never a claim that every proposal passes: say why this choice is ${O}'s, and name any actual host rejection or explicit budget boundary. Recommend decline or defer if the principles argue against the action. An exact packet link may supplement the ask, never replace it. `,
  ` A defect or missing route in the installed workflow kit is such a step: name the gap, its evidence path and the project action it holds, if any. ${O} forwards it to the Workflow-Kit Architect for remediation.`,
  // the closing paragraphs
  ` These are the only two labels, and an ask never trails a paragraph of prose. This is no licence to re-issue tool prompts, retry a rejected transmission or widen an authorization.`,
  ` A go-ahead that carries "mpd" approves, for that exact head only, the push, \`gh pr create\`, \`gh pr merge --merge\` and the repo's own deploy step where it has one (\`core/BINDINGS.md\` § Deploy step). It is void if the head moves. A go-ahead without "mpd" covers the push only. Each command runs as one plain call. A command the classifier denies goes to ${O} as an \`**ACTION NEEDED:**\` with the exact command; never route around a denial. An authorization ask names its deploy step in plain words, or says "nothing deploys".`,
];
const ws = (s) => s.replace(/\s+/g, " ").trim();
const without = (text, adds, label) => adds.reduce((x, a) => { assert.ok(x.includes(ws(a)), `${label}: the kit addition is present: ${a.slice(0, 50)}`); return ws(x.replace(ws(a), "")); }, text);
const templateRule = (n) => { const raw = read(TMPL); return ws(n === 8 ? raw.slice(raw.indexOf("8. **Questions and recommendations never blend in"), raw.indexOf("9. **A wall of text")) : raw.slice(raw.indexOf("10. **How "), raw.indexOf("**{{OWNER_NAME}}'s shorthand"))); };

test("rule 10 EQUALS the approved rule 10 after the allowed substitutions and the stated kit additions (a whole-rule comparison)", () => {
  assert.equal(without(templateRule(10), ADD_10, "rule 10"), ws(generalise(APPROVED_10)));
  assert.equal((read(TMPL).match(/^10\. /gm) || []).length, 1);
  assert.doesNotMatch(read(TMPL), /^11\. /m);
  assert.match(read(TMPL), /^ {5}\*{7}INFORMATION FOR \{\{OWNER_NAME\}\}\*{8}\n {5}Update <n> · <time> · everything since your message at <time>\.$/m, "the two opening lines are literal lines in a fence");
});

test("rule 8's ask bullets EQUAL the approved section 3 bullets after the allowed substitutions and the stated kit additions; its lead is the kit's", () => {
  const r8 = templateRule(8);
  const lead = ws(`8. **Questions and recommendations never blend in: every ask lives in \`## Needs you\` (rule 10), and only there.** An ask is for a matter that is genuinely ${O}'s to decide; routine delegated actions proceed without asking. Write each ask like this:`);
  assert.ok(r8.startsWith(lead), "the kit's lead");
  assert.equal(without(r8.slice(lead.length), ADD_8, "rule 8").trim(), ws(generalise(APPROVED_8)));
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
    // The post-run checklist describes what the Claude guard really does: rule 1 only, never a report's shape (gate round 3).
    assert.match(r.stdout + r.stderr, /nudges a rule-1 miss \(narration, or a short\s+question answered at length; skipped for a message that carries the divider\)/);
    assert.match(r.stdout + r.stderr, /It never checks a report's shape, an ask or an Update line/);
    assert.doesNotMatch(r.stdout + r.stderr, /an ask with no report|incomplete rule-10 report/);
    const owner = readFileSync(path.join(dir, "core", "OWNER_COMMS.md"), "utf8");
    assert.match(owner, /^10\. \*\*How Alex is kept informed\.\*\*/m);
    assert.match(owner, /Alex gives an instruction and walks away\./);
    assert.doesNotMatch(owner, /\{\{OWNER_NAME\}\}/);
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(prompts, { recursive: true, force: true }); }
});

test("the portable skills point at rules 8 and 10 and restate neither; /orchestrate scopes its pause sentence, within its budget; BULLET.md leads with the report's first bullet", () => {
  const s = flat("skills/orchestrate/SKILL.md");
  assert.match(s, /governed solely by `core\/OWNER_COMMS\.md` rules 8 and 10, not mirrored here/);
  assert.match(s, /once reported, an Owner pause is quiet; a new blocker or risk is a report\. An Owner ask goes in the report's `## Needs you` \(rules 8, 10\)/);
  assert.doesNotMatch(s, /an Owner pause gets one notice, then quiet|writes no report, then quiet/);
  assert.match(s, /Never let two chips write one repo\./, "unrelated doctrine is not cut to make room");
  assert.match(s, /a rung you did not name is a rung you did not run\./, "unrelated doctrine is not cut to make room");
  assert.match(flat("skills/humanize/BULLET.md"), /1\. the one-sentence answer: the report's first bullet \(rule 10\), else the first line \(rule 1\);/);
  assert.doesNotMatch(flat("skills/humanize/BULLET.md"), /first line of the message/);
  for (const f of ["skills/orchestrate/SKILL.md", "skills/orchestrate/CHIP_BRIEF.md", "skills/orchestrate/PROTOCOLS.md", "skills/closeout/ARCHIVE.md", "skills/architect-build/ROUTING.md", "skills/humanize/SKILL.md", "skills/humanize/BULLET.md", "skills/grilling/SKILL.md"]) {
    assert.doesNotMatch(read(f), /Numbers are permanent|numbers permanent|No change since my last message|Still working|Compliance check|four-part|four parts|What happened\*\*|DECISION NEEDED|ask without a report|Update line/, `${f} teaches no retired form`);
  }
  for (const [file, budget] of [["skills/orchestrate/SKILL.md", 1400], ["skills/orchestrate/CHIP_BRIEF.md", 1000], ["skills/orchestrate/PROTOCOLS.md", 2400], ["skills/humanize/SKILL.md", 450], ["skills/humanize/BULLET.md", 425], ["skills/closeout/ARCHIVE.md", 650], ["skills/architect-build/ROUTING.md", 900]]) {
    assert.match(read(file), new RegExp(`Word budget:? ?${budget}\\b`), `${file} still declares ${budget}`);
    assert.ok(words(file) <= budget, `${file}: ${words(file)} words`);
  }
});

test("the hooks keep the small contract: presence only, no report-shape code, no sibling coupling, the registrations unchanged", async () => {
  const g = read("hooks/guard-owner-comms.mjs"), s = read("hooks/sensor-stop-notice.mjs");
  const mod = await import("../hooks/guard-owner-comms.mjs");
  for (const name of ["hasOwnerDivider", "lastDividerIndex", "stripFences", "ownerContract"]) assert.equal(typeof mod[name], "function", `guard still exports ${name}`);
  for (const name of ["stopNudge", "dividerReason", "askWithoutReportReason", "incompleteReportReason", "hasLabel", "hasNeedsYouAsk"]) assert.equal(mod[name], undefined, `guard no longer exports ${name}`);
  assert.doesNotMatch(g, /stopNudge|reportShape|fencedLines|UPDATE_LINE|NEEDS_HEADING|LABEL_LINE|ASK_OPEN|ASK_TAG|dividerOwed|WORKFLOW_KIT_OWNER_DIVIDER/, "the guard carries no report-shape code");
  assert.match(g, /WORKFLOW_KIT_COMMS_GUARD === "false"/);
  assert.match(g, /if \(input\?\.stop_hook_active\) return ALLOW\(\)/);
  assert.match(g, /hasOwnerDivider\(finalAnswer, contract\.ownerName\)\) return ALLOW\(\)/, "both rule-1 checks are skipped for a message with the divider");
  assert.match(g, /typeof input\.last_assistant_message === "string" \? input\.last_assistant_message\.trim\(\) : null/, "the payload's final message is the final");
  assert.doesNotMatch(s, /C_REASON|earlierAsk|endsWithLabel|hasLabel|hasNeedsYouAsk|stopNudge|loadOwner|nudgeOwed|dividerOwed|guard-owner-comms|payload-targets|session_meta|ownerContract|WORKFLOW_KIT_OWNER_DIVIDER/, "(c), (d) and every sibling coupling are removed, not dormant");
  assert.match(s, /export const REPORT_MARK = /);
  assert.match(s, /WORKFLOW_KIT_STOP_NOTICE_SENSOR === "false"/);
  assert.match(s, /ev\.stop_hook_active !== false\) return ALLOW\(\)/);
  assert.match(s, /unanswered\.length && !REPORT_MARK\.test\(finalText\)/);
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

test("text: rule 1 says the report's first bullet; the template header, PORTABILITY and the guard header say the hooks check presence only, truthfully", () => {
  const t = flat(TMPL);
  assert.match(t, /that is the length of the answer in the report's first bullet \(rule 10\)\./);
  assert.match(t, /\*\*The answer still leads, in the report's first bullet; rule 10 lays out the message\.\*\*/);
  for (const f of [TMPL, "hooks/guard-owner-comms.mjs", "skills/humanize/BULLET.md"]) assert.doesNotMatch(flat(f), /first recap bullet/, `${f}: the quick-answer report may skip the recap, so rule 1 says first bullet`);
  const head = flat(TMPL).slice(0, flat(TMPL).indexOf("## How to talk to")).replace(/ > /g, " ");
  assert.match(head, /Two optional Stop hooks check PRESENCE ONLY and never shape a report\. In Claude, `\.claude\/hooks\/guard-owner-comms\.mjs` checks only rule 1's narration and size, and skips a message that carries the divider\. In Codex, `\.codex\/hooks\/sensor-stop-notice\.mjs` checks only that a thread that received a delegation told its Architect \(a\), and that an ask made through the async question tool also reached a report: its final holds the divider line or a `## Needs you` heading \(b\)\. Both \*\*fail OPEN\*\*/);
  assert.match(head, /\*\*Rules 1 and 10 bind on the agent, not the hook:\*\* no hook checks a report's `Update` line, its `## Needs you`, its asks, rule 8 or rule 9, and a stop that asks something with no report is caught nowhere except by Codex's async-ask check \(b\)\./);
  assert.doesNotMatch(head, /nudges once when|lets a stop that only waits pass/);
  const p = flat("PORTABILITY.md");
  assert.match(p, /3\. \*\*It is dormant until armed, and it samples two failure modes\.\*\*/);
  assert.doesNotMatch(p, /an ask must be bolded, bulleted and labeled|samples three things|stopNudge|ASK WITHOUT A REPORT|REPORT INCOMPLETE/);
  assert.match(p, /\*\*Rule 10 \(v2\.50\.0\): the hooks check presence only and never shape a report\.\*\*/);
  assert.match(p, /\*\*Known limits:\*\* a stop that asks something with no report is caught nowhere except by \(b\); no report shape is checked in either lane; a plain-prose question with no label and no `## Needs you` passes unseen/);
  assert.match(read("hooks/guard-owner-comms.mjs").replace(/\n\/\/\s*/g, " "), /never checks the SHAPE of a report \(its Update line, its `## Needs you`, its asks\); rules 8 and 10 bind on the agent by their text\. KNOWN LIMIT: a stop that asks something without a report is not caught here\./);
  assert.match(read("hooks/sensor-stop-notice.mjs").replace(/\n\/\/\s*/g, " "), /NOT CHECKED, by design: a final that asks something with no report, and any report's shape/);
});

test("the release note says what changed, that the hooks check presence only, the mixed-version table, the limits and the adopter steps", () => {
  const n = note();
  assert.ok(n.length > 5000, "the v2.50.0 note sits above v2.49.0's");
  for (const re of [
    /Rule 10 of `core\/OWNER_COMMS\.md` is rewritten; rule 8 stays the ask rule\./,
    /a turn that only waits on its own work writes no update sentences/,
    /ONE report: the divider `\*{7}INFORMATION FOR <OWNER>\*{8}`, an `Update <n> · <time> · everything since your message at <time>\.` line/,
    /\*\*What it replaces\.\*\*.*"Numbers are permanent".*"No change since my last message".*"Still working"/,
    /\*\*MPD \(rule 8, one paragraph; a `## Deploy step` section in the BINDINGS template\)\.\*\*.*"mpd".*for that exact head only/,
    /`init` leaves `\{\{DEPLOY_STEP\}\}` in `core\/BINDINGS\.md` as a visible placeholder/,
    /\*\*The hooks check PRESENCE ONLY and never shape a report; the rule binds by its text\.\*\* Rules 1, 8 and 10 bind on the agent\./,
    /A stop is never nudged for shape: not for a missing `Update` line, not for a missing `## Needs you`, not for an ask with no report, not for a waiting stop with no divider\./,
    /Check 3 of v2\.46\.0-v2\.49\.0, "every final carries the divider", is deleted along with `dividerReason`\./,
    /both are SKIPPED for a message that carries the Owner's divider \(`hasOwnerDivider`, unchanged\)/,
    /the Stop payload's own `last_assistant_message`, when it is a string \(even an empty one\), is the final message for them/,
    /Its fence stripping is now linear/,
    /it blocks once only when the final holds NEITHER a divider line .* NOR a `## Needs you` heading, anywhere in the text, fenced or not/,
    /Trigger \(c\) .* and check \(d\) .* are removed, not dormant: the sensor no longer reads `guard-owner-comms\.mjs`, the Owner contract or the rollout's `session_meta`\./,
    /`WORKFLOW_KIT_OWNER_DIVIDER` switched only the removed divider check and is now ignored\./,
    /\*\*Mixed versions, executed\.\*\* A v2\.49\.0 hook still forces a divider on every stop/,
    /So the hooks go in first and the Owner's global rule files are swapped LAST; copy the two hooks together/,
    /\| "Working\." \| block, "OWNER DIVIDER MISSING" \| pass \| block \| pass \|/,
    /\*\*Known limits\.\*\* A stop that asks something but carries no report is not caught in either lane, except by Codex's async-ask trigger \(b\); no report shape is checked in either lane/,
    /\*\*Not changed\.\*\* No `templates\/settings\.json` or `\.codex\/hooks\.json` entry/,
    /\*\*hooks first, the Owner's global rule files last\*\*/,
    /Byte-copy `hooks\/guard-owner-comms\.mjs` and `hooks\/sensor-stop-notice\.mjs` into BOTH `\.claude\/hooks\/` and `\.codex\/hooks\/` \(byte-identical; show a blob proof/,
    /Copy both together: an old sensor reads the guard, so a mixed pair warns "stale"\./,
    /never `init --force` over local files/,
    /Record the repo's deploy step once in `core\/BINDINGS\.md`/,
    /kit = fast-forward the primary clone, then `npm run sync:orchestrate-user`; PA = the My Desk PM fast-forwards the primary and copies `\.codex\/hooks` after the SL check; macro-tracker = fast-forward the primary, no server restart; health-hub = fast-forward the clone under D-377 \(no restart, nothing under `src\/`\); restock-watch = fast-forward under D-382 \(no launchd load\); LPB and nexusbot = nothing deploys; MRR = measured in its leg/,
    /\*\*Last, the Owner side:\*\* swap the Owner's global rule files/,
    /`npm run sync:orchestrate-user` is the kit's own script, so run it in a workflow-kit checkout, not in an adopter/,
  ]) assert.match(n, re);
  assert.doesNotMatch(n, /REPORT INCOMPLETE|ASK WITHOUT A REPORT|stopNudge|duplicated into the guard|parity test|wraps over several source lines|quoted inside a code fence is no ask/i, "the note describes none of the removed report-shape behaviour as current");
});

test("history is untouched: the v2.49.0 and v2.48.1 notes are still in the README", () => {
  const r = read("README.md");
  assert.match(r, /^## What's new in v2\.49\.0 — one four-part message layout for the Owner, and small repairs$/m);
  assert.match(r, /^## What's new in v2\.48\.1 — a PM can dispatch a brief into another session's worktree again$/m);
  assert.ok(r.indexOf("## What's new in v2.50.0") < r.indexOf("## What's new in v2.49.0"));
});

test("the pairing order, the (b) limits and the PORTABILITY trigger count are stated truthfully (gate round 3)", () => {
  const n = note(), p = flat("PORTABILITY.md");
  assert.match(n, /copy the two hooks together, in one changeset/);
  assert.match(n, /an OLD \(v2\.49\.0\) sensor beside the v2\.50\.0 guard prints a "stale" warning/);
  assert.doesNotMatch(n, /no longer any pairing constraint|The two files no longer depend on each other/);
  assert.match(n, /a blockquoted one \(`> ## Needs you`\) does not/);
  for (const limit of ["a two-line divider written with Windows line endings", "`## Needs you ##`", "a blockquoted heading", "a pathological 100,000-space pad"]) assert.ok(n.includes(limit), limit);
  assert.match(p, /the two triggers, \(a\) and \(b\), are in the hook's header/);
  assert.doesNotMatch(p, /the three triggers|"ask stays last" trigger|inside a quotation/);
  assert.match(p, /a fenced or bare divider or `## Needs you` heading, not by a blockquoted one/);
});
