// v2.49.0: the version, the release note, the four-part Owner layout in the OWNER_COMMS template and where each skill points at it,
// the hook message text, /lane-declare and the warm-resume line. Behaviour is pinned elsewhere: the historical retry in
// worktree-lane-guard.test.mjs, the canary and `exec` in release-v2480-docs.test.mjs, the hooks in owner-divider.test.mjs and stop-notice.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const flat = (p) => read(p).replace(/\s+/g, " ");
const words = (p) => read(p).split(/\s+/).filter(Boolean).length;
const note = () => { const r = flat("README.md"); return r.slice(r.indexOf("## What's new in v2.49.0"), r.indexOf("## What's new in v2.48.1")); };
const TMPL = "templates/OWNER_COMMS.md.tmpl";

test("version is 2.49.0 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.49.0");
  assert.equal(JSON.parse(read("package.json")).version, "2.49.0");
  assert.match(read("README.md"), /^# workflow-kit — v2\.49\.0$/m);
});

test("rule 10 is the four-part layout, in order, each part once, with every point of the Owner's section", () => {
  const raw = read(TMPL), t = flat(TMPL);
  const rule10 = t.slice(t.indexOf("10. **Lay out every message in four parts.**"), t.indexOf("shorthand — THEIRS"));
  const parts = ["**1. Progress notes.**", "**2. The divider, then the summary.**", "**3. A `---` line, then `## Needs you`.**", "**4. A `---` line, then `## Compliance check`.**"].map((h) => rule10.indexOf(h));
  assert.ok(parts.every((n) => n >= 0) && parts.every((n, i) => i === 0 || n > parts[i - 1]), "the four parts appear in the fixed order");
  assert.equal((raw.match(/^10\. /gm) || []).length, 1);
  assert.match(raw, /^ {3}\*{7}INFORMATION FOR \{\{OWNER_NAME\}\}\*{8}$/m, "the literal one-line divider");
  for (const phrase of [
    "Assume they are never read, so every question and every fact {{OWNER_NAME}} needs goes below it.",
    "summarise what happened in at most five bullets: outcomes in a layman's words, with the point of each bullet in **bold**.",
    "Include anything still true that they must keep in mind. The summary states; it asks nothing, because the asks come next.",
    "Every ask lives here, and only here, written as rule 8 says. With no asks, the section is one line: **Nothing needed from you.**",
    "It is the very last thing in the message, so {{OWNER_NAME}} can see the screen was run.",
    "each one plain sentence about this turn's work and asks",
    "- **Rule #1:** the harm or need this addresses. - **KISS / Root cause:** why this is the smallest fix for the cause. - **Zoom Out:** why it is worth the cost, and where it stops.",
    "When a check differs between asks, start its line with the ask's number. A check that fails says so.",
    "leave out commit numbers, branch, chip and seat names. The Rule #1 / KISS / Zoom Out screen appears only in part 4. A commit number appears only inside a line they must paste.",
    "answers in the thread they are reading, and that thread carries the answer onward. Send them to another thread only when the app refuses a relayed answer; then name the thread and give one line to paste.",
    "If the app adds a next-step box, its question is one ask's text copied word for word.",
    "If nothing changed since your last message, write the divider and one line, with no other part: **No change since my last message.**",
  ]) assert.ok(rule10.includes(phrase), phrase);
  for (const gone of ["**Status**", "What happened**", "What you need to know", "What I need from you", "End every stop with the divider"]) assert.ok(!t.includes(gone), `the four headings are gone: ${gone}`);
});

test("rule 1, rule 8 and the header agree with rule 10 on a short answer, a quiet turn and what the sensors read", () => {
  const t = flat(TMPL);
  assert.match(t, /A yes\/no question gets a line or two as its answer, never an inventory: that is the length of the answer inside the summary \(rule 10\), and rule 10's four parts still frame it\./);
  assert.doesNotMatch(t, /a line or two and a stop/);
  assert.match(t, /A turn with nothing new is the divider and one line \(rule 10\)\./);
  assert.doesNotMatch(t, /stays silent where the host allows it|heartbeat turn/, "a turn with nothing new is never silent");
  assert.match(t, /in Codex, after an unanswered async ask, trigger \(b\) passes on a rule-8 label anywhere in the message or a bold question under `## Needs you`/);
  assert.match(flat("PORTABILITY.md"), /\(a rule-8 label anywhere in the message clears it, or a bold question under `## Needs you`\)/);
  for (const f of ["templates/CLAUDE.md.tmpl", "templates/AGENTS.md.tmpl"]) {
    assert.match(flat(f), /a heartbeat that arrives anyway follows `core\/OWNER_COMMS\.md` rule 10\./, f);
    assert.doesNotMatch(flat(f), /heartbeat that arrives anyway follows `core\/OWNER_COMMS\.md` rule 8/, f);
  }
  const g = read("hooks/guard-owner-comms.mjs");
  assert.match(g, /a yes\/no question gets a line or two as its answer inside the summary \(rule 10's four parts still frame it\), never an inventory/);
  assert.doesNotMatch(g, /a line or two and a stop, never an inventory/);
  assert.match(flat("skill-shims/codex/lane-declare.md"), /binds only where `core\.hooksPath` is armed; a fresh clone does not inherit it/);
  assert.doesNotMatch(flat("skill-shims/codex/lane-declare.md"), /always binds/);
});

test("rule 8 is the ask rule: one ask, permanent numbers, one wording, two labels, and what it kept", () => {
  const t = flat(TMPL), r8 = t.slice(t.indexOf("8. **Questions and recommendations never blend in"), t.indexOf("9. **A wall of text"));
  for (const phrase of [
    "every ask lives in `## Needs you` (rule 10), and only there.",
    "routine delegated actions proceed without asking",
    "**One ask** is a bold plain question, the exact reply to type, and one line of why that carries your recommendation. Letter its options a), b), c).",
    "Recommend decline or defer if the principles argue against the action. An exact packet link may supplement the ask, never replace it.",
    "**Numbers are permanent.** An ask keeps its number in this thread until {{OWNER_NAME}} answers it. A new ask takes the next unused number.",
    "**One wording.** List every open ask at every stop, copied word for word",
    "`**AUTHORIZATION NEEDED:**` opens an ask for a go-ahead only {{OWNER_NAME}} can give (a push, money, credentials, anything irreversible). Say in plain words what a yes allows. They reply `3 yes`.",
    "`**ACTION NEEDED:**` opens a step they must take themselves. Put the command or paste line in its own code block.",
    "A defect or missing route in the installed workflow kit is such a step: name the gap, its evidence path and the project action it holds, if any.",
    "These are the only two labels",
    "This is no licence to re-issue tool prompts, retry a rejected transmission or widen an authorization.",
  ]) assert.ok(r8.includes(phrase), phrase);
  for (const gone of ["**QUESTION:**", "**RECOMMENDATION:**", "**DECISION NEEDED:**", "KIT GAP-ACTION NEEDED", "Re-list an open ask only when something changed", "&lt;"]) assert.ok(!t.includes(gone), `retired: ${gone}`);
  assert.match(t, /The answer still leads, in the first bullet below the divider; rule 10 lays out the message\./);
  assert.match(t, /No runtime sensor evaluates a message against rule 9, or against rule 10 beyond the divider's presence and one more read:/);
});

test("the portable skills point at rules 8 and 10 and restate neither", () => {
  assert.match(flat("skills/orchestrate/SKILL.md"), /governed solely by `core\/OWNER_COMMS\.md` rules 8 and 10, not mirrored here/);
  assert.match(flat("skills/orchestrate/CHIP_BRIEF.md"), /rules 8 and 10 are the sole source for Owner-facing asks and layout; do not duplicate them in this portable brief/);
  assert.match(flat("skills/closeout/ARCHIVE.md"), /as an ask under `## Needs you` \(rule 8\)/);
  assert.match(flat("skills/architect-build/ROUTING.md"), /Raise it as one `\*\*ACTION NEEDED:\*\*` ask \(the Owner forwards it to the Workflow-Kit Architect\); an open ask stays listed \(rule 8\)/);
  assert.match(flat("skills/humanize/SKILL.md"), /move it to `## Needs you`, bold and numbered/);
  for (const f of ["skills/orchestrate/SKILL.md", "skills/orchestrate/CHIP_BRIEF.md", "skills/closeout/ARCHIVE.md", "skills/architect-build/ROUTING.md", "skills/humanize/SKILL.md", "skills/humanize/BULLET.md", "skills/grilling/SKILL.md"]) {
    assert.doesNotMatch(read(f), /What happened\*\*|What I need from you|DECISION NEEDED|KIT GAP-ACTION|re-listed only when something changed|bold and labelled/, `${f} teaches no old form`);
  }
});

test("the hook message text teaches the four-part layout and no hook text tells an agent to end with an ask or the divider section", async () => {
  const g = await import("../hooks/guard-owner-comms.mjs");
  const r = g.dividerReason("Josh");
  assert.match(r, /laid out as rule 10 says/);
  assert.match(r, /every still-open ask copied word for word with its recommendation/);
  assert.doesNotMatch(r, /ENDS with|END with|What happened|What I need from you|DECISION NEEDED/);
  const s = read("hooks/sensor-stop-notice.mjs");
  assert.match(s, /The message ends with its Compliance check, not with the ask; the one exception is a turn where nothing changed, which is the divider and the single line \*\*No change since my last message\.\*\*/);
  assert.doesNotMatch(s, /END the message with it|and END the message|clears only when a line/);
  // No logic change: the label pattern still accepts the older labels.
  assert.match(s, /\(\?:AUTHORIZATION NEEDED\|DECISION NEEDED\|KIT GAP-ACTION NEEDED\|ACTION NEEDED\|QUESTION\)\\b\/m;/);
});

test("lane-declare says whose declaration the guard reads, within its budget", () => {
  const b = flat("skills/lane-declare/SKILL.md");
  assert.match(b, /reads `\.claude\/task-lane\.json` of the checkout that \*\*OWNS\*\* each target\. From any project dir, a write into a `git worktree` of this repo needs THAT worktree's and is ledgered there\./);
  assert.match(b, /Under a declared `worktreeRoots` entry, gated writes outside such worktrees block \(`worktree-unverified`\)/);
  assert.doesNotMatch(b, /under `\$CLAUDE_PROJECT_DIR` \(process cwd when unset\)|Claude Write\/Edit only/);
  assert.match(b, /binding the SESSION/);
  assert.match(b, /no ledger row/);
  assert.ok(words("skills/lane-declare/SKILL.md") <= 350);
  assert.match(b, /`T3` is accepted mechanically; proving its lineage is doctrine\. A missing or invalid tier blocks: `malformed` for `in-thread`, `exempt-tier-missing` for `exempt`\./);
  assert.match(flat("skills/humanize/BULLET.md"), /1\. the one-sentence answer, first line of the message \(rule 1\);/, "the six-item list names no bullet: the lone-bullet exception is stated once");
  assert.equal((flat("skills/humanize/BULLET.md").match(/first bullet/g) || []).length, 1, "stated once");
  assert.match(flat("skills/humanize/BULLET.md"), /in the rule 10 summary \(`core\/OWNER_COMMS\.md`\) the first bullet IS that answer sentence, even alone\./);
  assert.match(flat("skill-shims/claude/lane-declare.md"), /in each checkout you write or commit in/);
  assert.doesNotMatch(flat("skill-shims/claude/lane-declare.md"), /both places it is read/);
});

test("the warm resume passes the cold pass's model and effort, in the docs and the wrapper header", () => {
  assert.match(flat("core/GATES.md"), /scripts\/codex-gate\.sh -o OUT2 -m MODEL -e EFFORT -C REPO \[-t SECS\] --resume "\$\(cat OUT\.thread\)" -f DELTA_PROMPT_FILE # WARM delta round; -m and -e match the cold pass/);
  assert.match(read("scripts/codex-gate.sh"), /On a warm round pass the same -m and -e as the cold pass: without -m the resume runs the default model, so an Astra pass would resume as Sol\./);
});

test("the release note says what changed, what did not, the residuals and the adopter steps", () => {
  const n = note();
  assert.ok(n.length > 3500, "the v2.49.0 note sits above v2.48.1's");
  for (const re of [
    /\*\*Rule 10 of `core\/OWNER_COMMS\.md` is now the whole message layout; rule 8 is the ask rule\.\*\*/,
    /Four parts, in order, each once/,
    /the five labels .* of which only \*\*`\*\*AUTHORIZATION NEEDED:\*\*`\*\* .* and \*\*`\*\*ACTION NEEDED:\*\*`\*\* .* remain/,
    /A kit gap is now an `\*\*ACTION NEEDED:\*\*` ask/,
    /\*\*Hooks: message text and comments, and one logic change in trigger \(b\)\.\*\*/,
    /In `sensor-stop-notice\.mjs` only trigger \(b\) changed/,
    /no regex, the other triggers or any exit path changed, and `LABEL_LINE` still accepts the older labels/,
    /\*\*Trigger \(b\) of `sensor-stop-notice\.mjs` accepts the new layout's plain ask \(Architect ruling D-379\)\.\*\*/,
    /A section holding only `\*\*Nothing needed from you\.\*\*`, `\*\*None\.\*\*`, a status line such as `\*\*Waiting for your reply\.\*\*`, a question only inside a code fence, a bold line outside the section, an empty heading, or no section and no label still blocks/,
    /The sensor still accepts the older rule-8 labels \(harmless leniency\)/,
    /\*\*`exec` on the last command of each shell layer\.\*\*/,
    /\*\*The real suite still leaks:\*\* `run-checks\.mjs` runs its rungs with `spawnSync`/,
    /\*\*The canary survives an exported `SHELLOPTS=errexit`\.\*\*/,
    /\*\*The divider check passes the layout; the narration check still reads the whole final message\.\*\*/,
    /\*\*Prerequisite\.\*\* The two hooks below change nothing but the Stop sensors, so they need no v2\.48\.x hook/,
    /\*\*Known limits\.\*\* A legacy round-4 repair retry dispatched from another worktree is refused \(`aggregate-process-review-required`\); dispatch it from a session rooted in the target worktree, which needs/,
    /`D-352` finding 5 stays open/,
    /`skill-shims\/codex\/<name>\.md` is a USER-GLOBAL Codex prompt `~\/\.codex\/prompts\/<name>\.md`/,
    /for `lane-declare`, also its Claude shim and its Codex prompt/,
    /ONLY where Codex hooks are registered .* on a Claude-only install it reports NOT INSTALLED and exits 2, so do not run it there/,
    /which now contradicts the new rules 8 and 10/,
    /A Stop hook does nothing until it is registered and trusted: Claude registers `guard-owner-comms\.mjs` under `Stop` in `\.claude\/settings\.json`, and Codex registers `sensor-stop-notice\.mjs` under `Stop` in `\.codex\/hooks\.json`/,
    /The arming probe in step 5 observes only the `apply_patch` write guard \(a `lane-ledger\.jsonl` row\), so `ARMED` does not prove the Stop hook; to observe it, end a throwaway turn with no divider and expect one block \(`OWNER DIVIDER MISSING`\)/,
    /in the generated `CLAUDE\.md` and `AGENTS\.md`, the sentence "a heartbeat that arrives anyway follows `core\/OWNER_COMMS\.md` rule 8" now points at rule 10/,
    /which needs its own lane declaration and its own `repairController` setting in that worktree's `\.claude\/` files/,
    /`npm run sync:orchestrate-user` is the kit's own script, so run it in a workflow-kit checkout, not in an adopter/,
    /`~\/\.agents\/skills\/orchestrate\/` and `~\/\.claude\/skills\/orchestrate\/`/,
    /The divider's presence is checked in both lanes, and in Codex trigger \(b\) also reads `## Needs you` after an unanswered async ask/,
    /\*\*Not changed\.\*\*/,
    /\*\*Residuals\.\*\*/,
    /Byte-copy `hooks\/guard-owner-comms\.mjs` and `hooks\/sensor-stop-notice\.mjs` into BOTH `\.claude\/hooks\/` and `\.codex\/hooks\/`\. These two are the only hooks that changed since v2\.48\.1/,
    /never `init --force` over local files/,
    /npm run sync:orchestrate-user/,
  ]) assert.match(n, re);
});

test("budgets were held, not raised", () => {
  for (const [file, budget] of [["skills/orchestrate/SKILL.md", 1400], ["skills/orchestrate/CHIP_BRIEF.md", 1000], ["skills/humanize/SKILL.md", 450], ["skills/humanize/BULLET.md", 425], ["skills/closeout/ARCHIVE.md", 650], ["skills/lane-declare/SKILL.md", 350], ["skills/architect-build/ROUTING.md", 900]]) {
    assert.match(read(file), new RegExp(`Word budget:? ?${budget}\\b`), `${file} still declares ${budget}`);
    assert.ok(words(file) <= budget, `${file}: ${words(file)} words`);
  }
});

// The README says where `exec` must NOT go. These are the two failures it names, run through the shell npm uses and through dash.
test("the exec rules in the README are true: `! exec` and an EXIT trap turn a red run green; a compound command is a syntax error", () => {
  const ok = "node -e 0";   // a check that wrongly passes
  for (const sh of ["/bin/sh", "/bin/dash"].filter((f) => existsSync(f))) {
    const run = (cmd) => spawnSync(sh, ["-c", cmd], { encoding: "utf8" });
    assert.equal(run(`! ${ok}`).status, 1, `${sh}: the plain negated check is red`);
    assert.equal(run(`! exec ${ok}`).status, 0, `${sh}: with exec before ! the shell is gone before it can invert the status`);
    const trap = (last) => run(`trap 'echo CLEANUP; exit 9' EXIT; ${last}`);
    assert.deepEqual([trap(ok).status, /CLEANUP/.test(trap(ok).stdout)], [9, true], `${sh}: a plain last command runs the trap, which fails the run`);
    assert.deepEqual([trap(`exec ${ok}`).status, /CLEANUP/.test(trap(`exec ${ok}`).stdout)], [0, false], `${sh}: exec skips the trap and the run reads green`);
    assert.notEqual(run("exec for f in a; do :; done").status, 0, `${sh}: exec before a loop is a syntax error`);
    // A shell function that wraps the program: plain, the function runs (status 7); with exec the external program runs and the function is skipped.
    const fn = (last) => run(`node() { command node -e 0; return 7; }; ${last}`).status;
    assert.deepEqual([fn("node -e 0"), fn("exec node -e 0")], [7, 0], `${sh}: exec skips a shell function of the same name`);
  }
});
