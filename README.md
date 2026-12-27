# workflow-kit — v2.57.0

## How to start a build

1. **Run `init` in the target repository first.** The skills are repo-local: `/orchestrate` and
   `/architect-build` exist in a repository only after `node <kit>/bin/init.mjs --target <repo>` has
   installed them there.
2. **Choose the route.** Use **Architect-led** — `/architect-build`, then `/orchestrate` under it — when
   ANY of these holds: 3 or more CHIPs · more than about a week · more than one repository · a blueprint
   that must survive thread restarts. Otherwise use **PM-led**: `/orchestrate` alone.
3. **Either lane works.** Claude Code and Codex run both routes. A **mixed pair** (Architect in one
   harness, PM in the other) has no shared messaging tool, so it runs **file-only**: the durable program
   record carries directions and consults.

## What's new in v2.57.0 — `/consult` and `/panel` ship with the kit

- **Why.** The Owner built both on 2026-12-26 as personal skills on one computer. On 2026-12-27 the second computer did not have them, and neither would a new repo on any other. He asked for them in the kit so that every new repo starts with them.
- **What they do.** `/consult` puts one short question to one outside adviser (Astra, Fable or Gemini Neon); `/panel` puts the same question to all three, independently and at once. The assistant already in the conversation writes the brief and answers. They are advice: never a gate, a gate seat, or permission to act, and the frontier cap in `core/GATES.md` is unchanged.
- **How they ship.** `skills/consult/` (with its runner, `scripts/expert.py`), `skills/panel/`, and a shim per lane, installed by `init` like every other skill. The bodies are the Owner's own text with "the Owner" for his name, a word budget, a sentence on which CLI each adviser uses and what happens when one is absent, and the repo's copy of the runner instead of one in the home directory.
- **Works on another computer.** The runner takes each CLI from `~/.local/bin`, else from `PATH`, else from the two usual machine-wide folders, and keeps its scratch directory under `TMPDIR`. It also passes the caller's `PATH` on, for a CLI whose runtime lives there. A CLI that is not installed is named as missing and the other advisers still answer.
- **Needs, stated.** Python 3.9 or later and a signed-in `codex`, `claude` and `agy`; `agy` 1.2.17 is too old for the runner's flags and 1.6.4 has them. The kit does not install them or sign in.
- **Limits, stated.** `codex` and `claude` are started with their tools off. `agy` has no such switch: the runner denies each kind of action, runs it sandboxed in an empty folder, and throws away an answer that took any action. No test calls a real model, so live CLI output is unproven here. Astra is `gpt-6.3-astra`, as in the Owner's own skill, while `scripts/kit-models.json` still binds the gate seats to `gpt-6.2-astra`. Where the personal skill is also installed, Claude Code uses the personal one; the two behave the same. The panel's phone and web connector is a separate service and is not part of the kit.
- **Tests.** `tests/expert-panel-skill.test.mjs` adopts into a scratch repo and runs the commands the skills document against stub CLIs, so no model is called; `tests/release-v2570-docs.test.mjs` pins the version and this note.
- **Adopters.** Nothing is owed: the Owner does not want a rollout to repos on a computer that already has the personal skills. Any repo that wants its own copy re-runs `init`, which adds the missing files and keeps the rest.

## What's new in v2.56.1 — a connector's send_message is not a worker dispatch

- **Why.** The brief-rung guard's SEND half matched any tool whose name ends in `send_message`, so the Gmail connector's send (`{to, subject, body}`, no `session_id`) was denied as a cross-session send to an unreadable destination. The Owner's approved weekly email was blocked on 2026-12-20 and he sent it by hand.
- **The rule.** A `…send_message` call is a worker dispatch only when its input names a session. A plain-object input with no `session_id` of its own passes untouched, with no ledger row. A `session_id` that is empty or not a string, and a missing or non-object input, still deny. The brief-write half, the session-chat exemptions and the `.*send_message` matcher are unchanged, so no hook re-trust is owed. An email send keeps its own approval rules.
- **Limit, stated.** A worker tool that addressed its destination by another key (`to`, `threadId`) would now pass. The Claude and Codex session tools in use are exempt session chat already.
- **Tests.** `tests/brief-rung.test.mjs` runs the registered command on the Gmail and Slack shapes and on the three payloads that still deny; `tests/release-v2561-docs.test.mjs` pins the version, this note and the BINDINGS sentence.
- **Adopters.** Copy `hooks/guard-brief-rung.mjs` into both hook trees (a repo that carries its own variant makes the same edit by hand), make the same sentence change in `core/BINDINGS.md`, and update the kit-version stamp. No `settings.json` change.

## What's new in v2.56.0 — open asks keep their number; a new ask goes at the end

- **Why.** Rule 8 said "NEW asks first". A thread that asked 1) a, 2) b and then reported a new question c showed 1) c, 2) a, 3) b while a and b were still open, so the Owner, answering by number, found every number moved. Josh asked for the fix himself on 2026-12-17: new questions go at the end of the unanswered ones.
- **The rule.** `templates/OWNER_COMMS.md.tmpl` rule 8, first bullet: list every open ask once, in the order it was first asked; a NEW ask goes at the end, never above an open one; an answered ask drops out and the rest keep their order. The tags, the numbering from 1 in every report and "an open ask keeps its exact wording" are as before.
- **Out.** No hook changes: the divider and stop-notice hooks never checked ask order. The v2.40.0 and v2.50.0 notes below stay as history.
- **Tests.** `tests/release-v2560-docs.test.mjs` pins the sentence word for word and that "NEW asks first" is gone from the template; the v2.40.0 and v2.50.0 release tests moved to the new sentence, the v2.55.0 version pin moved to the v2.56.0 test, and the `tests/owner-divider.test.mjs` sample report now lists the open ask first and the NEW ask last.
- **Adopters.** Replace that one sentence in `core/OWNER_COMMS.md` (keeping the repo's owner name) and update the kit-version stamp. No hook, no `settings.json` change.

## What's new in v2.55.0 — a landing starts the next chip before it reports

- **Why.** v2.54.0 said a landing never stops a thread, but it ordered the landing "report, write the digest, go on", and the Owner-comms rule ends a turn with the report. A turn that ends with no Builder, seat or task running waits for the Owner, so "go on" after the report never happened. Lifty's PM landed chip 10 at 1:05 PM on 2026-12-13, reported, and sat idle 7.6 hours until the Owner typed; it then asked an unneeded yes to start chip 11.
- **The order.** `skills/orchestrate/SKILL.md` § Thread restart: at every chip landing FIRST start the next approved chip's first step in the background (dispatch its Builder or seat, or launch its work as a background task), THEN write the digest (`/thread-restart` Step 1 only) and report the landing. In an Architect-led program the PM does the dispatching; `skills/architect-build/SKILL.md` has the Architect only make sure that first step is running before it reports. Starting an approved chip needs no Owner yes. With no approved chip left there is nothing to start: the report is the program's finished report. Only the program's finished report may end a turn with nothing running. `templates/CLAUDE.md.tmpl` and `templates/AGENTS.md.tmpl` carry the same order in one sentence each (Codex twin: start the next chip, run Step 1, then report). The digest comes before the report because the report ends the turn. The two skills are at their word budgets (1400 and 550), so their sentence is no longer than the old one.
- **Shorter, not longer.** The CLAUDE template sentence is 9 bytes shorter than v2.54.0's and the AGENTS Thread restart paragraph is 5 bytes longer (it drops its "Twin of `CLAUDE.md`'s." opener), so adopters whose entry file sits within 5 bytes of the 8 KiB cap trim that much of their own text.
- **Out, banked.** A Stop-hook check that warns when a landing report ends a turn with nothing running (KIT-LANDING-STOP-CHECK) is built only if this text fails again. `templates/OWNER_COMMS.md.tmpl` and the global files are unchanged.
- **Tests.** `tests/release-v2550-docs.test.mjs` pins the order in each of the five places, the last-landing exception, and the Codex twin; the v2.38.0, v2.39.0 and v2.54.0 release tests that pinned the old "report, then go on" wording were moved to the new wording (the v2.54.0 version pin moved to the v2.55.0 test). `node scripts/mutate-landing-order.mjs` proves 30 mutants die.
- **Adopters.** Byte-copy the two SKILL.md files; hand-edit the one § Thread restart sentence in `CLAUDE.md` and the paragraph in `AGENTS.md`; update the kit-version stamp. No hook, no `settings.json` change.

## What's new in v2.54.0 — a landing no longer stops a thread, and the 150k line says keep working

- **Why.** Lifty's PM stopped at a landing with 11% of its context used and sat idle all night; Josh: "the pause was not necessary. could have gotten alot more work done overnight". v2.52.0 told every thread to stop and restart at about 180k tokens, which is 18% of a 1M window. The probe behind it showed 334 of 352 compactions came after an idle hour, so stopping a busy thread makes the risk it was meant to avoid.
- **A landing never stops a thread.** `skills/orchestrate/SKILL.md`, `skills/architect-build/SKILL.md` § Thread restart and `templates/CLAUDE.md.tmpl`: start the next approved chip, write the digest, then report (`/thread-restart` Step 1 only: Step 2 asks the Owner to `/clear` and ends the turn, so it belongs to a real restart); v2.55.0 set that order. A chip waiting on a push GO does not stop the next one being built locally; the GO itself is unchanged and nothing is pushed without it (v2.55.0's skill sentence is shorter and says "no Owner yes" instead). `templates/AGENTS.md.tmpl` (Codex has no sensor): start the next approved chip, run Step 1 only, then report (v2.55.0); the full restart only when a corrected thread returns to obsolete work (after an auto-compaction it re-reads the snapshot, as before).
- **One absolute line, a note and never a stop.** `hooks/sensor-context-pressure.mjs` now has ONE absolute line at 150,000 tokens (`WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS`). Crossing it tells the thread to save or refresh its digest and keep working. It is not an Owner banner, is not enforced as the first line of a message and never says stop or restart. The 180,000 line and `WORKFLOW_KIT_CONTEXT_ABS_HARD_TOKENS` are gone. The 50% and 70% lines are exactly as they were, banners and enforcement included. The one-time Stop announcement stays, now for the note, because a thread that crosses the line in a turn of reads and goes idle is the risk. The compaction reset stays.
- **Shorter, not longer.** The CLAUDE template's Thread restart line is 7 bytes shorter, so every adopter's `CLAUDE.md` stays inside its cap.
- **Tests.** Each changed hook branch has a test and a mutation proof (`node scripts/mutate-context-alarm.mjs`).
- **Limits, stated.** A thread that already announced v2.52.0's 180k hard stop keeps that saved state until its next compaction (only the kit's own checkout and staged, unpushed adopter branches carry v2.52.0). The percent banner governs when it and the 150k note arrive together. Whether the desktop writes the final assistant record before Stop runs is still unproven (the Stop note is best effort). `skills/orchestrate/SKILL.md` is mirrored into `~/.claude/skills` and `~/.agents/skills`, so the "orchestrate user-install parity" rung stays red until the install is synced after the merge.
- **Adopters.** Byte-copy `hooks/sensor-context-pressure.mjs` into both hook trees; copy the new sentences into `CLAUDE.md` § Thread restart, `AGENTS.md` § Thread restart and the orchestrate and architect-build skills. No `settings.json` change and no new hook event, so no re-trust.

## What's new in v2.53.0 — RULE #1 asks what the Owner will meet in an ordinary month

- **Why.** In the Lifty thread the gate chased a once-in-a-blue-moon lost set for rounds while the Owner said plainly that a lost set is no big deal. The rule had said "harm to the Owner", and an agent read a rare, reproducible case as harm. Josh approved the new wording on 2026-12-11.
- **The rule.** A finding blocks only if you can name the moment in an ordinary month of the Owner's use when it hurts him, the product's usability or the code's function, seen or unseen. A rarer case is a NOTE: listed, shipped, never chased. Money, someone else getting in and anything that cannot be undone stay strict (the strict list), unless the Owner has said that loss is fine.
- **Stakes in the Owner's words.** `core/BINDINGS.md` carries two lines per repo: what is fine to lose once in a while, and what is never fine. A blank line means ask once, before the first gate.
- **Two failed reviews stop the work.** The Owner is asked first whether to live with the problem, with how often it would happen and the total spent. A NO-GO or successor offers "leave it" first.
- **Shorter, not longer.** The RULE #1 entry shrank by more than a third (5.4 KB to 3.1 KB); `core/FOUNDATIONS.md`, `core/WORKFLOW.md` and `core/REVIEW.md` all got smaller. Deleted: "a confirmed invariant" and "a trigger that FIRES forbids DEFER" (both forced chases of cases the Owner never meets), and Precedence now covers only the strict list. No new hook, controller or form.
- **Adopters.** Byte-copy `core/FOUNDATIONS.md`, `core/WORKFLOW.md`, `core/REVIEW.md`, `core/GATES.md`, `core/ARTIFACT_CLASS.md`, `core/OPERATE.md`, `agents/cold-reviewer.md` and `guard-gate-ladder.mjs`; update the Codex seat's instructions from `templates/codex-cold-reviewer.toml.tmpl` keeping the repo's model binding; copy `CHIP_BRIEF.md` and `RUNG_ZERO.md` into the orchestrate skill; add the two stakes lines to `core/BINDINGS.md` and the "leave it first" sentence to rule 8 of `core/OWNER_COMMS.md`. No `settings.json` change.

## What's new in v2.52.0 — the context alarm speaks before the app's real compactions

- **Why.** Josh's threads were auto-compacted (one nine times) and the 50% / 70% alarm never spoke. A probe of 1,042 desktop transcripts (`compact_boundary` records; numbers only) found 352 auto compactions: 334 came after 60 or more idle minutes, none below 200,493 tokens on a 1M-window model, and only those at 938k or more came near the window's edge. The sensor measured against a 1M denominator (500k / 700k) and, once a level had fired, never spoke again that session.
- **Absolute lines.** `hooks/sensor-context-pressure.mjs` now also warns at 150,000 tokens and hard-stops at 180,000, whatever the window (`WORKFLOW_KIT_CONTEXT_ABS_WARN_TOKENS` and `WORKFLOW_KIT_CONTEXT_ABS_HARD_TOKENS` override them). The higher of the percent level and the absolute level wins, and the first line of the banner names the line that fired and why it exists ("the app can auto-compact large threads from ~200k tokens after about an hour idle"). **Threads will now be told to restart at about 180k tokens.**
- **Reset at each compaction.** The newest `compact_boundary` record in the transcript tail (auto or manual; its `uuid`, else its timestamp, is its identity) starts a new epoch: when it differs from the one on record, the levels reset, so a regrown thread warns again. Only records after the boundary measure the context, so the stale pre-compaction size never re-fires the alarm. A boundary that has scrolled out of the 4 MiB tail resets nothing. The token ledger is unchanged.
- **Stop measures too (best effort).** A turn of reads fires no hook between two prompts, so a thread could cross 150k or 180k and go idle unwarned. At Stop the sensor now takes the same measure as every other event (one shared function) and, when a level is newly crossed in this epoch, blocks once with the banner; never when `stop_hook_active`, never on a waiting stop whose level has not changed (an owed banner, a level already announced whose banner the message did not open with, still blocks once, as since v2.37.1; a crossing skipped during a Stop continuation is found by the next eligible Stop), once per level per epoch. Whether the desktop has written the final assistant record when Stop runs is unproven, so this is best effort. The compaction is reconciled before any owed-banner check, so a compaction clears an owed banner. History resets only at a compaction or a new session, never at a window change, so a model switch never re-announces a level already fired in the epoch and a higher level always fires; a v2.51.0 state file resets at the first boundary in the tail and otherwise its fired level stands. Zero-usage `<synthetic>` records are skipped, and a boundary that starts exactly at the tail cutoff is kept.
- **No idle warning, on purpose.** The idle trigger is real but cannot be predicted at Stop (23% of 60-minute resumes at 200k or more compacted; the rate moved from about 1% in July to September to 40-50% in November and December), and a Stop-time nudge would fire on every waiting stop. A resume-time notice was rejected because whether a UserPromptSubmit hook runs before or after the compaction is unproven (a SessionStart hook did follow 94 of 94 compactions). The absolute lines sit 10% under the lowest measured compaction and cover the idle case for a threshold the sensor has observed before the compaction.
- **Limits, stated.** The measure is the newest main assistant record, so a large message or tool result that lands after it and before a compaction is not seen (the window-edge class in the probe doc). If the state file cannot be written, an announcement repeats on every write instead of staying silent (a repeat is visible, silence is not) and Stop never blocks. Two hook processes of one session running at the same moment may both announce, or both spend one block: a visible duplicate, not serialized. Whether the desktop runs a UserPromptSubmit hook before or after an idle compaction on resume, and whether the final assistant record is written before Stop runs, are unproven.
- **Adopters.** Byte-copy `hooks/sensor-context-pressure.mjs` into both hook trees. No `settings.json` change and no new hook event, so no re-trust. Receipts: the probe, the unit check (the sensor's measure matches `preTokens` to a median 0.27%) and the mutation run are in `docs/CONTEXT_ALARM_PROBE.md`.

## What's new in v2.51.0 — a Claude seat's effort is proven from the request, not from the seat

- **Measured from outside the seat.** `scripts/probe-seat-effort.mjs` points `claude -p` at a local mock of the Messages API (redirected to loopback with a dummy key, so no tokens; other outgoing connections are not blocked) and reads the effort off each seat's own request. Claude Code 2.1.312: an agent file's `effort:` is requested as written, the Agent tool's `effort` parameter overrides it, and a seat with neither inherits the spawning session's effort. Receipt: `docs/SEAT_EFFORT_PROBE.md`. Rerun it after a Claude Code upgrade.
- **The seat files now bind it.** `agents/cold-reviewer.md` has `effort: high` and `agents/frontier-consult.md` has `effort: xhigh`, the workhorse and frontier cells of `core/GATES.md` § Model · effort matrix (that section's "Standing effort is `high`" line settles the DEFAULT-LOW wording). A brief that seats an ad-hoc Claude seat passes `effort` on the Agent call.
- **Gate records stop logging a seat's word for its effort.** `core/GATES.md`, `core/REVIEW.md`, the BINDINGS template and the two orchestrate lines that said "observed effort" now say: log `requested: <value> via <agent file | Agent parameter | CLI --effort flag>`, and anything the seat says about itself as `reported:`, never as the effort. Not proven: that the API serves the request, or that a host other than the CLI sends it; log those as "requested, host not probed".
- **Adopters.** Byte-copy the two seat files into `.claude/agents/` and the doctrine files that are kit-identical copies; hand-insert the new sentences where a file is adapted. The probe and its receipt stay in the kit (the probe reads the kit's `agents/`). No `init` change and no hook change.
- **Mixed versions, one more row.** An OLD (v2.49.0) guard also blocks a long, correct v2.50.0 report on size when the question was short (executed: 744 words answering "status?" is blocked with SIZE MISMATCH; the v2.50.0 guard passes it). Another reason the hooks go in before the Owner's global rule files are swapped.

## What's new in v2.50.0 — the Owner reads one report when a thread stops, and "mpd" is defined

- **Rule 10 of `core/OWNER_COMMS.md` is rewritten; rule 8 stays the ask rule.** While a thread works, its checklist (Claude: the task list; Codex: the plan tool) is the only update, and a turn that only waits on its own work writes no update sentences: no divider, no summary, no asks, at most the one word "Working." When the thread stops for the Owner it writes ONE report: the divider `*******INFORMATION FOR <OWNER>********`, an `Update <n> · <time> · everything since your message at <time>.` line, a recap of at most seven bullets in three parts, then `---` and `## Needs you`, then one phone ping (Claude: `PushNotification`; where no push tool exists, skip it). Rule 8 now holds the ask shape: every open ask listed once, NEW first, each tagged **NEW** or **open since <time>**, numbered 1, 2, 3 and starting again at 1 in every report; an open ask keeps its exact wording; **`**AUTHORIZATION NEEDED:**`** carries the only compliance check (three one-sentence lines) and is answered `1 yes`. The approved text is carried word for word, with `Josh` generalised to `{{OWNER_NAME}}` and the pronouns to "they". Rule 10 opens with the approved rule's own heading as its bold lead, and rule 1 now says the answer leads in the report's first bullet.
- **What it replaces.** The four parts and the `## Compliance check` section; rule 8's "Numbers are permanent" and "One wording ... at every stop" bullets; the one-line "No change since my last message" report and "Still working" closer. A quiet turn is now the checklist, not a report.
- **MPD (rule 8, one paragraph; a `## Deploy step` section in the BINDINGS template).** A go-ahead that carries "mpd" approves, for that exact head only, the push, `gh pr create`, `gh pr merge --merge` and the repo's own deploy step where it has one; it is void if the head moves; a go-ahead without "mpd" covers the push only; each command runs as one plain call; a command the classifier denies goes to the Owner as an `**ACTION NEEDED:**` with the exact command, never around it; an authorization ask names its deploy step in plain words or says "nothing deploys". `init` leaves `{{DEPLOY_STEP}}` in `core/BINDINGS.md` as a visible placeholder and names it in the post-run checklist.
- **The hooks check PRESENCE ONLY and never shape a report; the rule binds by its text.** Rules 1, 8 and 10 bind on the agent. Two rounds of cold review found the same family of bugs in every hook that tried to read a report's shape out of free-form markdown (fences, bold, labels, tags, the report boundary), so this release removes that code instead of repairing it. A stop is never nudged for shape: not for a missing `Update` line, not for a missing `## Needs you`, not for an ask with no report, not for a waiting stop with no divider.
  - **`guard-owner-comms.mjs` (Claude).** Check 3 of v2.46.0-v2.49.0, "every final carries the divider", is deleted along with `dividerReason`. The rule-1 narration and size checks are the v2.49.0 ones, with two changes: both are SKIPPED for a message that carries the Owner's divider (`hasOwnerDivider`, unchanged), so a long correct report is never nudged for size or narration; and the Stop payload's own `last_assistant_message`, when it is a string (even an empty one), is the final message for them, so an empty waiting stop after tool calls no longer picks up an earlier "Let me check..." preamble from the transcript. Its fence stripping is now linear (a 400,000-character final of unclosed fence lines ran past the hook's 10 s timeout before; now about 100 ms). The follow-up text under a rule-1 block points at rule 10 (a stop that only waits writes nothing or "Working."; a stop for the Owner is one report).
  - **`sensor-stop-notice.mjs` (Codex).** Trigger (a), a delegation that arrived this turn needs a message back to its thread, is unchanged except its text. Trigger (b), an ask made through `request_user_input_async` that no Owner message has answered, is kept but lenient: it blocks once only when the final holds NEITHER a divider line (name-agnostic: stars around `INFORMATION FOR <anything>`, or the earlier two-line form) NOR a `## Needs you` heading, anywhere in the text, fenced or not. No fence tracking, no bold parsing, no label test; the block text tells the thread to put the ask in its report. Trigger (c) (an earlier labeled ask stays last) and check (d) (the divider on every final), with the sibling loading and the "stale" warning that only (d) needed, are removed, not dormant: the sensor no longer reads `guard-owner-comms.mjs`, the Owner contract or the rollout's `session_meta`.
  - **Off switches.** `WORKFLOW_KIT_COMMS_GUARD` and `WORKFLOW_KIT_STOP_NOTICE_SENSOR` are unchanged. `WORKFLOW_KIT_OWNER_DIVIDER` switched only the removed divider check and is now ignored.
- **Mixed versions, executed.** A v2.49.0 hook still forces a divider on every stop, so it nudges a waiting stop ("Working.") and an ask with no divider ("OWNER DIVIDER MISSING"), and passes a v2.50.0 report (which has the divider). The v2.50.0 hooks pass every one of those and nudge none of them. So the hooks go in first and the Owner's global rule files are swapped LAST; copy the two hooks together, in one changeset. The v2.50.0 sensor reads nothing from the guard, but an OLD (v2.49.0) sensor beside the v2.50.0 guard prints a "stale" warning (it asks for the v2.46.0 hooks), skips its divider check and still runs its old trigger (c); a v2.50.0 sensor beside an old guard needs nothing from it. So never ship the guard alone, and never leave an old sensor in the other tree.
  
  | The final message | v2.49.0 guard | v2.50.0 guard | v2.49.0 sensor, after an earlier labeled ask | v2.50.0 sensor, after an earlier labeled ask |
  |---|---|---|---|---|
  | complete v2.50.0 report | pass | pass | pass | pass |
  | "Working." | block, "OWNER DIVIDER MISSING" | pass | block | pass |
  | long complete v2.50.0 report answering a short question | block, "SIZE MISMATCH" | pass | pass | pass |
  | ask with no report | block, "OWNER DIVIDER MISSING" | pass | block | pass |
  | report with no `Update` line, or with no `## Needs you` | pass | pass | pass | pass |
  The sensor columns are for a turn with no async ask, after an earlier labeled ask with no Owner message since (the old trigger (c) case). After an unanswered `request_user_input_async` ask in the same turn, a final with neither a divider line nor a `## Needs you` heading is blocked once by both versions, and a final that has the divider but no `## Needs you` heading or `Update` line is blocked by v2.49.0 and passed by v2.50.0.
- **Known limits.** A stop that asks something but carries no report is not caught in either lane, except by Codex's async-ask trigger (b); no report shape is checked in either lane (no `Update` line, no `## Needs you`, no numbering, no tags, no compliance lines). A plain-prose question with no label and no `## Needs you` passes unseen. Trigger (b) accepts a `## Needs you` heading or a divider line anywhere, including inside a code fence; a divider or heading that is bare or fenced counts, a blockquoted one (`> ## Needs you`) does not. Known misses of that pattern, banked for a later release (each costs at most ONE extra report, once, in a rare shape): a two-line divider written with Windows line endings, `## Needs you ##`, a blockquoted heading, and a pathological 100,000-space pad before a divider (a few seconds of matching). The size and narration checks still read the whole final message, and skip it only when it carries the divider. Both hooks fail OPEN and prove nothing about what a message says.
- **Not changed.** No `templates/settings.json` or `.codex/hooks.json` entry, no `init` registration and no `payload-targets.mjs` change, so no adopter re-trusts. `/orchestrate` scopes its pause sentence to once the report has been sent (a new blocker or risk is a report); its word budget was not raised.

**Adopters**, in one changeset per repo, **hooks first, the Owner's global rule files last**:

1. Byte-copy `hooks/guard-owner-comms.mjs` and `hooks/sensor-stop-notice.mjs` into BOTH `.claude/hooks/` and `.codex/hooks/` (byte-identical; show a blob proof, e.g. `git hash-object` of each copy against the kit's). These are the only hooks that changed since v2.49.0. In Claude the guard stays dormant until `core/OWNER_COMMS.md` names the Owner; the Codex sensor reads no Owner contract, so its (a) and (b) run without one. Copy both together: an old sensor reads the guard, so a mixed pair warns "stale". No registration, settings or `hooks.json` change and no re-trust expected; where Codex hooks are registered, `node scripts/check-codex-hooks-armed.mjs` still reads `ARMED`.
2. Hand-edit your own `core/OWNER_COMMS.md` (a per-repo `[G]` file; never `init --force` over local files) so the header, rule 1's two pointer sentences, rule 8 (including the "mpd" paragraph) and rule 10 read as `templates/OWNER_COMMS.md.tmpl` does, with your Owner's name for `{{OWNER_NAME}}`. Then search your repo-local docs, briefs and seat files for the old teaching and fix each hit: "Numbers are permanent", "One wording", "No change since my last message", "Still working", "four parts", `## Compliance check` as the last part of a message, "re-listed", any instruction to end a message with the divider or with an ask.
3. Record the repo's deploy step once in `core/BINDINGS.md`, in a `## Deploy step (what "mpd" covers)` section as the BINDINGS template shows, measured from the repo ("nothing deploys" is a valid answer). The Architect's measurements for the seven adopters: kit = fast-forward the primary clone, then `npm run sync:orchestrate-user`; PA = the My Desk PM fast-forwards the primary and copies `.codex/hooks` after the SL check; macro-tracker = fast-forward the primary, no server restart; health-hub = fast-forward the clone under D-377 (no restart, nothing under `src/`); restock-watch = fast-forward under D-382 (no launchd load); LPB and nexusbot = nothing deploys; MRR = measured in its leg. Each repo's PM writes the repo-specific text.
4. Byte-copy `skills/orchestrate/SKILL.md` (and `skills/humanize/BULLET.md`, whose answer-first line changed) where yours are unadapted, else hand-edit, and update EVERY installed copy. If you use the user-level `/orchestrate`: `npm run sync:orchestrate-user` is the kit's own script, so run it in a workflow-kit checkout, not in an adopter.
5. **Last, the Owner side:** swap the Owner's global rule files (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`) to the new rule only after every hook above is in place, because a v2.49.0 hook nudges a waiting stop and a v2.50.0 hook does not. To observe the hooks: in Claude, a throwaway turn that ends "Let me check the config and report back." gets one rule-1 block, and one that ends "Working." gets none; in Codex, a throwaway turn that asks through the async question tool and ends with no divider and no `## Needs you` gets one block, and the same ask with a `## Needs you` heading gets none.

## What's new in v2.49.0 — one four-part message layout for the Owner, and small repairs

- **Rule 10 of `core/OWNER_COMMS.md` is now the whole message layout; rule 8 is the ask rule.** Four parts, in order, each once: **(1) progress notes** above the divider (assume they are never read); **(2) the divider** `*******INFORMATION FOR <OWNER>********`, then a summary of at most five bullets in the Owner's words, the point of each in bold, including anything still true that they must keep in mind, and no ask; **(3) a `---` line, then `## Needs you`**, which holds every ask and only asks (or the one line **Nothing needed from you.**); **(4) a `---` line, then `## Compliance check`**, the very last thing in the message: one plain sentence each for **Rule #1**, **KISS / Root cause** and **Zoom Out**, a line starting with the ask's number where a check differs between asks, and a check that fails says so. Commit numbers, branch, chip and seat names stay out of parts 2 and 3. The Owner answers in the thread they are reading, and that thread carries the answer onward; a next-step box repeats one ask word for word. A turn where nothing changed is the divider and **No change since my last message.**, with no other part.
- **What it replaces.** The four headings (Status, What happened, What you need to know, What I need from you); the five labels (`QUESTION`, `RECOMMENDATION`, `DECISION NEEDED`, `ACTION NEEDED`, `KIT GAP-ACTION NEEDED`), of which only **`**AUTHORIZATION NEEDED:**`** (a go-ahead only the Owner can give; they reply `3 yes`) and **`**ACTION NEEDED:**`** (a step they take themselves, its command in its own code block) remain; rule 8's three-bullet screen, which moved to part 4; and rule 8's "re-list an open ask only when something changed" clause, which now contradicts the new rules 8 and 10: an ask keeps its number until answered, and every open ask is listed at every stop, word for word. A kit gap is now an `**ACTION NEEDED:**` ask that still names the gap, its evidence path and the project action it holds; the Owner forwards it to the Workflow-Kit Architect. `/orchestrate`, `/humanize`, `/closeout`, `/architect-build` and `/grilling` point at rules 8 and 10 and restate none of it; no word budget was raised.
- **Hooks: message text and comments, and one logic change in trigger (b).** `guard-owner-comms.mjs` and `sensor-stop-notice.mjs` taught "end the message with the divider section" and "end with the ask"; both now teach the four-part layout, which ends with the Compliance check. `guard-owner-comms.mjs` is text only. In `sensor-stop-notice.mjs` only trigger (b) changed (next bullet); no regex, the other triggers or any exit path changed, and `LABEL_LINE` still accepts the older labels, so older transcripts read as before. Neither sensor checks anything but the divider's presence and, for (b), that an ask line exists.
- **The divider check passes the layout; the narration check still reads the whole final message.** `guard-owner-comms.mjs` passes any correct four-part layout and blocks one with no divider. Its older rule-1 narration check (present at the base commit, unchanged) still scans the WHOLE final message, progress notes above the divider included. Executed: a final that opens "I'll check the config and report back." above a correct layout is blocked as narrating the work, while "Edited two files and ran the checks." above the same layout is allowed, and the base commit's guard blocks the first too. Keep forward-looking progress notes out of the final message. Banked, not changed.
- **Trigger (b) of `sensor-stop-notice.mjs` accepts the new layout's plain ask (Architect ruling D-379).** Measured first: when the turn asked through `request_user_input_async`, a correct final whose only ask is a bold plain question was blocked, because rule 8 gives a plain ask no label and (b) read only labels. Now (b) passes when the final has either a line opening with an accepted label (older labels still count) or, under a `## Needs you` section, a bold question (a bulleted or numbered line that opens with bold text holding a `?`, or that opens with `**AUTHORIZATION NEEDED:**` or `**ACTION NEEDED:**`). The section runs from the last `## Needs you` heading to the next `---` line, the next markdown heading of any level, or the end; fenced code blocks are ignored. A section holding only `**Nothing needed from you.**`, `**None.**`, a status line such as `**Waiting for your reply.**`, a question only inside a code fence, a bold line outside the section, an empty heading, or no section and no label still blocks. Trigger (c) is silent for any final with a divider, and (d) is unchanged. The forced reply says what clears each reason (a divider clears the earlier-ask reason with no label). The sensor still accepts the older rule-8 labels (harmless leniency).
- **`exec` on the last command of each shell layer.** A SIGTERM sent to the npm pid reaches the shell that npm started. Measured on npm 11.19.0 and macOS `/bin/sh` (bash 3.2): without `exec` on the compound `test` line the wrapper, the inner npm and the suite kept running and left the wrapper's run directory; with it, none survived. bash 3.2 already execs a lone command, and macOS `dash` already execs the last command of a list, so `exec` on `test:inner` helped only where the shell does not (the shell of a Linux CI image). **The real suite still leaks:** `run-checks.mjs` runs its rungs with `spawnSync`, so the running `node --test` and its file processes survive that signal, and the wrapper deletes its run directory while they run. No signal-forwarding runner is added.
- **The canary survives an exported `SHELLOPTS=errexit`.** With errexit exported, `sh` stopped the test line at the canary's deliberate `exit 7`: red, never green, but the suite never ran. The canary now reads `rc=0; ... || rc=$?; test "$rc" -eq 7 || ...`, with the same FAILED message. The kit's line and the adopter line below stay equal, and the release test runs it under plain `sh` and errexit with an intact and three broken wrappers.
- **`/lane-declare` and the warm resume.** Since v2.48.0 the write guard reads the declaration of the checkout that owns each target, from any project dir, and ledgers there; the skill and its shim still described the project dir's file. The skill also names the Codex `apply_patch` registration the guard already has. `core/GATES.md` and the `scripts/codex-gate.sh` header now pass `-m` and `-e` on a warm resume, matching the cold pass: without `-m` the resume runs the default model, so an Astra pass would resume as Sol. The wrapper's behaviour is unchanged.
- **Not changed.** No `templates/settings.json` or `.codex/hooks.json` entry, so no re-trust is expected. `payload-targets.mjs`, `guard-brief-rung.mjs`, `repair-dispatch-state.mjs` (the repair controller), the other guards and the Gemini runners are untouched. The sensors still fail OPEN.
- **Known limits.** A legacy round-4 repair retry dispatched from another worktree is refused (`aggregate-process-review-required`); dispatch it from a session rooted in the target worktree, which needs its own lane declaration and its own `repairController` setting in that worktree's `.claude/` files. (v2.48.1 judges a brief in another worktree by its absolute path, while an accepted historical round-four dispatch stored it repo-relative; this release does not change that, and `D-352` finding 5 stays open.) **Residuals.** The divider's presence is checked in both lanes, and in Codex trigger (b) also reads `## Needs you` after an unanswered async ask; nothing else evaluates the summary or the Compliance check. `exec` does not reach a multi-step `test:inner` chain, and a pid-directed SIGTERM can still orphan earlier steps in it. The user-level `/orchestrate` install (`~/.agents`, `~/.claude`) is outside the repo: its parity rung fails until `npm run sync:orchestrate-user` is run in a kit checkout.

**Adopters**, in one changeset per repo:

0. **Prerequisite.** The two hooks below change nothing but the Stop sensors, so they need no v2.48.x hook; `sensor-stop-notice.mjs` still needs `payload-targets.mjs` beside it (any release that exports `resolveProjectRoot`, which every v2.2.0-and-later copy does) and loads `guard-owner-comms.mjs` as its sibling, so copy the pair together. Two other parts of this release assume v2.48.0: the `lane-declare` text describes the v2.48.0 write guards (copy it only where `payload-targets.mjs`, `guard-lane-authoring.mjs`, `guard-gate-ladder.mjs` and `guard-brief-rung.mjs` are v2.48.0 or later), and step 4 builds on the v2.48.0 test-line steps below.
1. Byte-copy `hooks/guard-owner-comms.mjs` and `hooks/sensor-stop-notice.mjs` into BOTH `.claude/hooks/` and `.codex/hooks/`. These two are the only hooks that changed since v2.48.1; the two trees must stay byte-identical. The sensor still accepts the older rule-8 labels (harmless leniency). A Stop hook does nothing until it is registered and trusted: Claude registers `guard-owner-comms.mjs` under `Stop` in `.claude/settings.json`, and Codex registers `sensor-stop-notice.mjs` under `Stop` in `.codex/hooks.json` (written by `init`; an adopter who keeps their own hooks declaration must add the entry) and runs it only after you trust it in an interactive Codex session. Both stay dormant until `core/OWNER_COMMS.md` names the Owner. The arming probe in step 5 observes only the `apply_patch` write guard (a `lane-ledger.jsonl` row), so `ARMED` does not prove the Stop hook; to observe it, end a throwaway turn with no divider and expect one block (`OWNER DIVIDER MISSING`), then end one with a divider and expect none.
2. Hand-edit your own `core/OWNER_COMMS.md` (a per-repo `[G]` file; never `init --force` over local files) so that the header sentence, rule 1's last pointer sentence and rules 8 and 10 read as `templates/OWNER_COMMS.md.tmpl` does, with your Owner's name for `{{OWNER_NAME}}`. Then search your repo-local docs, briefs and seat files for the old teaching and fix each hit: `What happened`, `What you need to know`, `What I need from you`, `DECISION NEEDED`, `KIT GAP-ACTION NEEDED`, `**QUESTION:**`, `**RECOMMENDATION:**`, "re-listed only when something changed", and any instruction to end a message with an ask or with the divider section; in the generated `CLAUDE.md` and `AGENTS.md`, the sentence "a heartbeat that arrives anyway follows `core/OWNER_COMMS.md` rule 8" now points at rule 10.
3. Update these where yours are unadapted, else hand-edit, and update EVERY installed copy. Where each source path lands in an adopter (from `init`): `skills/<name>/<file>` is the shared body `.agents/skills/<name>/<file>`; `skill-shims/claude/<name>.md` is `.claude/skills/<name>/SKILL.md`; `skill-shims/codex/<name>.md` is a USER-GLOBAL Codex prompt `~/.codex/prompts/<name>.md` (or the directory you gave `--codex-prompts-dir`; none with `--skip-codex-prompt`); `core/GATES.md` is `core/GATES.md`; `scripts/codex-gate.sh` is `scripts/codex-gate.sh` (only with `--with-gate-runners`). Files: the shared bodies `orchestrate/SKILL.md`, `orchestrate/CHIP_BRIEF.md`, `closeout/ARCHIVE.md`, `architect-build/ROUTING.md`, `humanize/SKILL.md`, `humanize/BULLET.md`, `grilling/SKILL.md` and `lane-declare/SKILL.md`; for `lane-declare`, also its Claude shim and its Codex prompt, so the menu text in both lanes matches the body; `core/GATES.md`; `scripts/codex-gate.sh`. `PORTABILITY.md` is not installed; copy it only if you keep a copy.
4. In `package.json`, set `test` to the canonical line in step 2 of v2.48.0 below (it now carries the errexit-safe canary and `exec` before the final wrapper call), and put `exec` before the LAST command of `test:inner` (see that step). Where v2.48.1 adoption left either without `exec`, add it now.
5. Run `npm test` once with `SHELLOPTS=errexit` exported (it must still run the suite) and once with a broken wrapper copy (the canary must fail), then, ONLY where Codex hooks are registered (a `.codex/hooks.json`), `node scripts/check-codex-hooks-armed.mjs`; on a Claude-only install it reports NOT INSTALLED and exits 2, so do not run it there. If you use the user-level `/orchestrate`: `npm run sync:orchestrate-user` is the kit's own script, so run it in a workflow-kit checkout, not in an adopter (an adopter has no such script). An adopter without a kit checkout instead copies the kit's `skills/orchestrate/` files `SKILL.md`, `CHIP_BRIEF.md`, `PROTOCOLS.md` and `RUNG_ZERO.md` into both user-level folders the script writes, `~/.agents/skills/orchestrate/` and `~/.claude/skills/orchestrate/`.

## What's new in v2.48.1 — a PM can dispatch a brief into another session's worktree again

- **What was wrong (v2.48.0).** A brief written from the canonical clone into a `git worktree` another session had declared was denied by `guard-brief-rung` until THAT worktree held `.claude/brief-rung.json`, and `guard-lane-authoring` denied that write (`session-mismatch`). A PM had no Write-tool route. v2.47.0 allowed the brief (it owed nothing). Root cause: v2.48.0 placed a brief's sidecar by the TARGET's checkout, but the rung is the DISPATCHER's obligation; only source-write admission belongs to the worktree's owner.
- **The fix, in `hooks/guard-brief-rung.mjs`.** A brief in a worktree other than the writer's root (the project dir) is judged against the writer's root, as a brief under an unverified directory already was: the writer's sidecar, task-lane, controller switch, ledger and nonce, with the ABSOLUTE path as `target`. Nothing is written into the worktree.
- **Prerequisite:** the destination worktree must sit under a declared `worktreeRoots` entry, else `guard-cross-repo-writes` blocks the write, as before (that guard also always allows your project dir, `~/.claude` and its two shipped scratch roots).
- **You will notice:** write `.claude/brief-rung.json` in YOUR checkout, with `target` exactly as the deny prints it (symlinks resolved) and your own `task_id`. As before, writing that sidecar needs your own task-lane declaration there. A worktree INSIDE your project is another worktree too. One patch that writes briefs into two worktrees is now refused, as two briefs in the project are: write them one at a time.
- **Not changed.** What counts as a brief (its path in the worktree it lands in, both configs' brief directories, fail-closed on a malformed config in either). A session whose project dir IS the worktree: its own files and a repo-relative `target`. Source-write admission stays with the owner. `guard-lane-authoring` has NO exemption for a sidecar in another session's lane. `payload-targets.mjs`, the repair controller, `templates/settings.json` and `.codex/hooks.json` are untouched, so no re-trust is expected.
- **Residuals, repair controller on.** The brief check reads the writer's task id and switch. So a repair brief dispatched into a worktree needs the writer's task-lane to carry the repair's `task_id`, as in the writer's own checkout; then run `confirm-repair-brief.mjs --confirm` from the checkout that holds the brief, with its repo-relative `brief_path`. A writer whose own task has no live repair may send a build brief into a worktree whose task has one (v2.48.0 refused it; v2.47.0 checked nothing there). Source writes there still need the admitted worker. The nonce is spent in the writer's ledger.

**Adopters:** take v2.48.1's `hooks/guard-brief-rung.mjs` into `.claude/hooks/` and `.codex/hooks/` together; no other installed file changed. Coming from v2.47.0, follow the v2.48.0 steps below with this release's blobs. Then, from a session in the canonical clone, probe a brief into another session's worktree: blocked with no sidecar, allowed with your own sidecar naming its absolute path.

## What's new in v2.48.0 — test runs clean up their temp files, the lane guards judge each worktree, and every seat binds the newest model

- **`scripts/kit-test-tmp.mjs -- <command>` runs a command in its own temp directory and deletes it.** It makes one `kt-XXXXXX` directory under the inherited `TMPDIR`, points `TMPDIR`, `TMP` and `TEMP` at it, and passes the child's exit code and signal through (127 not found, 126 other spawn failure, 2 usage; 128+signal where Node survives the signal). It forwards SIGINT, SIGTERM and SIGHUP and never sends SIGKILL to the child (after the child dies by a fatal signal, the wrapper raises that same signal on itself). Every delete passes one guard: a real directory, named `kt-XXXXXX`, directly inside the temp root, carrying this run's marker. With no usable `TMPDIR` it runs the command unwrapped and creates and deletes nothing. The next run removes a killed wrapper's directory only when its marker records BOTH pids and both are gone; a directory with no recorded child pid is never swept. It also reports what each run left behind. The kit's own `npm test` runs through it, after a canary the shell judges outside the wrapper (it must get exit 7 back), so a wrapper whose exit path breaks fails the run instead of reading green; the suite is `npm run test:inner`.
- **Measured: macOS `mktemp` ignores `TMPDIR` unless given a path template** (`mktemp`, `mktemp -d`, `mktemp -t NAME`; also under `/bin/sh -c`). The wrapper cannot move those, so the kit's own scripts now write `mktemp [-d] "${TMPDIR:-/tmp}/<name>.XXXXXX"`. There is no `mktemp` shim on PATH.
- **`scripts/check-temp-paths.mjs` (`check:temp-paths`)** fails on hardcoded temp paths and TMPDIR-ignoring `mktemp` forms in test and script sources, and when it scans nothing. `temp-path-exemptions.json` lists each exemption with a reason and an exact hit count; any mismatch fails. A spawned `mktemp` is judged only on a literal argument list; an options object or a variable counts as no arguments. Its header states every rule and each narrowing.
- **The write-time lane guards judge each target against the checkout that owns it.** Before, a write into the repo's own worktree from a session whose project dir was the canonical clone read as "outside the repo", and `guard-lane-authoring` SKIPPED it: the write-time control was absent in the layout the method asks for. Now a write into any `git worktree` of the repo is gated by THAT worktree's declaration, ledger and source dirs (plus the project's). Ownership is read from the filesystem and needs the two-way registration, so a copied or forged `.git` does not count. A gated write under a declared `worktreeRoots` entry that is not such a worktree is denied as `worktree-unverified`. Both the spelled and the physical path are judged, so symlinks (dangling ones included) and `..` do not escape. `guard-gate-ladder` reads the declaration of the worktree that holds the command's `cwd`. `guard-cross-repo-writes` is unchanged.
- **`guard-brief-rung` places its targets with the same resolver.** Before, a brief written into a worktree from a canonical-clone session owed nothing. Now it is judged against THAT worktree's sidecar, task-lane and ledger. A brief under a declared root that is not a verified worktree is still owed: it is judged against the project's sidecar and ledger, with the absolute path as `target`. With the repair controller on, the source-write check follows the same placement. **Corrected in v2.48.1 (above):** a brief in another worktree is judged against the DISPATCHER's checkout, which also replaces the per-worktree nonce residual below; only source-write admission stays with the worktree.
- **You will notice:** under a declared worktree root, a code or config file outside a verified worktree of this repo (another repo's lane, a scratch folder of scripts or JSON) is now blocked; notes such as `.md` reports stay writable (a brief among them owes the rung). The block names the cure: scratch files go in your session scratchpad; repository work goes in a real git worktree of this repository (`git worktree add`, or `git worktree repair`). **A worktree INSIDE the project (for example `.claude/worktrees/x`) is now judged by ITS OWN declaration;** v2.47.0 let the project's declaration authorize it, so declare in the worktree. A malformed `worktreeRoots` now fails the lane guard and the brief rung closed too, and a valid root list stays in force when another field is malformed.
- **Newest models, one source.** `scripts/kit-models.json` holds the current ids, the measured Claude aliases, probe receipts and the retired ids with their replacements. The Codex gate's default is now `gpt-6.2-sol` (read from that file; unreadable ⇒ exit 2; `-m` overrides) and its warm-resume hint names the model and effort used. Both Gemini runners read the same file; the seat is now `Gemini 4 Neon (High)` / `gemini-4-neon-high` at `high` effort. `agents/frontier-consult.md` pins `claude-fable-5-2`, because the `fable` alias lags; `cold-reviewer` keeps `opus`, which resolves to the newest. `core/GATES.md` states the rule: newest per family, prove an id serves, then move every repo together. A kit test fails on any retired id.
- **Three lessons, each where it is read.** `core/MULTI_AGENT.md`: read a check script whole before running it in a primary clone or a checkout you do not hold; `npm ci --ignore-scripts` leaves native modules unbuilt, so `npm rebuild <module>` before trusting that checkset. `skills/closeout/ARCHIVE.md`: `TaskStop` your own background tasks before your session is archived.
- **Not changed.** No `templates/settings.json` or `.codex/hooks.json` entry, so no re-trust is expected. `init` installs the two new scripts (and `kit-models.json` with the gate runners) and never rewrites your `test` script. `doctor-orphans.mjs`, the archive step's other rules, `guard-cross-repo-writes` and the Gemini frozen path's design are unchanged; the frozen path is not revived.
- **Residuals, temp files.** The wrapper cannot move a writer that ignores `TMPDIR`. A process detached from both the wrapper and its child is not tracked. A directory whose marker records no child pid (the wrapper died as it spawned it, or could not rewrite the marker) is never swept; it stays until the OS removes it. A run that removes its own marker leaves its directory, with a warning. The scan is static and line by line: it does not see a child started with an environment built from scratch (it loses `TMPDIR`), a path assembled by concatenation, or code outside the scanned files. The measured before-and-after listing of the temp root is the proof.
- **Residuals, guards.** Shell writes are still not covered; the commit floor binds them. A worktree OUTSIDE every declared root that was moved without `git worktree repair` no longer verifies and reads as outside (the cross-repo guard still denies it unless it sits under `/tmp` or `~/.claude`, which it allows by design). A main checkout whose `.git` is a file (submodule, `--separate-git-dir`) counts only when it is the project's own. Under an unverified directory, paths are classified from the declared root, so a file gated only by a source-directory name deeper inside it passes. When the project config is malformed, the lane guard still covers every checkout and every path under a valid root list; a target outside all of them is left to the cross-repo guard, which denies outside its allowed roots (and denies everything when `worktreeRoots` itself is malformed). The brief rung spends a nonce per checkout ledger, so one sidecar copied into two worktrees authorizes once in each, and it does not admission-check source writes under an unverified directory.

**Adopters**, in one changeset per repo:

1. Byte-copy `scripts/kit-test-tmp.mjs` and `scripts/check-temp-paths.mjs`; with the gate runners, copy `scripts/kit-models.json` together with `codex-gate.sh`, `codex-gate-selftest.sh`, `cold-review-gemini.sh` and `gemini-frozen-gate.mjs` (they stop without it). Copy `hooks/payload-targets.mjs`, `hooks/guard-lane-authoring.mjs`, `hooks/guard-gate-ladder.mjs` and `hooks/guard-brief-rung.mjs` into `.claude/hooks/` and `.codex/hooks/` together. Copy `core/GATES.md`, `core/MULTI_AGENT.md` and `skills/closeout/ARCHIVE.md` where yours are unadapted, else hand-edit. Never `init --force` over local seat files.
2. In `package.json`, RENAME `test` to `test:inner`, so an `&&` chain stays whole inside the wrapper, add `"check:temp-paths": "node scripts/check-temp-paths.mjs"`, and set `test` to this line exactly. Its first half is the canary, which captures the wrapper's status with `|| rc=$?` so an exported `SHELLOPTS=errexit` cannot stop it at the deliberate exit 7; the trailing `--` passes `npm test -- <flags>` through to `test:inner`. `test:inner` runs the temp-path scan FIRST, then your old test command with `exec` on its LAST command, for example `node scripts/check-temp-paths.mjs && exec <old test command>`; Join EVERY step of the old command to the scan with `&&`, never `;`, as in `scan && lint && exec unit`: in `scan && lint; exec unit` a failed scan skips only `lint`, then `unit` runs last and its status is the line's, so a failed scan reads green (executed in the release test); with `&&` throughout a failed scan stops the chain and nothing after it runs. `exec` goes only on a LAST command that is a plain single command. Where the old command is itself a chain, put `exec` before its last command only, because nothing after an `exec` runs and the run would still read green. Never put `exec` before `!` (`! exec node check` turns a check that wrongly passes into a green run: `exec` replaces the shell before the `!` can invert the status), never where an `EXIT` trap or later cleanup must run (a successful `exec` skips it; measured under `/bin/sh` and `dash`: a trap that fails the run gives status 9 without `exec` and 0 with it), never where the command is a shell function, alias or builtin (`exec` runs the external program of that name and skips the function: a `node` function that adds a required check is bypassed, status 7 becomes 0), and never before a loop, `if`, subshell or other compound command (a syntax error, so loud). In those cases leave the last command plain. When the old command starts with assignments, write `VAR=x exec cmd`. Since v2.49.0 both lines carry `exec`, so a SIGTERM sent to the npm pid reaches the wrapper instead of stopping at a shell. A multi-step `test:inner` chain can still orphan earlier steps on a pid-directed SIGTERM.

   ```json
   "test": "rc=0; node scripts/kit-test-tmp.mjs -- node -e \"process.exit(7)\" || rc=$?; test \"$rc\" -eq 7 || { echo \"kit-test-tmp canary FAILED: the wrapper did not pass exit status 7 through\" >&2; exit 1; }; exec node scripts/kit-test-tmp.mjs -- npm run test:inner --",
   ```

   **RENAME `pretest` → `pretest:inner` and `posttest` → `posttest:inner`.** npm would run `pretest` and `posttest` outside the wrapper; the `:inner` ones run around `test:inner`, inside the wrapper, and `npm test -- <flags>` reaches only the test command (measured on npm 11.19.0: PRE, then the command with the flags, then POST, exit 0). Within `test:inner` the flags reach its own last command.
3. Run `npm run check:temp-paths`; fix each hit, or exempt it with a reason.
4. List the temp root before and after one full run; done means no new entry attributable to your repo.
5. From a session whose project dir is the canonical clone, probe a code write into an undeclared worktree, and a brief write into a worktree with no sidecar: both must be blocked.
6. Re-bind each seat file and `core/BINDINGS.md` cell to the current ids in `kit-models.json`, after one probe that each id serves for you.

## What's new in v2.47.0 — closeout archives the finished sessions you started, and the doctor reports (never stops) leftover Codex plugin brokers

A finished thread keeps its Claude process until the session is archived, and a Codex plugin broker outlives its seat; this release adds the archive step, a decision script and a report-only doctor, and forbids the plugin for gate seats.

- **Measured (2026-11-21).** One host reached 36 Claude CLI processes (5.9 GB) and 24 orphaned Codex plugin broker trees (3.2 GB) from finished threads. Root cause: the Claude `openai-codex` plugin starts one `app-server-broker.mjs` per `--cwd`, and its SessionEnd hook tears down only the broker keyed to the SESSION's cwd, so a seat run with `--cwd <packet dir>` is never found. A broker's `SIGTERM` runs its own shutdown and exits 0.
- **`scripts/doctor-orphans.mjs` is REPORT-ONLY, with no exceptions (D-290).** It lists every broker (pid, age, tree RSS, `--cwd`, pid file, an identity-shape check, its **owner** from the broker's environment (`CODEX_COMPANION_SESSION_ID`, read with `ps -wwE` on macOS or `/proc/<pid>/environ` on Linux) and whether that owner looks alive (a live Claude process with `--resume=<owner>`, else a recent transcript), a shared-root hint from `lsof`) and every Claude session process (counted once; the desktop `disclaimer --pgroup` wrapper row is dropped), and flags a **likely leftover**: owner gone and older than `--broker-hours` (default 24). Every run prints, in text and JSON, **Stopping a process is the Owner's call; this tool never does it.** It has no stop or reap mode, prints no stop command, makes no signal call and never touches `pkill`; a stop-shaped flag is a usage error (exit 2). ppid 1 is information only, because the plugin spawns every broker detached. **Why the cut:** three review rounds each found a new hole in a heuristic for "whose live process may the kit kill" (ppid 1, a foreign owner, sessions with no `--resume`, brokers shared per workspace root). The root cause was never the missing killer; it is plugin gate seats, which are now forbidden. The Owner stops a leftover by hand from the report. macOS and Linux (Linux not exercised); another platform reports and exits 0.
- **`scripts/archive-plan.mjs`.** A pure decision script over the host's session list: it archives nothing. The host's archive call also cleans up the worktree, so the guards refuse anything it cannot prove clean and pushed. Nine guards each keep a session: not started by you, you, already archived, an Architect thread (`architect(?!ur)`, so `architect_kit` and `architects` are kept and "architecture docs" is archivable), not asserted done (`--done`), waiting on the Owner (`--waiting`), a PR that is not MERGED or CLOSED, a cwd it cannot verify (missing, relative, `~`, a git dir or bare repo, untracked or uncommitted changes read with `--untracked-files=all`, commits on no remote, assume-unchanged or skip-worktree index flags, a dirty or unpushed submodule), and the cascade, which keeps a session whose side session is unfinished or whose linked worktree (or a side session's) is shared with a session that stays, this session included (`--me-cwd`, which must be an existing directory). `--list-limit` refuses a list that may be cut short (the host's default is 20). Archive mode needs `--owner-yes`, `--me-cwd` and `--list-limit`; without them it is report-only. A session with Remote Control active (or one of its taken-along side sessions) is flagged `needsRemoteControlOff`. Malformed input exits 2 with nothing planned; large output is flushed whole.
- **`skills/closeout/ARCHIVE.md` and `/closeout` § 7.** Closeout ends with the archive step: a PM archives the sessions it started once their work is landed, verified and finished; an Architect archives each PM it started once that PM's chip is closed out, asserting `--done` for each PM and each of its finished side sessions. It lists with `list_sessions {"limit": 200}` (not `linked`, so sessions that share a worktree but are not yours are visible). It acts only when your instructions carry the Owner's standing yes (an adopter's Owner must grant it); without it the step reports what it would archive. The doctor's report goes in the receipt and its likely leftovers go to the Owner under the divider as an item to decide, with no command to run. **If the host refuses because a Remote Control client is attached, turning Remote Control off for that session is part of the archive only where the Owner's standing yes says so; then one retry, otherwise the session is kept and reported "needs Remote Control off".** The Codex lane and a host without session tools report only. `ARCHIVE-READY` is receipt-only until that yes exists.
- **Codex gate seats run ONLY through `scripts/codex-gate.sh`; the Claude plugin is never used for a gate seat.** `core/GATES.md` § Codex seats and brokers states the doctrine and the leak; `core/REVIEW.md` (net -60 bytes), the BINDINGS template and the Codex seat template point at it. There is no "plugin seat stops its own broker" rule and no kit stop command.
- **The push-effect sentences follow your Deploy line (D-264, D-279).** `core/MULTI_AGENT.md` item 6 and `core/OPERATE.md` said every push auto-deploys; for a publish-only repo that was false. Both now say a push has the effect the BINDINGS Deploy line names, in some repos an auto-deploy. The rule that every push needs a fresh Owner GO is unchanged.
- **Not changed.** No hook, no `templates/settings.json` and no `.codex/hooks.json` entry, so no adopter re-trusts. The only `bin/init.mjs` change is that it now installs the two new scripts.
- **Residuals.** The archive tool's cascade (it also archives a session's side sessions and cleans its worktree) was observed on the host, not read from source, which is why the plan keeps a parent whose side session is unfinished. Ignored files are not checked; a branch squash-merged and then pruned reads as unpushed and stays kept (it fails safe). The doctor's owner and shared-root readings are hints: the environment is readable only for processes you own, a broker whose pid file the plugin deleted fails the shape check, and a `--pid-file` path with a space or a `--cwd` named like ` --pid-file ` is not recognised. Linux was not exercised.

**Adopters.** Byte-copy `scripts/doctor-orphans.mjs`, `scripts/archive-plan.mjs`, `skills/closeout/SKILL.md`, `skills/closeout/ARCHIVE.md`, `core/MULTI_AGENT.md` and `core/GATES.md` (and `core/OPERATE.md` and `core/REVIEW.md` where yours are unadapted); hand-edit any adapted copy of those, plus your rendered BINDINGS Codex line. `init --force` now installs the two scripts; an existing adopter can also byte-copy them. Grant the Owner's standing yes in your instructions for the archive to act; until then it reports. No settings change and no re-trust expected.

## What's new in v2.46.0 — every stop ends with the Owner divider, checked by the two Stop sensors

The Owner reads only what is below the divider in an agent's last message, so a final message without one is now nudged once.

- **New rule 10 in `core/OWNER_COMMS.md`.** Every stop (done, blocked, waiting, asking) ends with the one-line divider `*******INFORMATION FOR <OWNER>********` (7 asterisks, the name in capitals, 8 asterisks), then four headings: Status, What happened, What you need to know (everything that still matters, repeated in full, never "as I said above") and What I need from you (asks numbered across the section, each on its own bold rule-8 label, options lettered; or **Nothing needed from you.**). Rule 1 still leads with the answer, and rule 8's labeled asks now sit numbered in that section.
- **Claude lane.** `hooks/guard-owner-comms.mjs` blocks once when a main-session final message has no divider (exported `hasOwnerDivider` and `dividerReason`). It checks presence only, reads the payload's `last_assistant_message`, and runs only on `hook_event_name:"Stop"` with no `agent_id` and an explicit `stop_hook_active:false`. It never keys on `agent_type`: a session started with `--agent` sends it without an `agent_id`.
- **Codex lane.** `hooks/sensor-stop-notice.mjs` gains the same check as its fourth, loading the predicate and the Owner's name from the sibling file (a missing sibling skips only that check). It runs only for the `vscode` (Codex Desktop) and `cli` (the TUI) sources, never for headless `codex exec` seats, `mcp` or an unknown source, Claude's codex plugin, a rollout with no `session_meta` or a non-`user` `thread_source`. It finds the Owner contract at the project root (`--project-dir`, then `CLAUDE_PROJECT_DIR`, then the payload `cwd`), so a session started in a subdirectory is still checked. Its "ask stays last" trigger (c) now accepts numbered asks and applies only to a final with no divider (the Owner's own, once a contract loads).
- **Measured.** Claude Code 2.1.312's `Stop` payload carries `last_assistant_message` and, for a main session, no `agent_id`; the first rollout line of 129 Codex sessions is a `session_meta` whose `originator`, `source` and `thread_source` separate seats from the Owner's sessions (receipt in the sensor's header).
- **No repeats (D-267).** Rule 8's "every later final response ends with that exact action" clause is replaced: when nothing changed for the Owner since your last message, the section is the divider and one line, **No change since my last message.**; an open ask is re-listed only when something changed or it is new. `skills/orchestrate/SKILL.md` line "and is re-listed only when something changed (rule 8)" follows. In the Codex sensor trigger (c) now applies only to a final with no divider (a final with one is governed by rule 10), its region logic is removed, and when (d) blocks in the same stop (c)'s reason is dropped; (a) and (b) still combine with (d). The doctrine and tests that pinned the old clause moved with it.
- **The one-line form is canonical.** The sensor also still accepts the earlier two-line form (an asterisks-only line, then `INFORMATION FOR <OWNER>`) in v2.46.0 only, so sessions already using it are not bounced; it will be dropped in a later release. Star counts are ignored but stars are required on both sides, and the name must be the Owner's.
- **No new hook, no registration change.** `templates/settings.json` and the `.codex/hooks.json` entry are byte-identical, so no adopter re-trusts. `WORKFLOW_KIT_OWNER_DIVIDER="false"` turns the divider check off in both lanes.
- **Residuals.** In a headless `claude -p` run in an adopter the follow-up becomes the printed result; a stop while background agents run is a stop and gets one nudge; the Codex subagent `session_meta` shape is unobserved.

**Adopters.** Byte-copy `hooks/guard-owner-comms.mjs` and `hooks/sensor-stop-notice.mjs` into BOTH `.claude/hooks/` and `.codex/hooks/` (byte-identical). Byte-copy `skills/orchestrate/SKILL.md`. Hand-edit rule 10, the rule-8 no-repeat clause and sentences, and the header note into your own `core/OWNER_COMMS.md` (a per-repo `[G]` file). No settings or `hooks.json` change and no re-trust expected; confirm with `node scripts/check-codex-hooks-armed.mjs`.

## What's new in v2.45.0 — the Gemini review stops claiming a prior review and drops prior verdicts from its frozen tree

Three fixes to what a Gemini seat is told and can read, plus one new `kit.config.json` key.

- **No false "already folded" premise.** `scripts/cold-review-gemini.sh` `--design` told the seat that same-family reviewers "have ALREADY reviewed this and folded the fixes" even when no `--folded` was given, so the free pass was primed to believe the design was vetted. Without `--folded` the prompt now says the seat is the first, independent review and the payload carries no FOLDED section; with `--folded` the wording is byte-identical to v2.44.2. The code, slice, finalize and frozen modes, `scripts/codex-gate.sh` and `scripts/gemini-frozen-gate.mjs` never claimed a prior review.
- **Prior verdicts are dropped from the frozen review tree.** The runner used to keep the base-tree `docs/journal/gemini_review_log.md` and every tracked review record in the worktree a tool-capable seat reads. It now removes the Gemini log and every path matching the new adopter-declared `reviewRecordPaths` in `.claude/kit.config.json`: an array of `{ "glob": "<git pathspec glob>", "reason": "<why>" }`, `reason` mandatory. Globs are case-sensitive git `:(glob)` pathspecs from the repo root (`*` stays inside one path segment, `**` crosses them, a bare directory matches beneath it); one that is absolute, starts with `./` or `:`, or holds a `..` segment is refused. A missing file or key is an empty list; a symlinked or unreadable file, bad JSON, a non-object, or a malformed entry aborts the frozen run (fail closed). One rule covers the Gemini log and every declared record: a match is DROPPED when it is untracked, newly added, unchanged, deleted or renamed away, a symlink on either side, or a pure insertion (at the top, middle or end, in a text, binary or NUL file alike), and KEPT only when both sides are regular files and the change deletes or edits at least one existing base line. Whole-file CRLF-to-LF (or LF-to-CRLF) conversion counts as an edit, so that record is KEPT. A record moved OUT of the declared glob shows in full as a new file, so declare archive locations too. The bound `--folded` input is exempt, because it is the sanctioned prior-review channel. Dropped records (including ones the change deleted) are also excluded from the code-mode diff and the slice validator so a deletion hunk cannot leak them. This narrows what a seat can read and is still not certification: git history stays reachable and `pre-loaded` remains a log (`core/REVIEW.md` § Cold review). The frozen worktree shares the caller's `.git`, so `git show HEAD^:<record>` still reads a dropped record. Residuals: the Codex runner (`scripts/codex-gate.sh`) reads the live repo and does not yet exclude review records, and an absolute symlink at a non-matching path can still reach a live record (frozen-tree escape); both belong to successor KIT-CODEX-FROZEN-TREE.
- **The identity check reads the stored URL.** `git remote get-url origin` prints the `url.<base>.insteadOf`-rewritten form, so a global SSH-to-HTTPS rewrite made the check disagree with the entry stub. `skills/boot`, `skills/closeout`, `templates/AGENTS.md.tmpl`, `templates/BINDINGS.md.tmpl` and `templates/CLAUDE.md.tmpl` now run `git config --get remote.origin.url`. The global rewrite is untouched.

**Adopters.** Byte-copy `scripts/cold-review-gemini.sh`, `scripts/gemini-gate-slices.mjs`, `core/REVIEW.md` and the two skills. Hand-edit the adopted `CLAUDE.md`, `AGENTS.md` and `BINDINGS.md` copies and the ID card (they are rendered from the templates), and declare your own `reviewRecordPaths` (for example your `docs/chips/*-verdicts.md` records) in `.claude/kit.config.json`. `init` does not write the key.

## What's new in v2.44.2 — the Gemini cross-family seat moves to Gemini 3.8 Flash (High)

Antigravity retired Gemini 3.1 Pro, so `agy` rejected the old model name and every Gemini seat failed; `scripts/cold-review-gemini.sh` and `scripts/gemini-frozen-gate.mjs` now bind `Gemini 3.8 Flash (High)` / `gemini-3.8-flash-high` at `high` effort, and `core/GATES.md` names the new model, and the inline review message now forbids tool calls because Gemini 3.8 Flash calls tools. Adopters byte-copy those two scripts and `core/GATES.md`.

## What's new in v2.44.1 — the two seat definitions point at REVIEW for HARM and NOTE

`agents/cold-reviewer.md` and `templates/codex-cold-reviewer.toml.tmpl` copied only part of the HARM definition ("a reachable failure"), so a seat reading just its own definition could label an unproven mitigation a NOTE and return GO; both now say a finding is HARM or a NOTE exactly as `core/REVIEW.md` § Cold review defines them, and the Codex template tells the seat to read that section before judging. Adopters byte-copy those two files; no other file, controller or runner changed.

## What's new in v2.44.0 — findings-only seats, a lighter standard T2, and no seat for a byte-copy port

Prose, one printed string and tests. No controller code, no runner and no verdict schema changed, and there is no new tier label (the tier enums in the hooks and the controller are untouched).

- **Findings-only seats.** `core/REVIEW.md` § Cold review: a seat returns findings or `NO FINDINGS`, each HARM or a NOTE. HARM is a concrete reachable failure (the inputs and state the system actually produces, what breaks, file:line); anything else is a NOTE, and so is a finding that needs an input the system cannot produce; an unproven mitigation or backstop claim is a HARM, naming the check that would prove it. The verdict line stays, because the runners read it as proof the seat judged, but it is mechanical: `NO-GO` iff at least one HARM finding, and a NO-GO naming no HARM reads as GO plus notes. Only a CONFIRMED (PM-accepted) HARM stops work or opens a round. `agents/cold-reviewer.md` and `templates/codex-cold-reviewer.toml.tmpl` carry the same rule; their output specs (the verdict set, severity-ranked findings) are unchanged.
- **Lighter standard T2.** `core/WORKFLOW.md` § Steer: T2 is pre-flight, a pre-code contract lens for new design only (not fixes or ports), two cold seats from different families (one the free adversary), then the Owner push-GO. An action flag (irreversible, money/ledger, auth/credential) or Principal-declared stakes ADDS the old depth: at least two angles plus the free adversary, a REQUIRED cross-family lens, the external gate and frontier · xhigh. A second round needs a harm-passing finding, as before. The sentence that called cutting seats the misreading of RULE #1 is gone from `core/WORKFLOW.md` and `core/FOUNDATIONS.md` (Owner ruling), and `core/REVIEW.md` § Decorrelation now says weight scales UP with stakes and flags while a tier's floor never drops. Where the repair controller is on, its 4-12 seat roster floor still applies (a clause, no code). Historical T3 is unchanged. The same ladder is restated in `core/REVIEW.md`, `core/README.md`, `core/GATES.md` and the gate-ladder sensor's printed T2 line (`hooks/guard-gate-ladder.mjs`); `tests/gate-ladder-t2-string.test.mjs` pins the sensor to the WORKFLOW row.
- **Ports need no seat.** `core/REVIEW.md`: byte-copying kit text or hook blobs already gated at the kit owes no seat. The proof is blob identity, the target's free rungs and the Principal's read of the diff. A hand-adapted sentence in a target gets one cold seat (T1), unless it is gate machinery (`core/WORKFLOW.md` core-document rule).
- **Not changed.** `hooks/repair-dispatch-state.mjs`, `scripts/record-repair-event.mjs`, `scripts/confirm-repair-brief.mjs`, `bin/init.mjs` and `scripts/codex-gate.sh` keep their v2.43.0 blobs; the controller's roster floor, the runner verdict contract, adopter files and time budgets are untouched.
- **Budgets held, not raised, by trimming.** `core/WORKFLOW.md` 25597 B to 25552 B (cap 25600): cut the Step 0 clause "repairs generate repairs at near the rate the original code did" (kept in `core/FOUNDATIONS.md` RULE #1), the sentence "The failure mode of most changes in a working repo is loud and cheap to undo; insurance above the price of the loss" (the entry doors carry the rule), and "the code-stage lens still fires per the tier row" (no longer true for an unflagged T2). `core/REVIEW.md` 24575 B to 25560 B (cap 25600): cut "prior rounds went well is not a reason to under-run the mandate" (kept in WORKFLOW § Gate, "Prior rounds are never a reason to run a lighter one") and "an adversarial panel that never runs out of findings buys refutations, not safety" (kept in WORKFLOW, "an adversarial reviewer never runs out of findings"), "and a seat left to excavate the change spends its round re-deriving what could have been handed over" (the same paragraph keeps "a reviewer holds no shell" and "the packet MUST carry every new or changed file in full"), and "and contradicts this section's own mandate to verify everything against the source" (the Cold review mandate says it). `agents/cold-reviewer.md` stays within 500 words by cutting its pre-loaded-field closing sentence (kept as "Report a LOG, not a certification"). The SKILL stays at 1400 words or fewer and CHIP_BRIEF under 1000.
- **Cross-family lens at unflagged T2.** `core/REVIEW.md` § Cross-family lens no longer says the lens is "skipped cleanly when unavailable" at unflagged T2: it is the second seat, and with no other family available the availability route records same-family-only.
- **New tests.** `tests/release-v2440-docs.test.mjs` pins the new anchors and the absence of the removed sentence; the old pins in `tests/gating-doctrine.test.mjs`, `tests/release-v2340-docs.test.mjs` and `tests/gate-ladder-t2-string.test.mjs` moved with their phrases.
- **Upgrading.** Re-run `init --force`. The sensor's registered command is unchanged, so `init` adds no new `.codex/hooks.json` entry; Codex keys hook trust to the `.codex/hooks.json` entry, not the script bytes (a script-only refresh stayed ARMED in the v2.43.0 rollout), so no re-approval is expected; run `node scripts/check-codex-hooks-armed.mjs` to confirm. An adopter with its own copies of the T2 row, `agents/cold-reviewer.md` or the Codex reviewer template takes them in the rollout, not here.

## What's new in v2.43.0 — the repair-round controller is opt-in

One guard branch and conditional prose. The repair-round controller (the ledger, the worker-receipt check on source writes, the repair-dispatch rules) is now **off by default**: on automatically where a repair ledger exists, off otherwise, and an explicit `repairController` in `.claude/kit.config.json` wins.

- **Switch.** `repairController` is a boolean. Any non-boolean value is MALFORMED and fails closed exactly like a bad `briefPathDirs`: the controller stays ON and a markdown write is denied until the file is fixed.
- **Absent key.** The guard checks the Git-common ledger `<git-common-dir>/workflow-kit/repair-events-v1.jsonl` with `lstat` only, never reading or creating it. A non-empty file, a symlink, a non-regular file, any other `lstat` error or an unresolvable Git common dir keeps the controller ON exactly as at base; a missing or empty regular file means OFF. So an upgrade that landed the new hook but not a key (a refused `init --force`, a byte-copy port) never silently drops enforcement.
- **Explicit value.** `true` is ON, `false` is OFF even beside a ledger.
- **Off repos.** `hooks/guard-brief-rung.mjs` reads no repair ledger, admission-checks no source write, and evaluates every dispatch against an empty history, so the controller cannot cause a deny or a notice there. Every other check is unchanged: brief freshness, sidecar, session binding, rung already spent, and the malformed-config deny. A brief whose sidecar declares `dispatch_kind: "repair"` is still refused (an off repo has no ledger to bind), and the refusal names the switch.
- **On repos.** Behave byte-for-byte as in v2.42.0. `hooks/repair-dispatch-state.mjs`, `scripts/record-repair-event.mjs`, `scripts/confirm-repair-brief.mjs` and `bin/init.mjs` are untouched; `init` writes no key.
- **Docs.** `core/WORKFLOW.md`, `skills/orchestrate/CHIP_BRIEF.md` § 5, the `/orchestrate` SKILL, `PORTABILITY.md`, the `BINDINGS` template and this README say the controller is conditional where a statement would otherwise be false. Budgets held, not raised: `core/WORKFLOW.md` is at its 25600 B cap (the sentence "Non-blocking adjacents route as FOLLOW-UP." was cut; the SKILL still routes green non-blockers to successors), the SKILL stays at 1400 words and CHIP_BRIEF under 1000, by trimming.
- **New tests.** `tests/release-v2430-docs.test.mjs`, plus the opt-in cases in `tests/brief-rung.test.mjs`.
- **Upgrading.** Re-run `init --force`. A repo that already has a repair ledger stays on automatically; any other repo is now off and needs nothing. To force it on or off, set `"repairController"` in `.claude/kit.config.json`; `init --force` drops `repairController` (it warns), so re-add an explicit value afterwards. No `.codex/hooks.json` entry changes.

## What's new in v2.42.0 — a gating budget is precommitted; a bare closing label no longer counts at the Stop sensor

Prose, templates and one sensor change. The Stop sensor's registered command is unchanged, so `init` adds no new `.codex/hooks.json` entry; whether Codex keys hook trust to the entry or to the file bytes was not tested here, so after `init --force` run `node scripts/check-codex-hooks-armed.mjs` (it checks `apply_patch` only) and re-approve hooks if Codex prompts "Hooks need review".

- **Gating budget.** `skills/orchestrate/CHIP_BRIEF.md` § 5 (twinned in the `AGENTS.md` and `CLAUDE.md` templates): the brief precommits seats, maximum rounds and the STAKES (what a wrong ship costs; whether it touches live or irreversible state), and stakes size the budget above the tier floor, never below. Past 2× the planned rounds or seat-runs, whichever comes first, the PM stops and the Principal decides, never another repair round, answering in order and recording each answer: RULE #1, root cause, KISS, Zoom Out (finish, reset, simplify, split, or take it to the Owner as DECISION NEEDED).
- **No scheduled check-ins.** One sentence in the same places: speak when something changes. `core/OWNER_COMMS.md` rule 8 is unchanged and still governs a heartbeat turn that arrives anyway.
- **Budgets held.** The `/orchestrate` SKILL is unchanged (0 words added). `CHIP_BRIEF.md` stays within its 1000-word budget by trimming, not raising: the "Short used to mean" sentence, two rationale clauses in § 1 and § 2, and the wording of "Three failures worth designing against" (all three ideas kept). The rendered `AGENTS.md` does not grow: duplicated multi-writer wording that `core/MULTI_AGENT.md` already carries was shortened to make room.
- **Stop sensor (NB-K2).** `hooks/sensor-stop-notice.mjs`, trigger (c): the final must END with a rule-8 label that carries text, so a bare `**ACTION NEEDED:**` line no longer counts. A relayed Owner answer is not recognised (NB-K2(ii) is deferred until a Codex relay rollout is observed): only an Owner message answers an ask, and a delegation from any thread leaves it open. Trigger (b) is unchanged. Both hook trees stay byte-identical.
- **Entry templates (NB-K5).** `AGENTS.md` and `CLAUDE.md` no longer call every Stop sensor Claude-only: `sensor-stop-notice` is registered on Codex `Stop`.
- **Generic STATE wording, and a fallback (NB-K6, NB-K8).** `core/README.md` no longer names one adopter's `docs/PIL_ARCHITECTURE.md` or `docs/open_work_current_state.md`; it points at the repo's own files that `BINDINGS.md` names (its Canonical docs section has a STATE slot for them). A repo with no snapshot block records a directive in its STATE head, and with no idle backstop the `STOP:` notice is the only signal that a PM stopped. The snapshot never records gate, GO or merge status as current fact: git and the PR are the source. PORTABILITY's origin-names limit no longer lists `core/README.md`.
- **New tests.** The extended `tests/stop-notice.test.mjs`, and `tests/release-v2420-docs.test.mjs`.
- **Upgrading.** Re-run `init --force`; `AGENTS.md` and `CLAUDE.md` are generated per-repo, so an adopter with customized copies hand-edits the new "Gating budget and check-ins" section and the Stop-sensor sentence.

## What's new in v2.41.0 — a kit gap is reported, never waited on

Prose, one sensor regex and one shipped selftest script. The Stop sensor's registered command is unchanged, so `init` adds no new `.codex/hooks.json` entry; whether Codex keys hook trust to the entry or to the file bytes was not tested here, so after `init --force` run `node scripts/check-codex-hooks-armed.mjs` (it checks `apply_patch` only) and re-approve hooks if Codex prompts "Hooks need review".

- **`**KIT GAP-ACTION NEEDED:**` label.** `core/OWNER_COMMS.md` rule 8 lists it: a defect or missing route in the installed workflow kit; the line names the gap, its evidence path and the project action it holds, if any, and the Owner forwards it to the Workflow-Kit Architect. It counts as an outstanding Owner action under the "ENDS every final response" paragraph.
- **A kit gap is never a project dependency.** `skills/architect-build/ROUTING.md` § Authority: report it once under that label; never design, build or co-design the kit fix inside a project chip or with a kit thread; the project continues covered work, holds only the blocked action, or proceeds under an Owner-owned recorded exception. The `/orchestrate` SKILL is unchanged (0 words added).
- **Owner replacement-design route.** `core/WORKFLOW.md`, at the reserved-paths sentence: without typed parent records only an Owner-recorded replacement reworks those paths, as a FRESH program disclosing the parent in the current-state snapshot, the brief and every commit body, fabricating, reconstructing or backfilling no record; a typed parent keeps the Owner-child route. Doctrine only: no controller or guard code changed. WORKFLOW sits 34 bytes under its 25600 B method cap, so three restatements of the push-GO rule (in the "Pushing is a separate axis", core-document and "Shipping" paragraphs, L65, L67 and L107) and the clause "; the parent stays terminal" (L97; L101 still says it) were removed to make room: each idea survives elsewhere in the file and no rule changed.
- **Stop sensor.** `hooks/sensor-stop-notice.mjs` counts `KIT GAP-ACTION NEEDED` as a rule-8 label (a final that carries or ends with it satisfies the triggers) and the forced reply names it. Both hook trees stay byte-identical.
- **`--selftest` now exists.** The wrapper exec'd a `scripts/codex-gate-selftest.sh` the kit never shipped before v2.41.0, so `--selftest` was dead; it ships now and pins the verdict contract (`init --with-gate-runners` installs it). Adopters' existing `scripts/codex-gate.sh` copies have the same dead `--selftest`; re-run `init --force --with-gate-runners` to get the script.
- **New tests.** The extended `tests/stop-notice.test.mjs`, and `tests/release-v2410-docs.test.mjs`.
- **Upgrading.** Re-run `init --force` (add `--with-gate-runners` if you use the runners). An adopter hand-edits rule 8 of their existing `core/OWNER_COMMS.md` (a per-repo file) and ROUTING's Authority section if they keep a customized copy.

## What's new in v2.40.0 — no silent PM stop: directives are recorded before they are sent

**Codex re-trust owed.** `init` registers a new `.codex/hooks.json` entry (a `Stop` hook), and Codex keys hook trust to each entry, so every adopter that takes it re-approves hooks once: run `codex` in the repo interactively, answer "Hooks need review" with "Trust all and continue", then `node scripts/check-codex-hooks-armed.mjs` (that probe checks `apply_patch` only, so ARMED does not prove the new entry is trusted). Until then Codex skips the Stop hook silently (FM-40). The Claude lane is unchanged.

- **Record before send.** `core/README.md` § STATE: a directive that changes a PM's task or sets or lifts a pause is written into the current-state snapshot BEFORE it is sent, and a receiver whose sender could not write it records it first. Measured reason: compaction keeps the Owner's own messages but can drop peer- or tool-delivered ones. `skills/architect-build/ROUTING.md` points at it.
- **No silent stop.** `skills/orchestrate/SKILL.md`: a PM ending a turn with work owed sends its Architect `STOP:` + reason + next action + who must act, and puts any Owner ask in its final message under a rule-8 label, never only in an async question tool. An Owner pause gets one notice, then quiet. The Claude-lane backstop is the Architect's one-shot idle subscription.
- **The outstanding Owner action stays last.** `core/OWNER_COMMS.md` rule 8 (and one clause in the SKILL): while Owner input is outstanding, every later final response ends with that exact action under its bold label, never a vague "blocker remains" pointer; a status or heartbeat turn with nothing new stays silent where the host allows it.
- **Standing review authorization, and who an ask goes to.** `core/REVIEW.md` § External gate: a routine delegated review decision goes to the Architect; only an unresolved reserved decision, or a host restriction only the Owner can clear, reaches the Owner, once per program, in standing scoped form, recorded in the snapshot. That a host reviewer honours a standing answer for later candidates is assumed, not observed; the first rollout should observe it.
- **Codex Stop sensor.** `hooks/sensor-stop-notice.mjs`, registered on Codex `Stop` by `init` exactly once (`init --force` never duplicates it). It reads the transcript at the stop and blocks ONCE per turn (`stop_hook_active` ⇒ allow; no state kept; every bad input is allowed) when: a `codex_delegation` arrived in this turn (earlier turns, and Owner-initiated turns with no delegation in them, never count) and this turn sent its thread no `send_message_to_thread` — a delegation whose input opens with `STOP:` or `STATUS:` is a notice and owes no reply (`CONSULT:`, `RULING NEEDED:` and directives do); or this turn made a `request_user_input_async` ask that no later Owner message answers and the final message carries no rule-8 label anywhere (this trigger accepts a label anywhere in the final; the next requires it to END); or an earlier labeled Owner ask is still unanswered and the final message does not END with a rule-8 label. The block reason names the thread and asks for `STOP:` + reason + next action + who must act, with the Owner ask under a rule-8 label last. Shapes were observed in real rollouts and a probe on codex-cli 0.159.2 (`docs/journal/2026-09-30-codex-stop-probe-receipt.md`); the Owner-ended-final-close exemption and the heartbeat shape were not observed, so neither is coded (`PORTABILITY.md` § Codex lane). Whether Stop fires for a subagent, and any `agent_id`/`agent_type` on a Stop payload, are also unobserved: the subagent exemption is a guess that fails open, and block-once bounds it. A payload without an explicit `stop_hook_active:false` is allowed. Owed in the MRR rollout: the heartbeat acceptance test (post an approval ask, let a heartbeat or status turn pass unanswered, verify the latest visible final still ends with the Owner action). `tests/stop-notice.test.mjs` covers allow-on-garbage, block-once, no-loop and each trigger both ways.
- **Corrected claim.** v2.37.1 below said Codex sends no Stop payload; the probe observed one (see the corrected bullet there).
- **New test.** `tests/release-v2400-docs.test.mjs` pins each phrase and this note; the SKILL stays within its word budget.
- **Upgrading.** Re-run `init --force` and re-trust the hooks as above; an adopter hand-edits rule 8 of their existing `core/OWNER_COMMS.md` (a per-repo file; D-106).

## What's new in v2.39.2 — ACTION NEEDED joins the Owner labels; briefs land with plain commands

Prose plus tests: no hook, script, config or controller changed, so no Codex re-trust.

- **`**ACTION NEEDED:**` label.** `core/OWNER_COMMS.md` rule 8 now lists it beside `QUESTION`, `RECOMMENDATION` and `DECISION NEEDED` for a step only the Owner can perform, and says an ask never ends as an unlabeled trailing question.
- **Landing commands.** `CHIP_BRIEF` § 5 tells every brief to run each push, PR-create and merge as one plain command per call, so host allow rules can match it.
- **New test.** `tests/release-v2392-docs.test.mjs` pins both phrases and this note.
- **Upgrading.** Re-run `init --force`; `OWNER_COMMS` is a per-repo file, so an adopter hand-edits rule 8.

## What's new in v2.39.1 — installed text cites only paths an adopter has

Prose plus one test: no hook, script, config or controller changed, so no Codex re-trust.

- **Dead paths fixed.** The CLAUDE template now points at `.agents/skills/orchestrate/SKILL.md`; the orchestrate and architect-build skills cite the installed `.claude/hooks/sensor-context-pressure.mjs`, and `scripts/check-codex-hooks-armed.mjs`; the sweep skill says `scripts/sweep.mjs` lives in the workflow-kit repository and `init` does not install it.
- **Claude `/thread-restart`** now refreshes the current-state snapshot block first, like the Codex copy, so the AGENTS pointer at it is true.
- **New test.** `tests/installed-citations.test.mjs` runs a hermetic `init` and checks every backticked path in the rendered `AGENTS.md`, `CLAUDE.md`, `/thread-restart` and installed skills resolves, or matches a deny entry with a reason. `core/` is out of its scan, declared in the test.
- **Upgrading.** Re-run `init --force`.

## What's new in v2.39.0 — a fresh or compacted Codex thread finds its task from one block

Prose only: no hook, script, config or controller changed, so no Codex re-trust.

- **One snapshot block, both lanes.** `core/README.md` § STATE defines the top block of the current-state head once: objective and scope, identities, task/checkout/branch/candidate SHA, verified work with evidence, remaining work and blocker, next actor and exact next action, a pointer to the Owner-reserved list, last-verified date. Superseded instructions move to `docs/journal/`; updating the block never erases evidence, approvals, failures or review history. `/closeout` § 6 refreshes it.
- **Codex restart rule.** `templates/AGENTS.md.tmpl` gains a `## Thread restart` section, the twin of the CLAUDE one: after any auto-compaction re-read the snapshot and the governing procedure; `/thread-restart` at every chip landing and when the thread returns to obsolete work after a correction; never interrupt an active write, test or review; no token-count trigger, because Codex has no sensor. The shared `AGENTS.md` fallback pointer (`commands/agents-pointer.md`) is trimmed to keep the entry under its 8 KiB cap. The Codex `/thread-restart` prompt now refreshes the snapshot block first. The "out of scope until measured" sentence is retired from the three Claude homes and replaced by a pointer to the twin.
- **Measured, not shipped: `compact_prompt`.** On codex-cli 0.158.0-alpha.2.1 (gpt-6-astra) the key is accepted (`--strict-config` clean), but auto-compaction is server-side and its summary is opaque (`encrypted_content` only). A model asked to print a marker demanded by `compact_prompt` after three compactions reported none — identically to the run without the key and to a CLI-level override. The project layer also did not honor `model_auto_compact_token_limit`. So `codex/config.toml` is unchanged; the re-read rests on the AGENTS rule. PreCompact/PostCompact hook events exist in the binary and are banked, not built.
- **Upgrading.** Re-run `init --force` (or copy the `## Thread restart` section into `AGENTS.md`).

## What's new in v2.38.0 — the thread-restart practice is written into the kit

Prose only: no hook, script or controller changed, so no Codex re-trust.

- **The rule.** At EVERY chip landing the PM and the Architect each write a pointer-style restart digest via `/thread-restart` and stop; the Owner gets a one-line seed, "Read <digest> and continue". Mid-chip the v2.37.1 context banners govern (~50% restart at the next safe breakpoint, ~70% stop and restart). Each landing digest records the finished chip's token totals (`node scripts/token-report.mjs --by session`) and this session's own boot cost — the `context_now` of its first row in `.claude/metrics/tokens.jsonl` (the first row with this session's `session_id`). A Builder near ~70% gets a fresh session and lane file, not more briefs.
- **Where it lives.** `skills/orchestrate/SKILL.md` (PM, clauses 1-4), `skills/architect-build/SKILL.md` (clauses 1-2) and `templates/CLAUDE.md.tmpl` (summary and pointer, so `init` and upgrades carry it). Claude lane only; the Codex lane's self-compacting ~254k window is out of scope until measured (superseded in v2.39.0).
- **Evidence.** NexusBot, 2026-09-29: the Orchestrator's prompt tokens per call fell from ~415k to ~194k and peak context from ~692k to ~273k once it restarted at landings.
- **Upgrading.** Re-run `init --force` to refresh the template, or copy the three sections by hand.

## What's new in v2.37.1 — the context alert is louder and enforced

- **Two levels, each once per session.** The context-pressure sensor fires at 50% and again at 70% of the window (`WORKFLOW_KIT_CONTEXT_THRESHOLD_PCT` and `WORKFLOW_KIT_CONTEXT_HARD_PCT` override them); the old 10%-step reminders are gone. At 50% the first line is `**CONTEXT WINDOW WARNING — ~N%: restart this thread at the next natural breakpoint (push / chip end)**`. At 70% it is `**CONTEXT WINDOW — HARD STOP ~N%: write the restart digest now and restart before further work**`. Each carries the instruction to put that line VERBATIM as the FIRST line of the next message to the Owner. A session that jumps straight past 70% gets only the 70% level, and 50 counts as done. (v2.52.0 adds absolute token lines and resets the levels at each compaction: see that release's note.)
- **Three triggers.** Write/Edit `PreToolUse`, `UserPromptSubmit` (once per Owner turn, any thread) and `Stop`. One per-session state file is shared by all of them.
- **Stop enforcement.** If a level has fired and the final message's first line is not that level's banner (exact match after trimming, read from the Stop payload's `last_assistant_message`, not the transcript), the Stop hook blocks — once per level, never when `stop_hook_active` is true — with a reason telling the model to lead with the banner. It fails open on any error and marks the level surfaced once the banner is seen.
- **Claude lane only.** This sensor is not registered in the Codex lane. (Corrected in v2.40.0: this bullet first said Codex sends no Stop payload. It does — the 2026-09-30 probe on codex-cli 0.159.2 observed the keys `session_id`, `turn_id`, `transcript_path`, `cwd`, `hook_event_name`, `model`, `permission_mode`, `stop_hook_active`, `last_assistant_message`; `decision:"block"` continues the turn; the continuation's Stop has `stop_hook_active:true`; trust is per `hooks.json` entry and an untrusted hook is skipped silently.) No `.codex/hooks.json` entry changed in v2.37.1, so **no re-trust** then. The controller, the recorder and `guard-brief-rung.mjs` are unchanged.
- **Upgrading.** `init --force` adds the `UserPromptSubmit` group and the Stop registration exactly once and never duplicates them or the existing `PreToolUse` group. Without `init`, copy `hooks/sensor-context-pressure.mjs` into `.claude/hooks/` and merge this into `.claude/settings.json` (add the `Stop` entry INTO your existing `Stop` group's `hooks` list; create a new `Stop` group only if you have none — `init --force` dedupes only within the first matcher-less group, so a hand-made second group would get a duplicate):

```json
{
  "hooks": {
    "UserPromptSubmit": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/sensor-context-pressure.mjs\"",
            "timeout": 10,
            "statusMessage": "Reading this session's context size\u2026"
          }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/sensor-context-pressure.mjs\"",
            "timeout": 10,
            "statusMessage": "Checking the context-window banner\u2026"
          }
        ]
      }
    ]
  }
}
```

## What's new in v2.37.0 — the Architect-to-PM send screens are removed

- **A removal.** No hook stands between an Architect and its PM any more. `hooks/guard-brief-rung.mjs`
  no longer screens Claude's `SendMessage`, the desktop app's forwarded
  `mcp__ccd_session_mgmt__send_message`, or the Codex app's `mcp__codex_app__send_message_to_thread`:
  all three pass untouched. The decision screen, the `ARCHITECT_STATUS_V1` marker and the
  `architect-direction` dispatch kind are gone. Brief writes and worker `…send_message` dispatches
  owe the same receipt as before.
- **No Codex re-trust.** No `.codex/hooks.json` entry changed (the guard stays registered and simply
  allows), so nothing needs re-approving in an interactive Codex session. The Claude template drops
  its `SendMessage` matcher; an already-installed one is harmless (the script allows).
- **The `pairedPm*` keys are retired.** `pairedPmThreadId`, `pairedPmClaudeTarget` and
  `pairedPmClaudeName` in `.claude/kit.config.json` are tolerated and ignored, never a
  malformed-config deny. `init` still accepts `--paired-pm-thread-id`, `--paired-pm-claude-target` and
  `--paired-pm-claude-name` (a warning, no effect), and no longer writes them; a `--force` rewrite
  notes any such key it drops.
- **Owner reservations, written down.** `skills/architect-build/ROUTING.md` and `core/WORKFLOW.md` now
  say the Owner rules only on push/deploy/publication GOs, irreversible or live acts, money,
  credentials or access, and a change of direction or scope. Wording, tier and intermediate steps are
  the Principal's.
- **v2.36.1's committed-adoption rule is included** (`PORTABILITY.md` § Retained repair-controller
  boundary): controller and recorder bytes reach an adopter only through a committed adoption, and are
  diff-proved against the kit release.

**Upgrading.** Controller and recorder unchanged; `hooks/guard-brief-rung.mjs`, `bin/init.mjs` and
`templates/settings.json` changed. Port by copying the changed files, committing, and diff-proving.

## What's new in v2.36.0 — one-use Owner terminal reauthorization

- **A stopped completion child can take one Owner-authorized correction.** A new policy-v5 route in the
  repair controller admits exactly one correction batch and one full final panel after a completion
  child's final panel ends in `STOP`. It needs direct Owner evidence and a matching `owner_decision`
  process review, and it binds every surviving finding and opened path. Ordinary work still mints v4.
  Design: `docs/journal/terminal_reauthorization_design.md`.
- **This release changes the repair controller.** v2.35.0's controller was byte-identical to v2.33.x;
  v2.36.0's is not. **A v4 reader rejects a v5 ledger row, and rolling that ledger back to v4 is
  unsupported.** Nothing mints v5 until someone records a terminal reauthorization.

**Upgrading.** From **v2.33.x through v2.35.0**, run `node <kit>/bin/init.mjs --target <repo> --force`
in **every worktree of the repository in one step**, in the order v2.33.1's note gives (pass
`--allow-mixed-repair-controllers` on every run except the last). All worktrees share one ledger, so a
worktree left on the old controller is locked out after the first v5 row. `init`'s mixed-controller
check compares bytes, not version labels, and refuses a mixed install. Restart any long-lived session
that has loaded the old hooks. No `.codex/hooks.json` entry changes. From v2.32.x or earlier, also
follow the v2.35.0 note's Codex re-trust step.

## What's new in v2.35.0 — controls behind the v2.34.0 doctrine

- **Every commit body carries the Step 0 entry line.** `init` installs `.githooks/commit-msg` beside
  the pre-commit (same `core.hooksPath`, every lane). It refuses a commit whose body has no
  `entry: none` or `entry: class-N[,N…]` line (N = 1–4). Presence and shape only — it never judges the
  answer. Exempt: merges and subjects starting `Merge `, `Revert "`, `fixup! `, `squash! `, `amend! `.
  Your first commit after upgrading needs the line.
- **Principal-route repair events need a real record.** `scripts/record-repair-event.mjs` refuses an
  event carrying `principal_evidence` unless its `authority_record` is a git-tracked file of the
  repository and its non-empty `decision_id` appears there as a whole token
  (`principal-authority-record-unconfirmed`). Commit the Principal's record into the checkout first.
  Checked at write time only; the repair controller is unchanged.
- **The gate-ladder sensor's T2 line** reads `cross-family lens [if avail; REQUIRED if flagged]`,
  matching `core/WORKFLOW.md`.
- **Smaller fixes.** A malformed-config deny names the key that failed. `init`'s mixed-controller check reads
  `git worktree list -z`, so a path holding a newline is still compared. `init --force` prints an
  explicit Codex re-trust step when it changes a `.codex/hooks.json` entry (a version-only difference
  is not one). The kit's own suite can no longer reach a real `codex`: `npm test` puts a stub first on
  `PATH` and fails if any test calls it.

**Upgrading.** From **v2.33.x**, go straight to v2.35.0 with one `node <kit>/bin/init.mjs --target
<repo> --force`, naming every kit-config family you hold (`--force` refuses and names any it would
drop). The repair controller is byte-identical to v2.33.x, so worktrees need no ordered upgrade.
**No `.codex/hooks.json` entry changes in v2.34.0 or v2.35.0:** only hook scripts change, and Codex
keys trust to the entry, so a v2.33.x Codex lane stays armed — confirm with
`node scripts/check-codex-hooks-armed.mjs`. From **v2.32.x or earlier**, v2.33.0 added the Codex PM
thread-send entry and a new repair controller: upgrade every worktree in the order v2.33.1's note
gives, and **re-trust Codex hooks interactively** (run `codex` in the repo, answer "Trust all and
continue") even if the armed check reads ARMED — it probes `apply_patch` only. `init --force` prints
that step whenever it changes an entry.

## What's new in v2.34.0 — action flags replace T3 for new work

- **Three action flags — irreversible · money/ledger · auth/credential.** Set from a change's concrete
  effects, never its label, and a flagged change is at least T2. Each flag adds a **required**
  cross-family lens, the frontier · xhigh gate and a named Owner GO per write (`core/WORKFLOW.md`
  § Steer). The lens is no longer "if available" for that work: a same-family-only fallback never
  discharges it, and with no different family seated the change is not gradable and goes to the Owner
  (`core/REVIEW.md`). Historical T3 keeps its original depth.
- **`core/WORKFLOW.md` states the controller's v3 exception:** a v3 or T3 program (or, with none, a v3
  or T3 pending lineage) keeps minting v3; otherwise v4.
- **Skill headroom.** `/orchestrate` and `/architect-build` shed duplicated text to about 85% of their
  word budgets; each cut sentence still lives in the core doc or reference layer it duplicated. The
  stale-worktrees duty points at `PROTOCOLS.md` again (merge-type proof, occupancy refusal).
- **Brief template** (`CHIP_BRIEF.md` § 5): name the Builder's model and effort; every same-family seat
  at or above it; review logs never ride in the changeset under review; a subagent Builder never holds
  a GO — the PM pushes on the Owner's relayed GO.

**Adopters: do not upgrade to v2.34.0 on its own.** Wait for v2.35.0 and run `init --force` once, on
v2.35.0 (with every kit-config family you hold), because the gate-ladder hook's printed T2 ladder
changes in v2.35.0 to match these docs. v2.34.0 changes only prose — `core/WORKFLOW.md`, `core/REVIEW.md`,
`core/GATES.md`, `core/README.md` and the `/orchestrate` and `/architect-build` skills.

## What's new in v2.33.1 — safe adoption of v2.33, and the Claude lane's Architect screen

- **`init` refuses to mix repair-controller versions across worktrees.** All worktrees of a repository
  share one repair ledger (in the Git common dir). Once any worktree records a gate round with the v2.33
  controller, a worktree still running v2.32's controller rejects the whole ledger and is denied every
  tool-bound source write — and no ledger row may be rewritten to undo it. `init` now compares the
  controller it would install with every other worktree's `.claude/hooks/` and `.codex/hooks/` copy and,
  before writing anything, refuses with the list and the upgrade order. Upgrade every worktree in one
  step: pass `--allow-mixed-repair-controllers` on every run except the last. For tracked hooks, merging
  the upgrade into a worktree's branch is its upgrade; per-checkout `.codex/hooks/` copies need
  `init --force` there. A worktree already locked out recovers the same way — a `git merge` is a shell
  operation the write guard does not bind. Never edit the ledger. Worktrees created after the upgrade are
  not checked: create them from the upgraded branch.
- **The Claude and Codex Architect-to-PM send screens this release added were removed in v2.37.0** (see
  that note); no `pairedPm*` configuration or flag applies.
- **Reviewer availability route, both ways round.** A Codex code-gate seat unavailable on a
  Claude-built change now has a stated route (`core/REVIEW.md`, `core/GATES.md`, generated
  `BINDINGS.md`): the Gemini lens when it covers the full artifact, otherwise a fresh cold Claude
  frontier pass recorded `same-family-only`. A Claude lane reaches the GPT seat through
  `scripts/codex-gate.sh`, installed by `init --with-gate-runners`.
- **The recorder's two caller fields are documented.** `scripts/record-repair-event.mjs` needs
  `authority_route` on a `child_continuation` (and in its process review's proposed transition), and
  `proposed_transition.policy_version` must equal the version the recorder mints: 3 for a policy-3 or
  T3 lineage; 5 only for an eligible terminal-reauthorization proposal or admitted v5 lineage; otherwise
  4. The recorder derives that version, so a caller cannot override it. Its header says how to pick them
  and its refusal hint names both.
  `core/WORKFLOW.md` no longer says new work mints v3.
- **Controller freeze.** `PORTABILITY.md` § Retained repair-controller boundary now states it: no new
  controller feature without Owner approval, and a controller change deletes about as much as it adds.

**Missed in the v2.33.0 note — what v2.33.0 changed for adopters:**
- **T3 is retired for new work.** New work declares T0, T1 or T2; a `T3` lane declaration is accepted
  only as a historical lineage, and the lane guard, pre-commit hook and gate-ladder sensor now say that
  `T3` requires independently proven historical lineage, which a declaration cannot supply.
- **Required-review availability route.** Capacity, outage or an unsupported runtime is no verdict: use
  the Gemini lens when it covers the full artifact, otherwise a fresh cold Astra seat, with a recorded
  receipt (`core/REVIEW.md` § Required-review availability route; generated `BINDINGS.md`). v2.33.1
  adds the mirror route above.
- **Principal authority and completion children.** A recorded, Owner-delegated Project Principal can
  decide in-envelope program questions, and after a terminal R4 STOP a bounded T2 Principal completion
  child is available alongside the Owner route (`core/WORKFLOW.md` § Gate; the aggregate controller
  mints policy 4 for this).
- **The recorder API changed** — the two fields above; v2.33.0 required them without saying so.
- **The mixed-version hazard** — the first bullet above; v2.33.0 created it without a warning.
- **The retained-controller upgrade limit** already stated in `PORTABILITY.md` § Retained
  repair-controller boundary: read the destination's ledger before activating this line over it.
- **`/architect-build`** is described below.

Upgrading from v2.33.0: installed mechanism files changed (`hooks/guard-brief-rung.mjs`,
`scripts/record-repair-event.mjs`, `bin/init.mjs`'s behaviour, the `/orchestrate` and `/architect-build`
skills, the `core/` docs above), and the generated `.claude/settings.json` gains one `SendMessage`
registration, so re-run `init --force` (with every kit-config family you hold, as before). Changed
templates (`BINDINGS.md.tmpl`, `CLAUDE.md.tmpl`, `AGENTS.md.tmpl`) regenerate their files under
`--force` with a backup; review the diff. **No Codex `.codex/hooks.json` entry changed since v2.33.0**,
so a lane upgraded from v2.33.0 stays ARMED: run `node scripts/check-codex-hooks-armed.mjs` and re-trust
only if it reports NOT ARMED. **Upgrading from v2.32.x: re-grant Codex hook trust interactively for the
`mcp__codex_app__send_message_to_thread` entry v2.33.0 added — the armed check probes only
`apply_patch`, so it cannot report that entry NOT ARMED.** Claude Code reads hook settings when a session starts, so the new `SendMessage` screen binds
sessions started after the upgrade.

## What's new in v2.33.0 — persistent architecture, separate execution

`/architect-build` establishes, reuses, or recovers a persistent architect from a durable record and,
when the Owner instructs a launch, hands an approved baseline to a separate `/orchestrate` PM. The
architect is the Owner's binding Project Principal/general contractor; the PM remains the single execution command chain. Routine CHIP progress updates
the durable record without spending an architect consult. Meaningful milestones, material architectural
changes, and a due five-active-workday alignment check consult the architect; an overlapping fourth-gate
checkpoint combines only when the persistent architect independently meets the existing process-review
eligibility and freshness rules.

The skill installs automatically through the existing dual-harness repository-adoption discovery mechanism.
Existing adopters need `init --force` to update shipped `[P]` files.

## What's new in v2.32.1 — hook trust is keyed to the registration, and three kit defects

- **Codex hook trust, corrected.** Codex keys trust to each `.codex/hooks.json` entry (command,
  timeout, statusMessage), not to the hook script. Measured with the arming probe: a script-only
  edit stayed ARMED; changing one hook's `statusMessage` made it NOT ARMED until re-approved. A
  script-only upgrade therefore keeps trust, and an edited script runs without re-approval. The
  migration order is now: upgrade → `node scripts/check-codex-hooks-armed.mjs` → re-trust
  interactively only if it reports NOT ARMED. Corrected in `PORTABILITY.md`, init's output, the
  arming check, `/orchestrate` (`SKILL.md`, `RUNG_ZERO.md`) and the adoption ticket; older release
  notes below keep the earlier wording as history.
- **Gemini frozen gate: the credential scanner is UNCHANGED, deliberately.** Two rounds tried to stop
  it refusing an adopter's `token: "xhigh"` test fixture, and each loosening let a real credential
  shape through — first every short quoted secret, then a short quoted token. The scanner sends
  whole files to an external reviewer, so it stays fail-closed: a refusal costs one gate run, a miss
  costs a credential. There is no general unblock: renaming the value to an exempt placeholder
  (`${…}`, `$(…)`, `<…>`, `CHANGEME`, `REDACTED`) only helps where the test does not depend on the
  literal, and a candidate that removes the literal still carries it in the scanned diff. A changeset
  whose files must keep such a value is reviewed by another seat, not by the Gemini gate.
- **`cold-review-gemini.sh`:** the code-mode refusal now recommends the standing Codex effort
  (`-e high`), not the exception tier.
- **Arming check in the kit source tree:** it says the kit is not adopted by design, instead of
  telling you to run `init` against the kit. It recognises the kit by `bin/init.mjs`,
  `githooks/pre-commit` and the package name `workflow-kit`. Exit code unchanged (2).

Upgrading: installed mechanism files changed (`hooks/guard-brief-rung.mjs`, the arming check,
`record-repair-event.mjs`, the Gemini runners, `/orchestrate`), so re-run init with `--force`, then
run the arming check. This release changes no hook registration entry.

## What's new in v2.32.0 — automated frozen Gemini subscription transport

Frozen Gemini gates normally run through the approved `agy` subscription transport in a disposable
empty workspace. The runner pins the exact tuple and approved slice plan, rejects tool or subagent
activity, records a result only after owned-process teardown and post-flight checks, and fails closed
on drift or mutation. Strict manual web export/import remains the explicit high-sensitivity fallback;
neither route uses REST/API credentials or billing.

## What's new in v2.31.0 — explicit execution bindings and finite terminal repair

Portable doctrine now names capability roles: a workhorse PM may dispatch, test, locally
integrate, and inspect Builder-authored bytes within the approved plan, while the designated Builder
retains raw T2/T3 authoring. Generated BINDINGS records dated exact PM, Builder, Gather, and Astra
consult model/effort values, requires runtime verification, and forbids silent substitution.

The aggregate controller admits one tightly bounded completion exception only after a terminal local
R4 STOP: Owner evidence, fresh Astra zoom-out, PM recommendation, one verified fixed-scope batch,
and one real final full child review. The parent remains terminal; inherited ordinals/checkpoints,
one-batch and no-repeat/no-reset limits hold. Its failed/STOP surface remains closed; separately
approved genuinely new work begins only on disjoint surfaces.

Finish, wrap, and close now mean safe local closeout plus the exact remaining fresh remote GO; they
never authorize a push, deploy, PR action, or live write.

## What's new in v2.29.0 — gate repair stays finite across successors

The aggregate-v2 controller now detects repeated mechanisms before another branch repair. New
events carry a lineage-sticky policy version; harm-bearing Round 2 and a repeated mechanism in
Round 1 require a root kind and closure evidence. Dispatch into Round 4 requires a fresh frontier
process review tied to a typed purpose, the current panel/terminal/standard anchor, and a hash of
the proposed authority transition. Its ruling either permits the one bounded finish, records
successor work after terminal close, or leaves the choice with the Owner without dispatch authority. Gate ordinals accumulate through descendants, so each fourth gate
requires another fresh review without creating Round 5 or reopening a terminal parent. Stored
standard and pre-policy aggregate history still replay under their original contract.

The portable method now starts from user-visible done and its proof, screens findings for concrete
supported-use harm, moves green non-blockers to parent-linked successors, and treats design,
implementation, deployment, activation and live proof as separate gates whose own material input
must change before rerun.

**Upgrade: `init --force` is required for existing adopters.** This release changes installed `[P]`
controller, guard, recorder, core-doctrine and orchestrate-skill files; a plain rerun keeps stale
copies and reports the incomplete generation. `--force` is GLOBAL across the installed `[P]` class,
backs up differing files as `.bak`, and rewrote `kit.config.json` from the flags supplied on that
run, so repeat every local configuration flag and diff the backups. (That rewrite is the defect
v2.30.0 replaced with a refusal — see the v2.30.0 section below; from v2.30.0 on, a partial flag set
does not silently rewrite this file, it fails.) Re-grant Codex hook trust after
the hook bytes change. The repository's `skills/orchestrate/` package is authoritative. After freeze,
run `scripts/sync-user-orchestrate-skill.mjs --install`, which writes both user copies
(`~/.agents/skills/orchestrate` and `~/.claude/skills/orchestrate`); `--check` verifies each one present. Provider names
belong in adopter bindings, while the portable source names capability roles.

## Frozen Gemini subscription transport with manual fallback

Exact committed Gemini gates normally send the approved nonpublic review packet through subscription
`agy` in a fresh disposable request-review workspace and accept only a fully verified tuple-bound
response and durable receipt. Strict manual export/import remains the explicit high-sensitivity
fallback: the operator attests the UI/model selection while the runner verifies tuple, plan,
fragments, scope, proof, completion, and receipts. Neither route uses REST/API credentials.

## What's new in v2.30.1 — the Gemini seat says it is outside the matrix

Three comments, no behaviour change. `core/GATES.md` § Model · effort matrix binds the Codex and
Claude gate columns; the Gemini cross-family seat is pinned separately to the operator's
subscription model by § Gemini cross-family gate, and nothing in the runners said so. An adopter
that ships a seat-binding checker therefore read `scripts/gemini-frozen-gate.mjs` and
`scripts/cold-review-gemini.sh` as binding an unrecognised model and failed closed — correctly, on
the text it was given. The three sites now carry `gate-binding-ok: out-of-matrix` and the reason,
the marker such a checker reads. The kit ships no such checker; this is written for the repositories
that do. `scripts/gemini-gate-slices.mjs` needed nothing — it names no model.

**Upgrade: nothing is required.** No installed `[P]` file changes behaviour, so a plain `init`
re-run is enough for an adopter that wants the comments, and skipping the release entirely costs
nothing unless your repository checks seat bindings.

## What's new in v2.30.0 — frozen Gemini receipts are provenance-bound

The frozen direct Gemini path now binds every live request and durable record to the checked-out
candidate endpoint, regular Git blobs, exact normalized scope, ordered full-material ingestion proof,
and a complete fsynced reply record. `--no-log` is diagnostic-only for dry-run/fingerprint work;
live direct reviews always retain a receipt. The following v2.28.0 adopter material and v2.27.0 sensor
material remain included for adopters upgrading across both releases.

It also closes the defect an adopter hit by following v2.28.0's own upgrade instruction:
`init --force` with a partial set of family flags rebuilt `.claude/kit.config.json` from that run's
flags alone and silently dropped every family it did not name — a widened write guard, shrunken
doc-size governance, a lost memory default, all under exit 0. That rewrite is now REFUSED unless
every family the existing file holds is named on the command line. And four surfaces describing the
cross-repo guard's allowed write roots left out `/private/tmp`, which the guard has allowed all
along; the guard's own denial message was one of them.

**Upgrade: `init --force` is REQUIRED, and a plain re-run will FAIL.** Since v2.28.0 this release
changes the bytes of installed `[P]` files in four classes — the hooks
(`guard-cross-repo-writes.mjs`, `guard-gate-ladder.mjs`, `guard-brief-rung.mjs`,
`repair-dispatch-state.mjs`), four `core/` method docs (`GATES.md`, `MULTI_AGENT.md`, `REVIEW.md`,
`WORKFLOW.md`), `scripts/record-repair-event.mjs`, and the
`skills/orchestrate/` package (`SKILL.md`, `PROTOCOLS.md`, `CHIP_BRIEF.md`) — plus, only if you
adopted with `--with-gate-runners`, the frozen-Gemini runners (`gemini-frozen-gate.mjs`,
`gemini-frozen-gate-selftest.mjs`, `gemini-gate-slices.mjs`, `cold-review-gemini.sh`,
`cold-review-gemini-selftest.sh`). A plain re-run keeps the stale copies and exits 1 naming
`--force`. `--force` replaces them, backing up every differing file first; re-grant Codex hook trust
afterwards, as always. `templates/CLAUDE.md.tmpl` changed too, so the `[G]` entry stub is regenerated
with placeholders and your completed `CLAUDE.md` is backed up beside it — port the corrected
sentence by hand.

**The config rule changed with it: name EVERY family, or the run refuses.** `--force` no longer
rewrites `.claude/kit.config.json` from that run's flags alone. If the existing file holds a family
your command line does not name, the overwrite is REFUSED, the file is left byte-for-byte unchanged,
and the run exits nonzero naming each missing family and the flag that fills it
(`executedPathDirs`→`--source-dirs`, `stateDocs`→`--state-docs`, `memoryDir`→`--memory-dir`,
`worktreeRoots`→`--worktree-roots`). Read the values out of that file — it is untouched and sitting
right there — and re-run naming all of them. The installer deliberately prints none of its values
back at you, and a file it cannot read as a JSON object is refused rather than replaced.

Two things that re-run cannot do for you. A value no flag can carry — a list entry holding a comma,
or a shape the CLI does not take — will not survive being re-typed as a flag, so repair that file by
hand or move it aside and start from flags; the refusal says so too. And a key `init` does not
recognise is dropped by the rewrite that finally succeeds: it is named in a warning before it goes,
and if you rely on it, re-add it by hand afterwards or take it from the `.bak`.

## What's new in v2.28.0 — what adopting v2.26.0 into a real repo found

Five defects, each found by installing the kit somewhere other than the repo it came from, and each
the same shape: a claim that was true inside the kit's own tree and false in an adopter's.

- **The private-worktree root is data, not `/tmp`.** `core/MULTI_AGENT.md` sent concurrent work to a
  worktree under `/tmp` and `guard-cross-repo-writes` allowed no scratch root but `/tmp` and
  `/private/tmp`; an adopter whose worktrees
  live elsewhere had a Claude session that could not write its own worktree with the file tools.
  `.claude/kit.config.json` gains `worktreeRoots` (absolute paths; `init --worktree-roots a,b`), the
  guard adds them to its allowed roots, and a malformed value DENIES rather than falls back.
- **The kit's path-baked `.codex/hooks.json` is gitignored — that file only, and only because `init`
  wrote it.** It bakes the checkout's absolute path into every hook command; committed, it registers
  hooks at a path other clones do not have, and a hook that fails to start blocks nothing. The rule
  follows the one fact the installer has — that it wrote the file this run, or that the file on disk
  is byte-identical to what it would write — never a guess from the file's content. An adopter's own
  registration, `.codex/config.toml` (`[P]`, path-free) and `.codex/hooks/` (byte-copies of your
  tracked `.claude/hooks/`) all stay tracked; a rule left by an earlier install over a registration
  that is now yours is named as a CHECK, never silently kept.
- **`codex/config.toml` says where the registration lives.** Its header still said, from v2.0, that
  the kit registers no Codex hooks; it now names the generated `hooks.json`, the interactive trust
  gate and the arming probe.
- **`init` asks git to certify every per-checkout ignore, and refuses when it cannot.** After each
  append it asks `git check-ignore` whether the rule is in effect (a later negation or a refused
  append is not) and `git ls-files` whether the path is already tracked (an ignore rule never untracks
  one); any answer but "ignored, and not indexed" — or a redirected git environment, or git failing to
  answer — is counted at the exit code with the exact command to run. `init` never runs it for you.
- **The token ledger's directory is gitignored.** Every description of `.claude/metrics/tokens.jsonl`
  said "untracked"; nothing made it so outside the kit, whose `.gitignore` hides all of `.claude/`.
- **Each entry stub states its own lane's real registration.** The Codex stub called the gate-ladder
  sensor a guard and omitted `guard-brief-rung`; both stubs predated the v2.27.0 sensors. Derived from
  `templates/settings.json` and the `.codex/hooks.json` `init` writes.
- **Every `PORTABILITY.md` pointer says where that file is.** Installed surfaces cited it by bare
  name; no run of `init` puts it anywhere, so an adopter following the citation looked for a file
  that was not there. Nothing is installed at the adopter's root under that name — instead every
  pointer now locates it in the workflow-kit repository, and the test that holds them there stops
  listing the surfaces it checks: it adopts into a temp dir and walks every file `init` wrote,
  which is how the last bare pointer (a comment inside a script copied into every Codex-lane
  adopter) was found.

**Upgrade: `init --force` is REQUIRED, and a plain re-run will FAIL.** This release changes the bytes of
eight `[P]` files an adopter already carries — `hooks/guard-cross-repo-writes.mjs`, `hooks/guard-owner-comms.mjs`,
`core/MULTI_AGENT.md`, `codex/config.toml`, `scripts/check-codex-hooks-armed.mjs`, `skills/orchestrate/SKILL.md`,
`skills/frontier-review/INVOKE.md` and the installed `tests/kit-precommit.test.mjs` — so a plain re-run keeps
the stale copies and exits 1 naming `--force` (as since v2.16.0). `--force` replaces them, backing up every
differing file first. Re-grant Codex hook trust afterwards, as always. Nothing is installed at your root
under the name `PORTABILITY.md`: if you copied the kit's by hand at v2.26.0, that copy is yours — nothing
the kit ships points at it any more; delete it or keep it, but do not read it as current. The corrected
entry-stub paragraphs are `[G]` and reach a completed `CLAUDE.md` / `AGENTS.md` only by hand: port the
§ Enforcement paragraph from the regenerated stub (or from `templates/`) into your completed one — `--force`
regenerates the stubs with placeholders and backs your completed ones up beside them. Then pass
`--worktree-roots` if your worktrees live outside `/tmp` / `/private/tmp`. And if `init` exits 1 because git could not
certify `.codex/hooks.json` or `.claude/metrics/` as ignored-and-untracked: **a gitignore rule never
untracks an indexed path, and only git's answer counts** — run the exact `git rm --cached` command it
printed (or fix the ignore rule it named), commit, and re-run; init makes neither change for you, and an
already-tracked `tokens.jsonl` keeps receiving rows until you do.

## v2.27.0 — the kit starts measuring itself

Four mechanisms and one checklist, taken from a survey of `affaan-m/ECC` (pinned `22e8cf0`, MIT) and
rewritten in this kit's idiom. None touches a gate, a tier or a `core/` document; every one is a
sensor or a report, fails open, and ships with the two-polarity test the mutation-owed sensor demands.

- **A token ledger.** `hooks/sensor-token-ledger.mjs` (Stop) appends one cumulative row per turn to the
  untracked `.claude/metrics/tokens.jsonl`: usage counted **once per `message.id`** (a per-line sum
  over-counts several-fold, because Claude Code writes one line per content block), split between the
  session's own turns and its Agent-tool seats, tagged with the task id and tier from the lane
  declaration. `npm run report:tokens` prints spend by task, session or day with the **main / side**
  split — the gate-versus-build number this method argued about for a month without ever having.
  Tokens only, no price table. Codex CLI seats are outside the transcript and are not in it.
- **A context-pressure sensor.** `hooks/sensor-context-pressure.mjs` (PreToolUse write matcher, and UserPromptSubmit since v2.37.1) reads
  the newest usage record from the transcript tail, resolves the window (override, `[1m]` marker, a
  dated list of 1M families, size inference, else an *assumed* 200k — and says which), and at 50% of
  it, then once per further 10%, tells the model the thread-restart digest is **owed** (v2.37.1: two levels, 50% and 70%, enforced at Stop; v2.52.0: also
  an absolute line at 150k tokens, which v2.54.0 made a keep-working note, and the levels reset at each compaction) — before
  auto-compaction writes a lossy one. Self-keyed triggers fail; this is the external one.
- **A worktree census.** `scripts/worktree-census.mjs` classifies every worktree from git facts into a
  cleanup plan (remove-safe / salvage / inspect / keep, a reason each) and **never removes anything**.
  "Merged" needs proof in one of the two forms `PROTOCOLS.md` recognises — ancestor-of, or a PR into
  the base branch that is merged AND whose squash commit landed exactly the content the branch carries
  (byte-exact, hunk headers aside). ECC's `ahead == 0 ⇒ merged` is false after a squash; the census
  says "unprovable" there rather than "clear".
- **A leaked-path scanner.** `tests/no-personal-paths.test.mjs` pins `CHIP_BRIEF.md` § 6's honour rule:
  no home-directory path and no operator identifier in the shipped tree, the identifiers derived from
  the running machine rather than written into the test. Clean today; red the day someone leaks one.
- **`/kill-pass`.** `core/REVIEW.md` mandates a builder self-attack before `panel_open` and names no
  steps. This is the checklist — the repo's own mechanical gate, declared scripts only, the suite in
  the worktree, a residue grep over added lines, the diff read as the contract's adversary, RED/GREEN
  on every touched control, freeze readiness — reported with exit codes. Forked from ECC's
  `verification-loop` with its coverage target removed; the repo's contract is the authority.

What was looked at and **not** taken, with reasons, is recorded in the lane's chip brief: ECC's
review/verification/learning doctrine (a lighter form of this kit's), its memory vault and instincts
(a competing persistence plane), Haiku subagents and thinking caps (they cut the seats RULE #1 keeps),
per-edit fact-forcing (a tax the entry rule forbids), and the plan canvas (Artifacts already do it).

**Upgrade:** new files only, plus a two-row addition to `templates/settings.json` and a log line in
`init`. An existing adopter gets the hooks by re-running `init --force` (the settings merge is
idempotent and keeps adopter-owned entries); a plain re-run installs the new files and keeps existing
ones. Codex hook trust must be re-granted after any hook upgrade, as always.

## What's new in v2.26.0 — RULE #1 becomes findable

`core/FOUNDATIONS.md`'s RULE #1 entry had accreted into a single **840-word paragraph** carrying at
least seven distinct rules — the rule proper, the carve-outs, the ACTION-SCREEN duty, its
evidence-binding, the terminal bookend, the GO/STOP close, and the successor mint — each fold
(v2.19, v2.20, v2.22) individually correct, the sum the same disease the 2026-07-03 doctrine-bloat
postmortem names: *"20+ individually-correct folds truncated the executor."* And the lane's failure
data says omission is the dominant mode — 8 of the last 10 rule violations were a positive duty
NOT DONE, including the ACTION-SCREEN buried mid-paragraph here (`FM-2026-08-27-17`).

The paragraph is now one parent bullet (RULE #1's statement, the Owner's ratification, the three
targets, the NOTE rule) with **nine nested sub-bullets, one rule-region each**. **Zero words changed:
the edit inserts list markers and newlines at nine sentence boundaries and nothing else** — the build
asserts byte-preservation programmatically, and every restructure constraint (pins byte-for-byte,
no cross-file moves, original order) held without exception.

The pin battery was run by **mutating the canon**, not by watching green: four mutations across the
head, the three-target enumeration, the close, and the zoom-out clause each reddened the suite and
were restored from git. One finding: **the successor-mint doctrine sentence is pinned by no test** —
a pre-existing gap (pin coverage is a function of the test files, untouched here), dispositioned as
a NOTE because the mint's enforcement is mechanical (`hooks/repair-dispatch-state.mjs`, 62 tests of
its own). The polarity question — rewrite prohibitions as positives? — was measured against
`FAILURE_MODES.md` and CLOSED before this chip: 76% of core/'s prohibitions are already
contrastive, and omission, not attraction-to-the-banned-act, is what actually fails. Density was
the defect; density is what this fixes.

## What's new in v2.25.0 — the two residuals `/grilling` left behind

**New adopters now get the pointer that makes `/grilling` fire.** The skill is model-invoked, so the
Claude lane reaches for it unprompted; **Codex has no model-invocation** and its prompts fire only when
typed, so nothing in that lane would ever propose the interview. `templates/AGENTS.md.tmpl` now carries
the `<!-- workflow-kit:grilling-pointer -->` block — always-loaded text telling the agent to propose the
interview itself when the work admits more than one reading. Placed before "Before the first code
write", the order the two actually run in.

**And the suite stopped writing into the operator's home directory.** `tests/sweep-sensor.test.mjs`
adopted a scratch repo with neither `--codex-prompts-dir` nor `--skip-codex-prompt`, so `init.mjs` fell
back to `DEFAULT_CODEX_PROMPTS_DIR` and `node scripts/run-checks.mjs` **installed a new shim into the
real `~/.codex/prompts`** — a write no `git status` or revert reaches. `copyGuarded` refusing to clobber
kept the blast radius to one file and hid the defect until v2.24.0 shipped a new shim to expose it.

The call site now passes a scratch dir, and a guard in `tests/kit-controls.test.mjs` fails on any
**direct `spawnSync`/`execFileSync`** of `init.mjs` under `tests/` carrying neither flag. It matches the
call form rather than the filename, because `import()` and `readFileSync` of `init.mjs` name the path
without running it. A call that cannot reach the install declares itself with a
`kit-guard:no-install — <reason>` **comment** directly above it — a deny-list with a reason per entry,
so a wrong marker is a reviewable claim rather than a silent exemption. It fails **closed** on a call it
cannot parse, and scans nested and non-`.mjs` files. The self-canary drives the **same** function the
guard uses, over a planted tree, so the two cannot drift.

**What the guard is, stated honestly: a checklist, not a containment boundary.** It catches the direct
call shape that actually leaked. It does not see `spawn`/`execSync`/`fork`/`execa`, a path hoisted into
a helper, a shell string, or a flag present as text that never reaches the child argv. The complete fix
is to run the suite under a scratch `HOME`, which contains every shape at once; that is a separate
change and is not in this release.

Scope was recomputed twice by execution during this chip: a first reading of "27 leaking call sites"
was wrong. Of **46 matches** under `tests/`, 41 already carried a flag; of the 5 remaining, two are
`import()`/`readFileSync` of the file rather than invocations, two exit 2 on argument validation and now
declare themselves, and **exactly one leaked**.


## What's new in v2.24.0 — `/grilling`, the interview that settles intent before the build

Misalignment in this kit has been resolved **late and expensively, by the gate**: the v2.12.0 comms chip
shipped 1 of 5 rules because both NO-GO rounds removed scope. `/grilling` is a cheap pass at the same
thing *before* a brief is minted. It maps the work as a **design tree**, asks the whole settled
**frontier** in one round with a recommended answer beside every question, then recomputes as the answers
push the frontier outward.

Two things make it this kit's skill rather than a generic interview. **The three lenses choose the
questions, in a fixed order** — zoom-out, then RULE #1, then KISS (`core/FOUNDATIONS.md`,
`core/WORKFLOW.md` § Round/root-cause controller) — so the question that could end the line of work
outranks every question that refines it, and a question bearing only on the record or consistency is a
NOTE rather than an ask. **And facts are the agent's job**: anything answerable from the repo, the git
history or a tool is dispatched to a subagent, so the Owner is spared the legwork and gets the
decisions.

Rounds are shaped by `/humanize bullet`, degrading cleanly where `core/OWNER_COMMS.md` — a `[G]` artifact
— is absent. It ships to both lanes from one body; the Codex shim states the asymmetry rather than hiding
it, since Codex prompts fire only when typed while the Claude lane queues the skill unprompted. Adapted
from `mattpocock/skills` (MIT).


## What's new in v2.23.0 — the Owner-continuation tier floor, in the skill and guarded

`core/WORKFLOW.md` § Gate already bound it: rework after a terminal STOP happens only through an **Owner
continuation — a parent-linked child `(tier ≥ parent's)`** whose GO frees the reserved paths, while the
parent stays terminal. But the `/orchestrate` **skill** — the doc an agent actually loads to run a program —
stated only "an Owner child links to a terminal parent without resetting it," dropping the floor. A
continuation built from the skill alone could under-gate a T3 parent's rework at T1. The skill now carries
`(tier ≥ parent's)` in that sentence (`skills/orchestrate/SKILL.md` step 5), synced byte-for-byte into the
installed skill. A guard test pins the floor and adds a **negative sentinel** that reddens if any retired
pre-terminal CIRCULAR-cadence vocabulary ("two-cycle window", "process audit on the exact", "next cycle's
round") ever creeps back into the skill body — a self-canaried regex, so the sentinel cannot go silently dead
(`tests/orchestrate-skill.test.mjs`). Graduation of `FAILURE_MODES.md` FM-2026-08-27-16 (a hand-port skewed
the installed skill because the circular→terminal sweep never covered the skill layer).

## What's new in v2.22.0 — a successor is a screened recommendation, mechanically

The screen-at-emission rule (v2.19) was honour-visible — and it recurred as an **omission**: an agent hit a
terminal STOP and minted a parent-linked successor without emitting the successor-level `ACTION-SCREEN`,
because "successor-or-abandon" felt like automatic routing. Now the controller **refuses to mint a
`child_continuation` that carries no structured `action_screen`** (`hooks/repair-dispatch-state.mjs`): the
emitted screen — surviving finding ids · harm · trigger · smallest action · KISS · zoom-out — is required at
the mint, so an unscreened recommendation can never become dispatched work. It enforces **presence and
structural completeness only, never the reasoning's quality** (the Owner still spot-checks that — the
LOG-not-a-certification rule holds), and it binds **only newly minted successors**: historical ledger rows,
which reach only the shape validator, keep replaying untouched. This is the graduation of a recurred
honour-failure into a control (`FAILURE_MODES.md` FM-2026-08-27-17).

## What's new in v2.21.0 — external review gates are standing pre-authorized

External / cross-family read-only review gates (the Codex/Gemini/Claude cold panels) are now a **standing
pre-authorized step** of the ladder — a session runs one and transmits its review payload (the frozen
candidate + the redacted contract + invariants + design context, standard exclusions applied) **with no
per-gate and no per-thread Owner authorization, and never stops to ask**; availability is *discovered by
running the tool, not by asking the Owner* (`core/REVIEW.md` § Cross-family lens). This removes the
recurring "may I send this externally for review?" interruption without touching a single write control:
the **execution gate** — per-write Owner authorization at a live-data write — and the **push-GO** are
explicitly untouched, and the read-only gate still never touches the live service.

## What's new in v2.20.0 — the terminal STOP is never a bare dead-end

The terminal bookend now marries the finite-aggregate controller (v2.16) to the screen-at-emission rule
(v2.19) at the one moment they matter most. **Before the bookend closes — once, as its single disposition —
it re-screens EVERY accepted blocker against the candidate as-shipped** (`core/FOUNDATIONS.md` RULE #1, the
evidence-bound screen): a blocker whose trigger **no longer fires** was a mis-applied acceptance (its
trigger never actually fired against this candidate — the Round-26 case), discarded as a named residual; a
blocker whose trigger **fires survives** and closes STOP — it is never routed to GO, and the fresh look
never re-judges the harm or materiality of an exhibited, Precedence-protected blocker (that would be a
forbidden audit window). It closes **GO only if zero survive, STOP if any survive**. A STOP is never handed
to the Owner bare: it carries ONE screened recommendation per surviving defect for his approval — a narrow
continuation scoped to exactly that defect (never machinery for a hypothetical, never a re-run), or abandon.
A closed STOP is never re-screened; the parent stays terminal. The Owner decides; he never has to ask.

## What's new in v2.19.0 — screen the recommendation, not just the findings

RULE #1 (`core/FOUNDATIONS.md`) now binds the ACTION the PM recommends to the Owner, not only the
findings. Before a NO-GO closes or a successor / continuation / added control is proposed, the PM screens
the PROPOSED action (the three harm targets + REAL + zoom-out/KISS) and names it in an emitted
**`ACTION-SCREEN`** field — the emission line reserves the slot (`core/WORKFLOW.md` § Gate) and, exactly as
a verdict is NO-GO without a named free pass, **a NO-GO/successor is VOID without its `ACTION-SCREEN`**
(`core/REVIEW.md`, the teeth `pass-type` has). So the Owner reads a decision with its screen attached and
never has to ask; its absence is a visible empty slot. The screen is **evidence-bound, not label-bound** —
it turns on the candidate *as-shipped*: (1) a finding the candidate does not exhibit (a hypothetical future
wrapper not in the code) is out of the declared threat model ⇒ DEFER — but only where the trigger genuinely
needs code the candidate lacks; a defect reachable as-shipped is REMEDIATE regardless of framing, and any
trigger that fires on the candidate forbids DEFER; (2) machinery added to chase a hypothetical/non-located
target is the zoom-out case ⇒ narrow/delete/escalate, never grow — but a proportionate fix for a *located*
defect (a guard, validation, a regression test) is allowed. Origin: a live gate ran to Round 26 proposing
machinery to catch a wrapper the candidate never had; the screen only ran when the Owner asked.

## What's new in v2.18.0 — panel weight scales to residual risk

`core/REVIEW.md` § Decorrelation now states that the panel's WEIGHT scales to residual risk while its
FLOOR never does. The terminal aggregate controller bounds the number of rounds but not panel weight, so
a continuation whose findings had collapsed to peripheral residue still drew a full mixed-fleet roster.
The amendment lets the EXCESS provisioned above the mandated floor (the tier's seat counts + cross-family
requirement) scale down for an R1→R2 continuation whose *reviewed* residual has demonstrably collapsed —
while the floor never drops, the terminal R4 bookend and any root-replacement candidate ALWAYS receive the
full precommitted panel, and neither a clean budget-free pass nor the builder's own kill-pass may lighten
the panel. It also names the builder's pre-freeze kill-pass as the discipline that makes the panel an
independent check rather than the first attack. This is not a seat cut (`core/FOUNDATIONS.md` RULE #1):
the seats that catch harm stay; only excess piled past the floor on a genuinely low-residual continuation
is dropped. The recurring efficiency audit is deliberately NOT part of this — it stays out of doctrine.

## What's new in v2.17.0 — the init `git config` write is pinned to `--file`

`bin/init.mjs` now writes `core.hooksPath` DIRECTLY into the target's own config with `git config
--file <resolved>`, resolving that path up front with `git rev-parse --git-common-dir` (immune to
`GIT_CONFIG`). `--file` overrides any config-file redirect, so a `GIT_CONFIG` — or any write-redirect
variable, named or not — can no longer divert the write into a foreign file: the escape is PREVENTED,
not merely detected after one stray write. Under such a redirect `init` now arms the target's own
config and exits 0 instead of refusing. This lands the prevention follow-up banked by the
terminal-round-breaker R4 residual; the post-write read-back stays as the confirmation. Git-location
overrides (`GIT_DIR`/`GIT_COMMON_DIR`/`GIT_WORK_TREE`) and symlink / gitdir-file escapes are refused
exactly as before.

## What's new in v2.16.0 — the terminal aggregate controller

The circular repair cadence is replaced by a finite aggregate one — mechanically walled for a
RECORDED T2/T3 program under an ARMED hook: one frozen
candidate + one complete precommitted panel + one aggregate PM disposition per round; at most
three repair batches per changeset (the third a root replacement, simplification, or split, with
its recorded root exit); one final bookend closing GO or STOP with no outgoing dispatch; Owner
continuation as a typed, parent-linked successor that never resets the parent. New standard-round
minting is retired — stored standard programs replay, close, or hand off to an aggregate child.

**Upgrading an existing adopter — read before rerunning init.** A plain `init` rerun now FAILS
(exit 1) when it keeps mechanism files that differ from this kit — controller, guards, recorder,
scripts, core docs, installed tests, and the gate-machinery skills (orchestrate, frontier-review)
with their shims and reviewer agents — instead of exiting 0 while shipping none of the fix. To
upgrade, re-run with `--force`: EVERY differing file it overwrites — mechanism and personal alike
— is backed up to `<file>.bak` first, a backup that cannot be taken refuses the overwrite, and
each refusal is counted into a nonzero exit. `[G]` docs regenerate with their own backups. A
forced run whose post-run armed-check cannot verify the Codex lane also exits 1 — an unverified
lane is named, never silent. After `--force`, re-trust the changed
hooks in the Codex lane interactively — `codex exec` skips untrusted hooks silently — then verify:
`node scripts/check-codex-hooks-armed.mjs`. A release touching the canonical `/orchestrate`
package is complete only when the user install is re-synced:
`node scripts/sync-user-orchestrate-skill.mjs --install`.

## What's new in v2.7.0 — an incomplete reserved list routes to the human by default

**`/orchestrate` named the Owner's reserved set as "the merge/push GO and risk acceptance" — and
nothing else. But the method's own doctrine reserves three more to the Owner:** the tier ratification
(`core/WORKFLOW.md` § Steer — *"Builder proposes the tier; Owner ratifies before any T2/T3 gate"*)
and the wording sign-off on a core-document amendment, which also stands as that class's push-GO.
**Superseded in v2.31.0:** wording sign-off remains a core-document gate, never a remote-publication
GO; every remote push or publication requires a fresh Owner GO for the exact head and target.
**A worker meeting a rung that says "the Owner ratifies" therefore found no routing rule covering it,
and did the only thing left: asked the Owner directly and stopped.** Three workers hit exactly those
two rungs in a single day. The defect was never carelessness — **a list that does not name a decision
routes that decision to whoever is standing closest, and that is the human.**

**Completing the list is necessary and not sufficient, so this release ships four parts.** The
reserved set grew from two to **five named EXAMPLES, explicitly non-exhaustive** — the merge/push GO · intent or risk acceptance · the tier
ratification · the core-doc wording sign-off · and **the named WRITE-GO for each prod write, which a
push-GO never covers**, the one whose omission routes a live production write. **Even those route
THROUGH the orchestrator**, who takes them
to the Owner and relays the answer — the Owner sees decisions, never a queue of clarifications.
`DECISION NEEDED:` and `QUESTION:` are named as **Owner-facing labels** (`core/OWNER_COMMS.md`
rule 8) and forbidden worker→orchestrator, because the Owner watches the worker's terminal and reads
a labelled question as theirs; `CONSULT:` and `RULING NEEDED:` are the orchestrator-facing pair.
**Ending a turn on a consult is forbidden** — send it, name what you are doing while you wait, and do
it, because a stopped worker showing a labelled question is indistinguishable from one waiting on the
Owner. And **the addressee is stated in visible output**, one line, so a human watching can tell whose
question it is. The same completion lands in `CHIP_BRIEF.md` § 7, **written out rather than pointed
at**: a worker reads its brief and may never load the body.

**`RUNG_ZERO.md` — the six checks that run before any gate — ships for the first time.** It existed
only outside the kit, so no adopter had it and no repo could inherit it: the tier is set in the brief
and verified rather than re-derived · one changeset, one tier, split before gating **into
separately-gated commits by default** · a control needing a judgment is a declaration or a sensor,
never a predicate · the target repo's mandated rungs enumerated by citation · the packet dry-run and
the neighbourhood sweep. **Two defects in it were fixed before landing:** it carried the same incomplete two-item reserved list this release exists to
delete, and it asserted that the Owner sets the tier at spawn — which contradicts § Steer. The
reconciliation is stated rather than resolved by deletion: **the brief carries a set tier, the worker
verifies it and never derives it, and the Owner ratifies before any T2/T3 gate.**

**§ Standing duties lands, and the deletion proof inside it was wrong.** It told the orchestrator to
prove a branch merged by *"the form the merge TYPE requires, **zero unique commits**, and an occupancy
check that REFUSES rather than reports."* **"Zero unique commits" is false for a squash — a fully
merged squashed branch shows its commits as unique forever** — and the clause contradicted itself,
naming a form that only fits a true merge one clause after saying the form depends on the type. It
now cites `PROTOCOLS.md` § Shipping and merging, where both forms and the squash trap already live,
**rather than restating them in a second place.** A proof that fails in the direction that looks safe
is worse than no proof: it reports correctly-merged branches as unmerged.

**"Fast-forward the primary clone" was stated unconditionally** and now carries the preconditions that
make it safe — only when that clone is clean, on the target branch, and the update is a pure
fast-forward; otherwise report and let the Owner decide. It is their live working copy, and another
lane may be mid-flight in it.

### ⚠ THIS RELEASE REQUIRES `--force`, and a plain re-run leaves you worse off than not upgrading

**Derived from what the diff edits, and executed both directions against a real adopt.** `bin/init.mjs`
installs skills through `copyGuarded`, which **keeps an existing file unless forced** while new files
land regardless. This release **edits** two files you already have (`SKILL.md`, `CHIP_BRIEF.md`) and
**adds** one (`RUNG_ZERO.md`).

**So a plain re-run puts `RUNG_ZERO.md` on disk beside a body that never mentions it** — measured on a
real upgrade: the pointer appears zero times and the old budget line survives. That is a reference
layer nothing tells the executor to load, which is the exact dangling shape this release closes,
arriving through the upgrade path instead of a bad citation. **Re-run with `--force`.**

**Blast radius — read this before running it.** `copyGuarded` overwrites in place and writes **no `.bak`**; the backup path is wired only to the generated `[G]` templates. **Everything else the installer copies is exposed** — every `core/` doc, every hook, the pre-commit floor, the scripts, the agents and both shim lanes. If you hand-edited ANY of those, `--force` destroys it with no recovery. Move your versions aside first.

### The budget number, raised and disclosed rather than quietly rewritten

`skills/orchestrate/SKILL.md` moves **800 → 1400 (Owner-ratified)**. The evidence is worth stating
because it is unflattering to the previous number: **no measurement, comprehension test or pilot
derives any budget number anywhere in this kit.** Every governed file sits at or just under its
declared number and three sit exactly on it — the signature of numbers fitted to the text after it
was written, not chosen before. The decisive datum is that the copy in daily production use already
measured within a handful of words of what this release lands, and had been working. **The honest
limit: "it works at that length" is weaker evidence than a comprehension test, and nobody has run
one. It is only better than a number nobody derived.** The cap still earns its place as a ratchet —
it forced this to be a decision instead of a drift.

### Three false claims in `PORTABILITY.md`, and the pin that missed by four words

The count of reference layers was one short, and `PROTOCOLS.md`'s budget was described as author-set
when it is Owner-ratified. **The third is the one worth the paragraph: the blanket claim that the
skill enforces nothing had been false since v2.4.0 shipped `guard-brief-rung`.** That correction
landed in the body and left the mirror standing, **because the cross-surface test pinned the body's
spelling and the mirror's differs by four words.** Both spellings are pinned now, each with its own
canary. **A cross-surface pin that misses by four words leaves the old claim shipping on every
surface it did not name.**
The v2.3.0 note in this file still gives the old count and is **deliberately untouched** — it is a
true statement about what v2.3.0 shipped, and rewriting history to match the present turns a true
claim false.

## What's new in v2.6.1 — the kit could not review itself

**`core/REVIEW.md` § Cold review says a spec narrating its own review history folds every seat that
reads it, and forbids handing a reviewer the author's advocacy — *"what we verified"*, *"gates
passed"*, *"N cases pinned"*. This kit's own house style put exactly that INSIDE the artifacts.**
The shape was a parenthetical naming a reviewer as the discoverer of a defect in the very file it sat
in, often with the evidence ritual attached. That is the forbidden sentence in miniature: it tells
the reviewer holding the file what a previous reviewer already found there. **So every changeset
shipping a hook or a test handed its reviewer a contaminated packet, and the repo that defines this
method could not obtain the unframed pass its own doctrine mandates.** This release removes the
framing and keeps the knowledge.

**THIS SECTION DESCRIBES THE REMOVED SHAPES WITHOUT REPRODUCING ANY OF THEM, AND THAT IS DELIBERATE.**
A release note quoting the strings it removed would re-contaminate every packet that ships it —
`README.md` changes on every release, so the note would reintroduce upstream exactly what the diff
took out. Naming the shape carries the whole lesson and folds nobody. *(This is not a hypothetical — the first draft of this
note quoted its examples verbatim, which would have shipped the defect upstream in the release that
removes it.)*

**Two numbers, because the difference between them is the point.** Grepping the review VOCABULARY
(`cold seat|cold reviewer|mutation battery`) returned **20 files at v2.6.0** — but at least **eight** of those
hits are doctrine: the T1 row of the tier table, `core/REVIEW.md`'s payload contract, the cold
reviewer's own agent definition, three template role bindings, and **a test whose whole job is to PIN
that phrase**. A rule built on that count would have redacted the contract in order to review it.
Matching the *shape* instead — an attribution predicated of the material at hand, whitespace flattened
first so a parenthetical that wraps across lines cannot hide — surfaces **86 spans across 22 files**,
of which **77 are removed and 9 are kept**.

**Those numbers were revised twice while this release was being built, and the reason is worth more
than the figures.** Each revision followed a widening of the rule's own scope — a path filter deleted,
then an allow-list deleted — and each time the earlier count had already been written down. **A count
is only meaningful relative to the rule version that produced it.** The rule now scans every tracked
file with no path filter at all, and its output on the base tree, its output here, and a per-site
ledger derived by diffing them are all shipped with the changeset.

**It adds no control, and nothing here should be read as adding one.** No rule changed, no check was
added, no behaviour moved. What it buys is one thing: a reviewer can now be handed these files
without being told what a previous reviewer found in them.

**The rule has two legs, and a span is contamination only if it has BOTH:** (a) it names a review
agent or a review ritual, **and** (b) it predicates that of the material at hand. The worked
contrast, because leg (b) is the one that gets skipped: a parenthetical in a test crediting a
reviewer with finding the gap that test now closes **is** contamination — the seat holding that test
is told what a previous seat found in it. An anonymised lesson about how seats behave in general,
drawn from another program and asserting nothing about the file it sits in, **is not**. **A rule with
only leg (a) is a vocabulary match, and a vocabulary match hits doctrine.**

**Two classes were removed.** *Reviewer attribution* credits a named review agent with discovering
something in the file the note sits in. *Coverage advocacy* asserts that a verification ritual was
performed on this material, naming no agent — a mutation reported as surviving, a fix reported as
exercised in both directions, a defect reported as reproduced. **The behavioural claim underneath was
kept in every case**; where a bracket carried both an attribution and a concrete failure case, only
the attribution came out.

**And in test TITLES, not only in comments.** Eight `test(...)` titles carried round numbers or
credited a seat. Those are string literals, so editing them changes executable content — which is why
they ride the release commit alongside the section-anchor re-point, and not the comment-only commit.
A ninth vocabulary hit was CLEARED rather than edited: `round-3 escalation` in
`tests/gating-doctrine.test.mjs` is `core/GATES.md`'s own name for a rule, so it fails leg (b). That
is the vocabulary trap in miniature, caught by the rule that was built to avoid it.

**Where the provenance went.** It did not move to a new file — it was already in two places and stays
there: the gate records for each release, and this release history. If you meet a bare assertion here
where a receipt used to be, the receipt is in the gate record for the release that introduced the
line, findable by `git log -S` on the surviving claim.

**What was deliberately KEPT, because deleting it would make the docs less honest.** Nine spans, in
`README.md`, `PORTABILITY.md` and `scripts/cold-review-gemini.sh`, whose *subject is the review
process itself*: the disclosure that
the structural assertions are covered by a build-time mutation rig rather than by `npm test`, and the
measured basis for two `--force` upgrade instructions. Those sentences are not advocacy aimed at a
reviewer — they are the source for an instruction an adopter has to act on, and stripping them would
turn a sourced instruction into a bare assertion.

**EXAMINED AND CLEARED — not skipped.** Four surfaces were read and found not to be contamination,
each by the two-leg test above. Saying *"out of scope"* where *"examined and cleared"* is the true
statement would leave a successor unable to tell the two apart.

- **`core/ARTIFACT_CLASS.md`:20** — *"Origin: the 2026-07-03 doctrine-bloat postmortem … the defect
  was caught by a live run, not a review."* **Fails leg (b):** it is a labelled citation of another
  program's postmortem, and it asserts the opposite of coverage — that no review caught it.
- **`core/GATES.md` § Evidence** — the design-mode/diff-mode measurement log. **Fails leg (b):** it is
  labelled *"(Provenance: … not checkable from inside this kit — treat them as the recorded basis for
  the ruling, not as a claim you can re-derive here.)"* It is the recorded basis for a routing rule,
  which is what a gate record is for.
- **`skills/orchestrate/SKILL.md` and `PROTOCOLS.md`** — every seat mention is a rule about how to
  *use* a seat, and the incidents are anonymised, from other programs, under a header that already
  disclaims them as *"not receipts"*. **Fails leg (b)** on both counts.
- **`templates/*.tmpl`** — clean. All four vocabulary hits are role definitions.
- **`scripts/cold-review-gemini.sh`** — *"the `--design` run caught FIVE real issues the 3-person
  Opus panel missed"*. **Fails leg (b):** it is the measured basis for the design-mode routing rule,
  about another repo's review of another artifact — the same measurement `core/GATES.md` § Evidence
  carries under an explicit provenance label.
- **`scripts/codex-gate.sh`** — *"Found by being bitten: this kit's own release gate was launched on
  the inherited default and had to be relaunched."* **Fails leg (b):** it names no review agent and
  asserts a FAILURE rather than coverage, which is the same reason `core/ARTIFACT_CLASS.md:20` was
  cleared.

**Two of those last three were, for part of this work, excluded by a filter that gave no reason —
disclosed here because an undeclared narrowing inside a rule whose auditability rests on publishing
every exclusion is worse than the sites it hid.** The filter is gone; those files are now scanned
like everything else and their hits are declared above. **Nothing was removed from them.**

**Editing any `core/` file would additionally have made this a core-document amendment — a different
gate — but that is not why they were left; they were left because they are not contamination.**

**The tier, and who set it.** This ran at **T1 — set by the orchestrator, not by the Owner**, and
it is one step *above* what the doctrine's own decision tree gives: `core/WORKFLOW.md` § Steer rule 4
puts comment-and-prose-only work at **T0**. T1 buys a blind cold reviewer where T0 asks only for a
self-check, so the work ran above its mandate rather than below it. **It is recorded as
orchestrator-set because it was; T1 requires no Owner ratification, and labelling an inference with
someone else's authority is its own defect.**

**The one file the check DECLINES, and why declining beat patching.** `acceptance/plant-the-bug.sh`
is shell, and on shell the check offers **no proof at all** — its two supposedly independent tests
collapse into one shared premise there ("a line starting with `#` is a comment"). Two escapes were
found that way, both runtime *data* dressed as comments: one inside a heredoc body, one inside
multiline quoted text, the second visibly changing what the script prints. **Patching the first made
the second reachable.** Shell quoting is an unbounded space and no amount of widening closes it, so
the claim was narrowed rather than patched again: shell files abstain, which fails closed, and that
file rides the release commit — carried by reading its two-line diff and by the acceptance suite that
exercises it. **A control covering one instance of a class is not a control for the class.**

**How the tier claim is checked, and what that check cannot do.** The first commit changes comments
and prose only. The check is mechanical — every changed line must be a comment line in *both*
versions, and the comment-stripped forms must match — and it runs with planted-bug controls beside
it, because a check never observed failing proves nothing about the run that passed.

**This release note does not tell you the results.** A note asserting its own gates passed is the
author's advocacy, which `core/REVIEW.md` § Cold review forbids handing a reviewer — and `README.md`
ships to every reviewer of every future release. The rig, its controls, and their complete output
travel with the changeset in the review packet, where a reviewer can attack them. **If you want to
know whether the checks passed, read the output, not this paragraph.**

**A third limit, and it is structural rather than fixable.** A reviewer of this repo holds no shell.
That means it cannot verify that any command output shipped alongside a change actually came from the
tree the change claims — so every such figure is a **declaration**, not evidence, however carefully it
is produced. `core/REVIEW.md` § Decorrelation already names the verifier for this class: *"the Owner
spot-checks the free pass … that human check is the verifier, not a hash."* **No amount of additional
text in a release note closes that gap, and pretending otherwise would be the exact over-claim this
release exists to remove.**

**Two honest limits on that machinery, because "proven" invites the question.** It is **not in this
repository** — it was built for this changeset and is not re-runnable by a later one without being
rebuilt; committing it would have added executable content to a release claiming to add none. And it
is **a strong check rather than a proof**: it abstains where it can detect ambiguity, but parts of it
decide heuristically, and it is only as good as the escapes its controls have found.

**The string-literal class is FIXED, not deferred — and the first draft of this release deferred it.**
Eight test titles carried narration. Editing them changes executable content, so an earlier cut
recorded them as a known gap and shipped without them. That was wrong: **recording a gap does not
close it**, and a release whose whole purpose is to make this repo's packets unframed should not ship
contaminating strings it could have removed. They now ride the release commit, whose tier
basis already covers string-literal edits. **The comment-only commit is untouched and keeps its
clean claim.**

**DECLARED RESIDUALS — what this release does not settle.** Listed because a reader who finds one of
these later should find it here first.

- **The narration rule is a sensor, not a proof.** Its second leg — *does this predicate a review of
  the material at hand?* — is a judgment, so the rule surfaces candidates and the dispositions are
  **declared**, then enforced mechanically against that declaration. It cannot establish that no
  contamination remains; it can only make every exclusion visible. The full per-site ledger ships with
  the changeset for exactly that reason.
- **This release note cannot fully satisfy the clause it serves.** `core/REVIEW.md` § Cold review
  forbids handing a reviewer the author's advocacy, and a release note describing a release is, on a
  strict reading, advocacy in a file every future reviewer receives. The verification claims are cut;
  what remains — what changed and why — is irreducible. **The real fix is an amendment to that clause
  distinguishing advocacy handed to a seat as INSTRUCTION from advocacy handed to it as the ARTIFACT
  UNDER REVIEW, and that amendment owes its own gate.** It is not made here.
- **The mechanical check is only as good as the escapes its controls have found.** Two were found on
  the shell path and answered by declining to check shell at all. On the JavaScript path a reviewer
  proposed a further escape — a mis-parsed regex desynchronising template state so that template DATA
  reads as a comment. **Six constructions of it were attempted; all six failed CLOSED** (one abstained,
  five raised the A-versus-B disagreement the design exists to raise), because desynchronised state
  makes the two proofs disagree rather than agree. **That is a refutation of the specific escape, not
  a guarantee that none exists**, and the distinction is the point.
- **Nothing here is independently verifiable by a reviewer of this repo**, because a reviewer holds no
  shell. Every count and result is a **declaration**. § Decorrelation names the verifier for this
  class, and it is a person, not a hash.

### Upgrading to v2.6.1

**`--force` is REQUIRED to receive it, and there is no reason to hurry.** Derived from what the diff
edits rather than assumed: this release touches `hooks/*.mjs` and `scripts/check-codex-hooks-armed.mjs`,
which an adopter does install — but it changes only their comments, so a stale copy behaves
identically to a fresh one. Nothing an adopter's controls *do* changes.

Both arms were checked against a tree adopted from v2.6.0, with the STALE direction observed first so
the clean direction meant something:

| Re-run | Installed hooks carry this release's text |
|---|---|
| plain `init` | **no** — `guard-cross-repo-writes.mjs`, `payload-targets.mjs` and `sensor-sweep-owed.mjs` all still the v2.6.0 text |
| `init --force` | **yes** — all three updated, and `.claude/hooks/` and `.codex/hooks/` verified byte-identical afterwards |

## What's new in v2.6.0 — a permission is not a rule

**An Owner asked what happened to three mandates — keep it succinct, avoid walls of text, use bullets
and tables — because they had stopped being followed.** The uncomfortable half of the answer was in
these docs. Two of the three *were* written down, and had been since v1.3: `core/OWNER_COMMS.md`
rule 1 carried *"Bullets and tables whenever they help"* and *"If they could reasonably reply 'give me
the short version', cut again"*.

**They were written as permissions, and permissions do not bind.** *"Whenever they help"* is a
licence to decide they do not; *"if they could reasonably reply"* is a test the writer grades. Worse,
both sat between two clauses pulling the other way — rule 1's *"completeness is a property of the
work, not the word count"* and rule 6's closing *"Being understood beats being brief"*. An agent
looking for permission to keep writing found it twice, in the rule that was supposed to stop it.

**So the fix is not a new rule. It is an observable condition, which is the thing the old text never
had.** Rule 9 says *a message past a few lines with no bullet, table or heading in it is not
finished* — a property of the message, not a judgment about the reader. A permission and an
observable condition are different artifacts, not two spellings of one, and that difference is the
whole finding. Rule 1 now points at rule 9 rather than permitting; rule 6 keeps *do not sacrifice
clarity for terseness* while denying that length is what delivers it; and the preamble states that
every rule binds **an ordinary chat reply exactly as much as a formal report**, which is where the
lapse actually happened — the long documents stayed compliant the whole time.

**Rule 9 points at `BULLET.md`; it does not restate it.** The kit's strongest structure rule already
lived in `.agents/skills/humanize/BULLET.md` — *"Default every set, comparison, sequence and status
to a bullet or a table"* — behind the `/humanize bullet` flag, loaded only when the Owner asked for
it. **A load-bearing rule in a layer the executor might never load is a rule that rots**, and rule 7
forbids copying it into the boot-read contract. One home, one pointer.

**What this release does NOT do, because the alternative is letting you infer otherwise.** The Owner
asked for three things. **This release ships doctrine for all three and a mechanism for none of
them — it adds no check at all.** Exactly one of the three has any mechanism and it is not new: the
size-mismatch check that has existed since v1.3 tests a narrow case of *"keep it succinct"*, and only
when the Owner asked a question of twelve words or fewer. **Walls of text and bullets-and-tables have
nothing.** The
**two** checks were designed for this release and both were dropped before it shipped. The
wall-of-text check has no calibratable threshold without a corpus of real messages to measure a
false-positive rate against. A rule-8 check was built, reviewed and withdrawn: its question is
countable, but its input is arbitrary prose whose shape-tail has no end — an unterminated fence and
an unclosed inline-code span each produced a false BLOCK, one found per review round. **A predicate
over an unbounded input space cannot be completed by widening**; it needs a bounded input or a real
parser. `PORTABILITY.md` states both in full, and a test pins the breakdown so a later edit cannot
quietly round it up.

**The sensor is UNCHANGED by this release** — byte-identical to v2.5.0. It still enforces nothing: it
fails open, it fires after the message is already sent, and it is dormant until you name your Owner.
That is not a caveat, it is what the thing is.

### Upgrading to v2.6.0

**`--force` is REQUIRED for this release**, and the requirement is *derived from what the diff edits*
rather than assumed: `git diff --name-only 344fff8..HEAD` shows v2.6.0 touches **two** surfaces an
adopter installs — the `[G]` template `templates/OWNER_COMMS.md.tmpl` and the `[P]` skill body
`skills/humanize/SKILL.md`. **`hooks/guard-owner-comms.mjs` is byte-identical to v2.5.0**, so the
sensor needs no upgrade at all. Everything else this release edits (`README.md`, `PORTABILITY.md`,
`tests/`) is kit-only and never installed.

**Both arms were executed against a tree adopted from v2.5.0 and then hand-edited**, with canaries
planted first so the blast radius is a measurement rather than an estimate — a hand-written Owner
paragraph in the `[G]` contract, a local edit in the `[P]` humanize body, and a local edit in
`core/WORKFLOW.md`, a `[P]` file this release never touches. **Every cell below was observed in that
run; none is inferred.**

| | plain re-run | `--force` |
|---|---|---|
| exit code | 0 | 0 |
| rule 9 in the `[G]` contract | absent | **present** |
| rule 9 miss in the `[P]` humanize body | absent | **present** |
| version stamp in the contract | `v2.5.0` | **`v2.6.0`** |
| hand-written Owner paragraph | kept | **gone** |
| `.bak` beside the `[G]` contract | not written | **written** |
| `[P]` body local edit | kept | **gone** |
| `.bak` beside the `[P]` body | none | **none** |
| `[P]` bystander local edit (`core/WORKFLOW.md`) | kept | **gone** |
| `.bak` beside the `[P]` bystander | none | **none** |
| `.claude/kit.config.json` contents | `{"executedPathDirs":["app"]}` | **`{}`** |

**A plain re-run exits 0 and ships none of it.** That is the failure mode worth naming: nothing warns
you, and the stamp still reads `v2.5.0`, which is the symptom you would eventually notice.

**On that last row, stated as what was observed rather than as what it implies:** the file is
rewritten to `{}`, so the `executedPathDirs` narrowing you passed at adopt time is gone. What that
means for the write guard's behaviour depends on how `bin/init.mjs` and the guard treat an absent
list — read them before relying on either reading. **Re-pass `--source-dirs` after forcing** and you
do not need to care which it is.

**Why, stated as the mechanism rather than as a file count** — the count varies with your tree, the
mechanism does not, and it is readable in `bin/init.mjs`. `[P]` files go through `copyGuarded`, which
has **no backup path at all**; the runs above confirm no `.bak` appears beside either `[P]` file.
`[G]` files go through `backupBeforeOverwrite`, which writes a `.bak` only when your content
**differs** from what init is about to generate. So the `[G]` contract is recoverable and the `[P]`
body is not, and **`--force` is not scoped to the files a release edits** — the bystander
`core/WORKFLOW.md`, which this release never touches, lost its local edit in the same run.

**After forcing:** diff `core/OWNER_COMMS.md.bak` and restore your own Owner paragraph, profile,
irreversible asset and shorthand rows; re-pass `--source-dirs`; and recover any `[P]` edits from git,
which is the only place they exist.

## What's new in v2.5.0 — the checks that run before the gate does

**Every rung in this kit reviews an artifact. Nothing ran before you decided what to review, or how.**
In the program that produced this release, a changeset whose final deliverable was **two prose
sentences at the lowest tier** consumed **four gate rounds and twelve reviewer verdicts**. None of
that was the reviews being too careful — every round found something real. The waste was running deep
gates on an artifact that a five-minute check would have reshaped or rejected first. Two such
checks now sit in the doctrine, each placed against the rule it completes rather than gathered into a
new section nobody would find.

**Enumerate the mandated rungs BY CITATION before the gate runs** (`core/WORKFLOW.md` § Gate). List
what *this* repo's doctrine mandates for the declared tier **and** the artifact's class — by file and
section, quoting enough of each clause to survive renumbering, because a line number alone is a moving
reference: an amendment inserting lines above a citation repoints it while the sender is fully
compliant. Prior rounds are never a reason to run a lighter gate. The rung most often missed is the
one a *general* tier row does not mention because a **narrower clause elsewhere adds it** — this kit's
own § Steer tier row says a T1 seat is cross-family "by default", while `core/REVIEW.md`
§ Decorrelation makes it cross-family *without exception* on any `core/` file. Two readings, one
mandate, and only the enumeration finds the second.

**Sweep by CLAIM — never by authorship or filename** (§ Gate, beside the dependency sweep it aims).
The pre-fold sweep was already mandated; what it was missing was a question. It is: which *other*
lines assert something this edit makes FALSE — same file, same section, and any sibling doc the same
changeset edits. Not which lines you wrote. And one claim has several spellings — a figure, its
unit-converted twin and the prose that paraphrases it are one claim in three renderings — so **a grep
proves a spelling, never a claim**, and an "absent" result earns one look at the raw material before
you believe it.

**Both say in their own text that no mechanism stands behind them,** and each names what it does not
cover: an unenumerated rung is indistinguishable from a discharged one until a seat runs it, and the
sweep does not reach a surface the changeset never edits. `guard-gate-ladder.mjs` surfaces the
declared tier's ladder and never denies; `sensor-sweep-owed` reminds you of exactly one rung, keyed
on a file's class rather than on the clause that mandates it. Nothing reads the rest. These are
disciplines, and they are cheap precisely because they are honest about being checklists.

### Upgrading to v2.5.0

**`--force` is REQUIRED for this release**, and the requirement is *derived from what the diff edits*
rather than assumed: `git diff --name-only 315bcb1..HEAD` shows v2.5.0 edits exactly one `[P]`
portable doc, `core/WORKFLOW.md`.

**Both arms were executed, not reasoned about.** Against a fresh adopter created by running
`bin/init.mjs --target .` from a clone of v2.4.0, with a hand edit **planted** in `core/OPERATE.md`
(a `[P]` file this release never touches) and another in `core/BINDINGS.md` (`[G]`), so the blast
radius is a measurement rather than an estimate:

- **`node bin/init.mjs --target .`** (plain re-run) → exit 0, init's own summary reads
  **`core/ method docs: 0 written, 9 kept`**, `core/WORKFLOW.md` unchanged at 16770 B (`wc -c`), and both new
  clauses absent (`grep -c` returned 0 for each). A plain re-run reports success and ships nothing.
- **`node bin/init.mjs --target . --force`** → exit 0, the summary flips to
  **`core/ method docs: 9 written, 0 kept`** — all nine rewritten, not only the one this release
  changes — `core/WORKFLOW.md` goes 16770 → 18949 B (`wc -c`), and `grep -c` returns 1 for each clause.
- The planted `[P]` edit in `core/OPERATE.md` was **destroyed, and no `.bak` was written for it.**

**Why, stated as the mechanism rather than as a file count** — the count varies with your tree, the
mechanism does not, and it is readable in `bin/init.mjs`:

- **`[P]` docs — the nine files the kit's own `core/` actually contains (`ls core/`) — are copied by
  `copyGuarded`,
  which has no backup path at all.** (`core/BINDINGS.md`, `REPO_INVARIANTS.md`, `SYSTEM_MAP.md` and
  `OWNER_COMMS.md` are *not* among them: they are `[G]`, generated from `templates/*.tmpl`. Those nine
  are exactly the "9 written" in init's summary line.) With
  `--force` it calls `copyFileSync` over your file. There is nothing to recover.
- **`[G]` generated files go through `backupBeforeOverwrite`, which writes a `.bak` only when the
  existing content DIFFERS** from what init is about to generate (identical content returns
  `not-needed` — nothing to preserve). So which `[G]` files leave a backup depends on which ones you
  had diverged, and counting `.bak` files in someone else's tree tells you nothing about yours.

**Scope of that claim:** it is what this version's init did to an adopter of this shape, built from
v2.4.0. It is not a general statement about `--force` in every release or every tree — re-derive it
for yours.

**The consequence, stated in the direction that costs you something: hand edits in any `[P]` `core/`
doc are lost silently and are not recoverable from init.** Only `[G]` files leave a handle. Before
upgrading, write down every `[P]` divergence your repo carries and why; after upgrading, re-apply each
and verify byte-for-byte. For `[G]` files, read the `.bak` rather than trusting that the regenerated
file preserved what a human wrote there.

## What's new in v2.4.0 — the pre-send verification rung, and the control that makes it bite

**`/orchestrate` shipped a method in which the orchestrator's own outbound text was the one artifact
nothing checked.** Briefs, rulings and GO asks carry numbers, citations and claims about frozen
documents — and they reach the artifacts they authorise before any seat sees them. Two independent
programs produced the same defect class repeatedly inside a single day: a count asserted over a
table that contradicted it, a budget asserted from a heuristic, a date asserted without opening the
section cited, an elapsed time off by an order of magnitude, a stale premise ratified into a
mis-scoped carve-out. One `grep -c`, or one opened line, would have killed each. Every one was
caught late — by a worker's raw look or the Owner's — never by anything checking the outbound text.

**The doctrine (`PROTOCOLS.md` § Coordination), in one line each.** Verify a load-bearing dispatch
BEFORE you send it: every citation opened at its line, every number recomputed by execution. Scope
it to load-bearing dispatches — briefs, rulings, GO asks — and no wider, because a rule that taxes
every status message is one nobody can afford, and an unaffordable rule gets switched off. A brief
POINTS at a landed form and its line; it never DICTATES wording, which is unreviewed authoring
smuggled in with the orchestrator's authority. Cold seats stay reserved for orchestrator-authored
doctrine; a brief gets the rung, not a seat.

**And because a prompt is not a control, the rung ships with one.** `hooks/guard-brief-rung.mjs` is
a PreToolUse guard that denies a brief write or a cross-session send unless a verification sidecar
(`.claude/brief-rung.json`) is fresh, names THIS session, names THIS dispatch, and carries at least
one executed check — a command AND its captured output. A send that is genuinely not load-bearing
may declare `{"class":"status"}` instead, and that declaration is LEDGERED for the Owner's
spot-check: the guard does not decide what is load-bearing, because that is a semantic call a hook
must not make for its consumer (`core/INVARIANTS.md` rule 1).

**The same guard also gates SOURCE writes** once a repair program is live, where the controller is on (`repairController: true`, or the key absent beside a repair ledger) — a scope worth stating
plainly, because it is the half most likely to block you. While a gate round stands at NO-GO with
disposition REMEDIATE and no eligible recorded close, a write to a path that repair claimed is
admitted only from a session holding a verified worker receipt. Every other disposition holds
nothing: a NO-GO dispositioned DEFER, DECLINE, ESCALATE or NOTE authorizes no repair, so it binds no
worker and owns no path. When a repair is abandoned, it is CLOSED by an **eligible close** — a pair of ledger rows whose
conditions are defined in exactly one place, beside `deriveRepairState`'s post-pass in
`hooks/repair-dispatch-state.mjs`. Read them there; summarising them here is how six review rounds
were spent. Never unstuck by deleting the ledger, which throws away the history that says what was
authorized. What this level should carry instead of a summary is the LIMIT: the eligibility test
reads ledger rows, and nothing in this kit authenticates the actor behind one. The ledger records,
it does not deter — what a close buys over a deleted ledger is a row naming the round, the reason,
and the authorization it claims.

**One ritual authorizes one dispatch**, because freshness and target-binding together still let a
SECOND dispatch to the same target ride the first ritual — and that repeat is the dangerous one,
carrying text the original checks never saw. Consumption is a property of the AUDIT TRAIL: each
attempt appends a row carrying a unique token and then reads back, the first row bearing that nonce
wins; a loser's attempt row stays in the trail and gains an explicit refusal row on top whenever the
trail is writable (if that second append fails the call still denies, and the row stands unresolved). No lock, so nothing to leave behind —
and the atomicity is the ledger's own, so the kit takes on no new platform assumption. Residual,
named: a process killed after its row lands burns that nonce without dispatching, and the cure is
re-running the rung. The ledger row records the declared class and the target in clear text, never
hashed, because its named consumer is the Owner's spot-check. That ledger **records; it does not
deter**: an orchestrator who declares everything `status` is not stopped mechanically, exactly as
`exempt` is not, and the compensation is that each declaration is a row a human can count.

**Its limits ship with it, in the deny text an author actually reads.** It proves a session- and
dispatch-bound RECORD of checks EXISTS — not that the commands were ever run, and not that they were
the right ones. Nothing executes a receipt or compares it to reality, so a fabricated sidecar
satisfies it: what it buys is a raised cost and an auditable trace, never impossibility. Saying
instead that it "proves the ritual ran" would be the very over-claim the rung exists to catch, so
the control does not say it. It is TOOL-BOUND — a shell redirection writes a brief without
passing it, exactly as every sibling guard is bypassed. It is a TRIPWIRE, not a floor. Its
cross-session SEND half binds a `…send_message` tool the Claude harness has and Codex does not, so
in the Codex lane that half is inert BY ABSENCE while the brief-write half binds through the shared
envelope grammar — stated in `PORTABILITY.md` rather than left to an adopter to infer.

**This release also corrects a sentence it falsifies.** `/orchestrate` shipped a blanket claim that
none of its rungs were enforced. One now is, so the body states exactly how much is — one rung, and
no more — and the retracted spelling joined the cross-surface retraction test — the maintenance rule v2.3.0 shipped, applied to the first
claim that came due under it. A pre-existing miss went with it: `PORTABILITY.md` had understated the
Codex registration since v2.2.0, naming the write guards and the gate-ladder sensor while omitting
the two `apply_patch` sensors that release registered.

## What's new in v2.3.0 — `/orchestrate`, the method for work too big for one thread

**The kit could gate a changeset but said nothing about running a PROGRAM.** Everything shipped so
far assumes one thread building one thing. The method that produced the last seven releases is
different: an Owner who holds intent and the merge-GO, an orchestrator session that briefs and
fold-checks and never merges, and one worker per changeset that owns its own gate ladder. That
split was carried in a private note and re-derived by hand for every chip. `/orchestrate` is it,
written down.

**What it says, in one line each.** One chip = one changeset = one version, in its own session, run
in a stated order — one way only, since a session can ship a second version when post-merge
execution finds a defect. The GO belongs to the Owner alone — and it may come straight to a worker, which
outranks any routing preference. **A GO ratifies a specific artifact**: if the changeset gains a
commit afterwards it is void until re-confirmed, and heads are pinned by SHA because a chip's branch
can fork mid-life. Before writing, a chip looks for competing writers in the repo's **lane
declarations** — not a list of sessions, which reports liveness and not intent, and which called a
repo single-writer while two lanes were committing to it. That check finds writers who **declared**;
an undeclared lane is invisible to it, so it is a check and not a proof, and the unclear case fails
closed into a private worktree.

**Two reference layers.** `CHIP_BRIEF.md` is what a worker is handed — nine sections, and the three
failures worth designing against (a re-presented brief carries stale facts; verbatim is not safe by
default; adapt the remedy to the target's defect surface). `PROTOCOLS.md` is a **bank**: every rule
with the incident that bought it, anonymised — the freeze that took three violations to stick, the
probe that certified a mechanism it never observed, the waiter that matched its own shell, the
merge proof that is permanently false for squash merges.

**Read the limit it states about itself.** The METHOD is portable; the PLUMBING is not. Clickable
task chips and cross-session messaging are harness features this kit does not ship and does not
assume, so the body names a degraded mode — a shared append-only record, briefs as files, consults
as entries in it — and says plainly that what degrades is latency, not the role split. **Nothing in
the skill is enforced**, and it says so: no control counts rounds, reads a freeze, or checks who
gave a GO. The kit still ships controls for the task-lane declaration and the commit floor — with
the lane, trust, fresh-clone and `--no-verify` limits PORTABILITY has always named.

**Also fixed, and it is the same class the last release shipped:** `PORTABILITY.md`'s `[P]`
inventory — the adopter-facing list of what gets copied verbatim — never gained `/sweep` when
v2.2.0 shipped it, so for a whole release the document was wrong about the tree it describes.
Adding a skill is precisely when nobody re-reads that line, so `tests/orchestrate-skill.test.mjs`
now derives the list from disk and reddens if any shipped skill is missing from it.

**The tests are doc pins, and the sentence pins are self-canaried.** A pinning assertion is
decoration when its spelling occurs innocently elsewhere in scope, so every pin routed through the
`pin()` helper strikes its exact phrase and fails unless the strike turns it red — a phrase
occurring twice is reported as a DEAD PIN rather than passed. **The structural assertions (the
reference-layer pointers, the `[P]` enumeration) do not carry that canary**; they are covered by the
mutation battery instead, which is a build-time rig and not part of `npm test`. Mutations against
the shipped text all killed, against a green positive control. Three gaps were found that way and
fixed: a pointer assertion a bare filename satisfied after the loadable path was deleted; an
enumeration check that searched a broad slice rather than parsing the list, so a reshaped inventory
could stay green; and the helper's own canary, which in its first draft stripped every occurrence
and so could never fire.

**Upgrading: a plain `init` re-run — do NOT pass `--force`.** *(historical — since v2.16.0 a plain rerun over differing mechanism files exits 1 naming `--force`; see the v2.16.0 upgrade section)* This release adds files and edits
nothing an adopter already has, so a plain re-run ships the repo-local half in full: the body, both
reference layers and the Claude shim all land, and a hand-edited `[P]` file is preserved (executed
on an adopter created from v2.2.1). `--force` would buy nothing here and **destroys hand-edited
`[P]` content with no `.bak`** — also executed.

**One qualification.** The Codex prompt installs into
a **user-global, flat** prompts directory shared by every repo, and `init` never overwrites a file
it did not write that run. So if a file named `orchestrate.md` already sits there, the plain re-run
**keeps yours and the Codex prompt does not land** — `init` says so on stderr (`! exists, kept`),
and it is the one asset whose delivery a plain re-run cannot promise. Read that line, and if it
names `orchestrate.md`, rename your file or pass `--codex-prompts-dir` at a directory you control.

# workflow-kit — v2.2.1

## What's new in v2.2.1 — a hotfix, and the check that should have caught it

**`sensor-sweep-owed` was inert in every adopter tree.** v2.2.0 shipped it importing
`"../scripts/check-doc-size.mjs"`. In the **kit** tree `hooks/` and `scripts/` are siblings, so that
resolves. In an **adopter** the hook installs to `.claude/hooks/`, where `../scripts/` means
`.claude/scripts/` — which does not exist. Every governed write in every adopted repo hit
`ERR_MODULE_NOT_FOUND`: the sensor printed a stack trace instead of its reminder, and never ran the
check it exists to run. `sensor-mutation-owed` was unaffected — it imports only a sibling in its own
directory.

**Fixed** by loading the module at runtime from the **project root**, where `scripts/` sits in both
layouts, and by **degrading instead of crashing**: if the module cannot be loaded the sensor keeps
its skill-path coverage, says once on stderr that the `CLASS: BINDING` half did not run, and still
exits 0. A top-level static import made that fallback unreachable — the failure happened before any
of the file's own error handling could run.

**Why nothing caught it, since that is the part worth keeping.** Every observer stood in
the kit tree, where the path works: the unit tests import from the kit checkout, and the
generated-adopter check verified **presence and registration** — never **execution**. v2.2.0's own release notes warn that an installed-but-unregistered hook is
inert; this shipped one that was installed, registered, and crashing, which is the same failure one
door over. Post-merge verification *by execution* is the only step that could have caught it.

**The real deliverable is the missing test**: `tests/sweep-sensor.test.mjs` now adopts into a scratch
repo and **runs both installed hooks from their installed location**, asserting exit 0, no
module-resolution error, no degradation, and that the sweep sensor actually emits on a governed
`CLASS: BINDING` doc and stays quiet on ordinary code. Proven against the defect: restoring the
v2.2.0 import turns it red.

**Upgrading:** `--force`, as for any `[P]` control change — and re-grant Codex hook trust afterwards,
since editing a hook disarms it until re-approved.

# workflow-kit — v2.2.0

A portable, versioned kit for building **production-critical systems with AI agents** under tiered,
decorrelated, fail-closed gates. It is the extracted, stable method + enforcement controls from a repo
that used it in anger for months (Workflow v2, Phase 6). **Pin a version; diff when you upgrade.**

## What's new in v2.2.0

**The gating doctrine catches up with what months of running it actually taught — and the two habits
that kept failing get an external trigger instead of a rule.**

- **Gemini reviews DESIGNS, not diffs.** The routing table is now keyed on who BUILT the change, and
  both lanes point the cross-family lens at the design-as-contract. Two measured reasons: transport
  reliability is a function of payload size and code gates are always large (a 461 KB code-mode run
  echoed 15 of 16 canaries — the tail and the receipt absent — and still emitted a confident,
  specific `NO-GO` from a partial read), and code mode was the lower-yield lens besides. Code mode
  survives as a **documented escape** inside the inline envelope, not as the standing route.
  **The release says plainly that this REDUCES cross-family coverage of the code** rather than
  calling the new shape equivalent, and names what a design lens cannot catch: an implementation
  defect with no design-level shadow. It also carries the **precondition** — the Codex cold panel
  must run through a guarded site, or the route quietly collapses to one family with every box ticked.
- **The frontier tier is capped at ONE firing per changeset**, "changeset" meaning the task rather
  than the file version, so re-freezing after a fix does not mint a second allowance. Default
  consumer is the fold-check on a remediation delta; discretionary consumers **compete for that one
  budget and are never additive**; the round-3 escalation, an Owner-initiated review, and the pinned
  decider seat sit outside it. Round-3 escalation is now **one rung, folded, on a mechanical
  trigger** — worst case two firings, and only where one finding-class has failed twice.
- **Rung ORDER binds** (`core/WORKFLOW.md` § Steer): the budget-free rungs run first, including one
  cross-family firing on the contract **before any code exists**, and the discovery rung runs `free`.
  The clause says which of its two rules is mechanically checkable and which is self-report only,
  rather than implying both are covered.
- **The alias-entitlement trap.** An entitlement error is not a reviewer verdict — and whether you
  retry at all depends on *which* id failed. There is no blanket retry, and it is never a pass.
- **`/sweep` — enumeration becomes a sensor's job.** `scripts/sweep.mjs` asks ONE mechanical question
  over an EXPLICIT file list at a cheap read-only seat, with a **wrapper-verified denominator**: the
  wrapper proves each file readable itself and fails the run unless every readable file comes back
  `scanned`. The per-file status is still the model's attestation, and the docs say so — **a
  zero-finding sweep is not a clear.** The kit hardcodes no model id; bind the seat with `--seat` or
  `sweepSeat` in `.claude/kit.config.json`, and a run with no seat fails closed.
- **Two PreToolUse sensors, because self-keyed triggers fail and externally-forced ones work.**
  `sensor-sweep-owed` fires when you are about to edit a `CLASS: BINDING` document or a skill body
  and reminds you the pre-fold dependency sweep is owed. `sensor-mutation-owed` fires when you are
  about to edit a check, a gate hook, or a control's test, and demands **both** polarities — a
  planted case that reddens AND a clean case that stays green, because fixing a false CLEAR is how a
  false FAIL gets minted. Both **print and never deny**, keep no state, and say outright that they
  cannot tell whether you ran anything.
- **A retired control, recorded so it is not rebuilt.** Commit-time gate-adjudication records were
  built, NO-GO'd twice and discarded: round counting is a *conversation* fact, not a *tree* fact, and
  the measured refutation was one permit followed by 8 accepted commits with zero dispositions. It is
  why `core/WORKFLOW.md` said no hook counts rounds *(historical — since v2.16.0 the controller WALLS a recorded program's rounds from its ledger: recorded transitions, never inference from the tree)*, and it bounds what `pre-commit` may claim: **a
  commit-time hook is a tripwire for forgetting, never a boundary.**
- **Two stale claims corrected while in the neighbourhood.** `core/WORKFLOW.md` said the gate-ladder
  sensor was "Claude lane only" — it has registered in **both** lanes since v2.1 — and described the
  `exempt` tier as honoured when the hook deliberately does not honour it (honouring it would route
  to a *lower* tier, i.e. fail-open in a sensor).

**What this release deliberately does NOT ship.** The originating repo's census fix, which taught a
checker to count untracked files. Its census enumerated with `git ls-files`, so a file being ADDED
was invisible during its own build. **This kit never had that defect** — its checkers walk the
filesystem — so porting the fix would have been porting a remedy for a defect that is not here. What
ships instead is a **characterization test** pinning the filesystem enumeration, so a future refactor
to `git ls-files` reddens rather than silently reintroducing it.

### Upgrading to v2.2.0

**`--force` is REQUIRED for the doctrine, and this one is unusually easy to half-do.** Derived from
what the diff edits, and **executed both ways against a real v2.1.1 adopter** rather than assumed:

| Re-run | New sensors + `/sweep` installed and REGISTERED | Edited `[P]` core docs (`GATES` · `WORKFLOW` · `REVIEW`) |
|---|---|---|
| plain `init` | **yes** (new files; `settings.json` registrations merge) | **NO — exits 0 having shipped none of the doctrine** |
| `init --force` | yes | yes |

**That split is the hazard.** A plain re-run leaves you with sensors that fire correctly and cite
`core/WORKFLOW.md` § Gate and `/sweep` — while the WORKFLOW clause they point at is still the v2.1.1
text that does not contain it. The machinery arrives without the doctrine that explains it. Use
`--force`, or expect a reminder that references a rule your tree does not have.

**`--force` is GLOBAL, and its costs are unchanged from v2.1.1** — re-read that section below before
running it. In short: every `[P]` file that run installs is overwritten with **no `.bak`**;
`.claude/kit.config.json` is rewritten from the flags you pass **this** run, so omitting a family flag
you originally adopted with resets `executedPathDirs` to `{}` and **widens** the write guard; the
`[G]` files (`AGENTS.md`, `CLAUDE.md`, `core/OWNER_COMMS.md`) are regenerated with a `.bak` and your
hand-written paragraphs go back to placeholders. **Commit before you run it.**

**⚠ `--force` DISARMS the Codex lane until you re-grant trust.** This release edits the hook set, and
Codex re-arms its review prompt whenever a hook's contents change — an upgraded hook is skipped
**silently** until a human approves it in an interactive session. Migration order is therefore:
**upgrade → re-grant hook trust interactively → run the arming probe.**

**Verify it landed — a green `init` exit is not evidence:**

```bash
test -f core/GATES.md || { echo "FAIL no GATES doc"; exit 1; }
grep -q 'GEMINI REVIEWS DESIGNS, NOT DIFFS' core/GATES.md || { echo "FAIL routing reversal absent — did you use --force?"; exit 1; }
grep -q 'CAPPED AT ONE FIRING PER CHANGESET' core/GATES.md || { echo "FAIL frontier cap absent"; exit 1; }
test -f core/WORKFLOW.md || { echo "FAIL no WORKFLOW doc"; exit 1; }
grep -q 'Rung ORDER binds' core/WORKFLOW.md || { echo "FAIL rung-order rule absent"; exit 1; }
test -f .agents/skills/sweep/SKILL.md || { echo "FAIL /sweep body missing"; exit 1; }
test -f .claude/hooks/sensor-sweep-owed.mjs || { echo "FAIL sweep sensor missing"; exit 1; }
grep -q 'sensor-sweep-owed' .claude/settings.json || { echo "FAIL sensor INSTALLED but NOT REGISTERED — inert"; exit 1; }
grep -q 'sensor-mutation-owed' .claude/settings.json || { echo "FAIL mutation sensor not registered"; exit 1; }
echo "v2.2.0 verified — if you use the Codex lane, re-grant hook trust and re-run the arming probe"
```

Existence is tested **before** content, and the registration is checked separately from the file: an
installed-but-unregistered hook is on disk and inert, which is the failure this kit has shipped once
already.

## What's new in v2.1.1

**An ask stops hiding in a paragraph.** `core/OWNER_COMMS.md` gains an **eighth rule**: any question
for the Owner, any recommendation, and any decision they have to make appears **bolded, on its own
bulleted line, with a labeled lead** — `**QUESTION:**`, `**RECOMMENDATION:**`, `**DECISION NEEDED:**`, `**ACTION NEEDED:**`.
Prose may still explain; the ask itself has to be findable by skimming alone. The failure it names is
specific and common: a well-written report that answers first, defines its terms and gives the
background, and then buries the one sentence the Owner has to act on in the middle of paragraph four.
Skim-findable or it is not formatted.

`/humanize` gains the matching miss — **a buried ask** — so the repair pass looks for it alongside the
seven it already checked. Nothing else changes: no new machinery, no control, no flag. The sensor
`guard-owner-comms.mjs` does **not** check rule 8, and `PORTABILITY.md` now says so in the same breath
as the rules it cannot check, with the distinction kept honest — five of those rules are out of a
sensor's reach, this one is merely unbuilt.

### Upgrading to v2.1.1

**`--force` is REQUIRED this release.** Derived, as always, from what the diff edits rather than from
habit: v2.1.1 changes two files you already have — the `[G]` `core/OWNER_COMMS.md` and the `[P]`
`.agents/skills/humanize/SKILL.md` — and `init` never overwrites a file it did not write in that run.
Executed both ways against a real v2.1.0 adopter: a plain re-run **exits 0 having shipped nothing** —
no rule 8, no `/humanize` line, and the doc still stamped `v2.1.0` — while `--force` lands both.

**`--force` is GLOBAL. It is not scoped to this release's two files.** It overwrites **every `[P]`
file that run installs** — the `core/*.md` method docs, the hooks, `scripts/`, `commands/`, `skills/`,
the shims, `agents/`, and the user-global Codex prompts — **with no `.bak` at all**, so any local edit
to those is recoverable only from git. (*That run* is the qualifier that matters: `--force` does not
choose WHICH assets are installed, your flags do. `--skip-codex-prompt`, `--skip-codex-lane` and a
missing `--with-gate-runners` each leave a family out entirely, so it is untouched rather than
protected.) It also rewrites `.claude/kit.config.json` from the flags you pass **this** run: omit the
`--source-dirs` (or other family) flags you originally adopted with and `executedPathDirs` resets to
`{}`, which **widens** the write guard until you restore it. All of this is executed, not inferred,
and pinned by test: a `--force` re-run on an adopter carrying hand-edited `[P]` files destroys them
with no backup and resets a configured `executedPathDirs: ["app"]` to `{}`. (`kit.config.json` and
the `[G]` files do get a `.bak` — but only when their new content actually DIFFERS; identical content
is rewritten with the same bytes and gets none.) *(Historical note — superseded in v2.16.0:
`--force` now backs up EVERY differing file it overwrites to `<file>.bak`, refuses any overwrite
whose backup cannot be taken, and counts each refusal into a nonzero exit. The sentences above
record v2.1.1 behavior. The `executedPathDirs` reset survived that release and bit a real adopter;
**the installer no longer allows it** — `--force` REFUSES the `kit.config.json` rewrite unless every
family the existing file already holds is named on that command line, leaving the file byte-for-byte
unchanged and exiting nonzero with the missing families and the flag that fills each.)* **Commit
before you run it.**

**What it costs for this release's own two files.** `core/OWNER_COMMS.md` is regenerated from the
template, so your `{{OWNER_PROFILE}}`, `{{IRREVERSIBLE_ASSET}}` and shorthand rows are replaced by
placeholders again. The previous file is saved to `core/OWNER_COMMS.md.bak`, `init` prints that path,
and it separately warns that the doc is ARMED with unfilled placeholders — but the sensor's shorthand
coverage is gone until you re-apply from the `.bak`, and a sensor that fails open reports nothing when
it does. The `[P]` `/humanize` body is overwritten with **no** `.bak`, which is intended: it is the
kit's file, not yours.

So there are two honest paths, and for a repo whose Owner doc is heavily hand-written the second is
smaller:

1. **`--force`** — re-run `init` with **every** flag you originally adopted with, the family flags
   included, plus `--force`. Then re-apply your profile, irreversible asset and shorthand rows from
   `core/OWNER_COMMS.md.bak`, and diff your `[P]` files against git rather than trusting the exit code.
2. **Hand-add rule 8** — paste the rule below into your `core/OWNER_COMMS.md` after rule 7, replacing
   `<Owner>` with your Owner's name, and paste the `/humanize` bullet into
   `.agents/skills/humanize/SKILL.md`. `--force` has no per-file form — it applies to everything that
   run installs — so for a customized adopter this is the smaller operation, and it is not
   second-class: nothing mechanical reads the rule count.

```markdown
8. **Questions and recommendations never blend in.** Any question for <Owner>, any recommendation,
   and any decision they must make appears **bolded, on its own bulleted line, with a labeled lead** —
   `**QUESTION:**`, `**RECOMMENDATION:**`, `**DECISION NEEDED:**`, or `**ACTION NEEDED:**` — never buried mid-paragraph.
   Prose may explain; the ask itself must be findable by skimming alone. If <Owner> could scroll past
   it without seeing it, it is not formatted.
```

…and, in `.agents/skills/humanize/SKILL.md`, after the "Jargon, long sentences, bloat" bullet:

```markdown
- **A buried ask** — a question, recommendation, or decision left mid-paragraph, unbolded (rule 8):
  pull it out, bold it, label it.
```

**Verify it landed — a green `init` exit is not evidence:**

```bash
test -f core/OWNER_COMMS.md || { echo "FAIL no Owner contract"; exit 1; }
grep -q 'DECISION NEEDED' core/OWNER_COMMS.md || { echo "FAIL rule 8 not in the Owner contract"; exit 1; }
test -f .agents/skills/humanize/SKILL.md || { echo "FAIL humanize body missing"; exit 1; }
grep -q 'buried ask' .agents/skills/humanize/SKILL.md || { echo "FAIL /humanize still checks seven misses"; exit 1; }
echo "v2.1.1 verified — if you used --force, now diff core/OWNER_COMMS.md.bak and restore your own paragraphs"
```

Existence is tested **before** content: `grep` against a missing file exits non-zero for the wrong
reason, and a `!`-negated check would read that as clean.

## What's new in v2.1

**The Codex lane gets real write-time enforcement — and one command to prove it is on.** v2.0 measured
why a *port* was impossible: a Codex write carries no `file_path`, so the existing guards would either
allow everything or block everything. v2.1 ships the control those findings called for.

- **One guard file, both lanes, branching on payload shape.** `init` installs the same hooks to
  `.claude/hooks/` and `.codex/hooks/` — byte-identically — and registers them per lane. There is no
  Codex *copy* of a guard to drift out of date, which is precisely how the origin repo's Codex hooks
  rotted 48 hours out of step with their Claude twins without anyone noticing.
- **A real patch-envelope parser** (`hooks/payload-targets.mjs`) gating **every** target in one
  `apply_patch` call — including **both endpoints of a rename**, since `*** Move to:` can carry a file
  out of a gated directory as easily as into one. An envelope it cannot fully account for is
  **denied**, never partly trusted.
- **The registration uses the canonical Codex tool names** (`apply_patch`, `Bash`) — the names every
  captured payload actually carries. The accepted `.codex/hooks.json` schema was determined by
  **executing** Codex's own parser, which rejects the Claude-shaped file outright. (v2.0 said the
  Claude matcher spelling "matches nothing" in Codex; that was contested with an alias claim this
  work could not reproduce, so `PORTABILITY.md` now records it as open. The canonical
  names are correct either way.)
- **A narrow, deliberate polarity change.** `guard-cross-repo-writes` used to `exit 0` whenever it
  found no target. That is invisible in the Claude lane and a total fail-open in the Codex lane, where
  *every* write lands in that branch. It is now three named classes: extractable ⇒ gate ·
  **write-shaped-but-unreadable ⇒ DENY** · no write intent ⇒ exit 0. A test executes the shipped guard
  and the retained v2.0 guard side by side over one corpus and proves **no Claude-lane decision
  changes** except on payloads the harness cannot produce.
- **One ledger row per target.** A five-target envelope writes five rows, in the v1.6.1 row shape,
  with no new fields. A patch applies as a unit, so one denying target denies the call — and every
  row records that, rather than claiming a permission that was never exercised.
- **`node scripts/check-codex-hooks-armed.mjs` — the arming probe.** It reports **ARMED** only on the
  guard's *own* signature (a new ledger row), never by inferring "blocked" from "the file is missing";
  an earlier design did the latter and certified hooks that were provably untrusted, because Codex's
  own sandbox had refused the write and Codex's narration misattributed it. Exits: armed 0 · not
  armed 1 · not installed 2 · `codex` CLI absent 2 · **nothing-was-tested 2** — every 2 an
  **abstain, never a pass**. That last exit exists because running the probe for real caught it
  calling a provably-armed lane UNGUARDED: Codex had read the repo's own `AGENTS.md`, declined on an
  identity precondition, and never attempted the write, so no hook could fire. It now tells "the
  guard did not stop it" apart from "nothing was tried" and abstains on the second.

**Read this part before you tell anyone the Codex lane is guarded.** The guards are
**installed · fail-closed by design · INERT unless your Codex run carries hook trust.** Codex will not
run a repo's hooks until a human approves them in an **interactive** session, and `codex exec` skips
unapproved hooks **silently** — no prompt, no warning, no exit-code change. The kit will never grant
that for you: it does not write Codex's trust store and does not use
`--dangerously-bypass-hook-trust`, because automating another tool's consent is forging consent, and
that flag would arm every hook from every source. **And the guards bind write *tools*: a Codex write
issued through a plain shell command is invisible to them, which in that lane is a main road, not a
corner case.** `.githooks/pre-commit` is still the only floor every writer converges at.
`PORTABILITY.md` § The enforcement asymmetry is the full account.

**Corrected from v2.0:** a repo-level `.codex/agents/` **is** a real Codex discovery root — v2.0
recorded, against its own artifact, that it might not be and that the shipped cold-review seat could
be inert. Executed since: Codex parses `.codex/agents/*.toml` and reports a malformed one, and the
kit's shipped template is valid to that parser.

### Upgrading to v2.1

**`--force` is REQUIRED this release**, and the reason is mechanical rather than habitual: v2.1
**edits `[P]` files you already have** — all three guard hooks — and `init` never overwrites a file it
did not write in that run. (v2.0's note said the opposite, correctly, because *that* release added
only new files. The rule is derived per release from what the diff actually edits; do not carry either
instruction forward.)

Executed against a real v2.0 adopter, a plain re-run leaves the lanes **split**: `.claude/hooks/`
already exists so its guards are kept at v2.0, while `.codex/hooks/` is brand new so its guards are
written at v2.1. `init` now **detects that split and warns**, naming the files and the fix — but it
still exits 0, so read the output.

1. **Re-run `init` with your original flags plus `--force`.** It overwrites the `[P]` guard hooks with
   this version. Note what `--force` costs elsewhere: your `[G]` files are regenerated from templates,
   so hand-authored content in `core/OWNER_COMMS.md` and any families you hand-added to
   `.claude/kit.config.json` are replaced. Both are backed up to `.bak` first and warned about — but
   check them afterwards rather than trusting the exit code. (Hook files are `[P]` and are overwritten
   with **no** `.bak`; that is intended — they are the kit's, not yours.)
2. **Re-grant Codex hook trust, interactively.** An edited or upgraded hook is marked CHANGED and is
   **DISARMED** until a human approves it again. Run `codex` in the repo once and answer "Hooks need
   review" with "Trust all and continue". Order matters: trusting before upgrading arms the old file.
3. **Verify:** `node scripts/check-codex-hooks-armed.mjs`. Exit 0 is ARMED; **exit 2 is an abstain,
   not a pass.**

**Verify it landed — a green `init` exit is not evidence:**

```bash
test -f .codex/hooks.json || { echo "FAIL missing Codex registration"; exit 1; }
test -f .codex/hooks/payload-targets.mjs || { echo "FAIL Codex guards not installed"; exit 1; }
test -f scripts/check-codex-hooks-armed.mjs || { echo "FAIL arming probe not installed"; exit 1; }
grep -q apply_patch .codex/hooks.json || { echo "FAIL registration uses the wrong tool names"; exit 1; }
diff -r .claude/hooks .codex/hooks || { echo "FAIL the two lanes have drifted — re-run init --force"; exit 1; }
echo "v2.1 adopt verified — now grant hook trust and run scripts/check-codex-hooks-armed.mjs"
```

Each check tests existence **before** content: a `grep` against a missing file exits non-zero for the
wrong reason, which a `!`-negated check would read as clean. The last line is deliberate — the checks
above prove the files are *installed*, which is not the same as *armed*, and only the probe answers
that. (If you passed `--skip-codex-lane`, none of these apply: that flag omits the Codex guards, the
registration and the probe, and `init` says so.)

## What's new in v2.0

**The enforcement asymmetry is now MEASURED, not assumed — and it is worse than the caveat said.**
Every version through v1.7 told you the PreToolUse guards bind only the Claude lane. That was an
inference from how the guards are registered. v2.0 replaces it with executed findings against a real
`codex-cli` (0.146.0-alpha.9.2, measured 2026-08-04). The conclusion held; the reasons did not survive
contact. **The full account is `PORTABILITY.md` § Why the Codex lane is unguarded — read it before you
describe your Codex lane to anyone.** The headlines:

- **The origin repo's Codex hooks never ran — not once.** Two independent reasons, either sufficient:
  their matchers (`Write|Edit|MultiEdit|NotebookEdit`) name tools **Codex does not have** (it writes
  via `apply_patch` and runs commands via `Bash`), and hook **trust was never granted**. Those files
  were also gitignored, so they were never committed, reviewed, or run in CI.
- **A Codex write carries no `file_path`.** It is a patch envelope that can add, update, delete and
  rename several files at once. Ported unchanged, `guard-cross-repo-writes` would take its no-target
  branch and **allow everything** — an installed control that silently permits — while
  `guard-lane-authoring` would deny *every* write including docs. So v2.0 ships **no Codex hooks at
  all** rather than a port that manufactures assurance.
- **Codex hooks are trust-gated, and the skip is SILENT.** Codex will not run a repo's hooks until a
  human approves them in an **interactive** session. In `codex exec` — the mode the kit's own gate
  runners use — an unapproved hook is skipped with no prompt, no warning, and no exit-code change.
  This is a platform property: it will apply to *any* Codex hook you install, ours or yours. Never
  reach for `--dangerously-bypass-hook-trust`; assume unarmed until you have watched one fire.
- **Shell writes are a main road in the Codex lane**, not the footnote they are in the Claude lane.
  Asked only to create a file, Codex reached unprompted for a shell command that MUTATED it
  (`truncate …`, receipt retained in `acceptance/fixtures/codex-payload-samples.mjs`). No PreToolUse
  write guard sees that.
- **The `.githooks/pre-commit` floor remains the only harness-agnostic mechanical floor.**
  Unchanged, and now load-bearing for a documented reason rather than by default. It is deliberately
  not called a *guarantee*: it is silently absent on a fresh clone until `core.hooksPath` is
  configured, and `--no-verify` bypasses it.

A kit-built Codex-lane guard, designed around the payload shape measured here, is **in flight as its
own gated changeset**. It is not in v2.0, and nothing in v2.0 depends on it.
**↑ Superseded at v2.1: that guard SHIPPED — see "What's new in v2.1". The trust gate, the silent
skip and the shell-write road all still apply to it, which is why they are stated above as platform
properties rather than as v2.0 limitations. Two v2.0 sentences are now wrong and are corrected there:
"v2.0 ships no Codex hooks at all" describes v2.0 only, and the Codex-lane `.codex/` files are no
longer all conveniences — the guards and their registration are controls.**

**BREAKING — `init --risk-tokens` is REMOVED.** Deprecated at v1.5.0 when the cost-inversion `lane`
route was retired, with a stated removal horizon of v2.0; this is that removal. It now **exits 2**
instead of being silently swallowed, and the message names the flag, the version and the fix. **The
flag and the config key are separate contracts and only the flag changed:** a legacy `laneRiskTokens`
key already in your `.claude/kit.config.json` stays **tolerated** — ignored, never fatal — so you do
not need to edit that file. (Executed against the write guard, the control that reads that config
most closely; the commit floor and the other guards never read the key at all.)

**New Codex-lane files — conveniences, NOT controls.** `init` now installs `.codex/config.toml` (pins
`GIT_PAGER=cat`, removing the default pager as a hang risk in a non-interactive run — nothing
verifies Codex loaded it, and a command can still set its own) and generates
`.codex/agents/cold-reviewer.toml`, a cold-review seat whose model is `[G]` — fill it with
`--codex-cold-model <name>`, or the `{{CODEX_COLD_MODEL}}` placeholder survives and `init`'s checklist
names it. **Neither enforces anything.** `--skip-codex-lane` omits both.

### Upgrading to v2.0

1. **Drop `--risk-tokens` from your saved `init` invocation.** This is no longer optional — the run
   now fails with exit 2. Nothing replaces it; leave your `kit.config.json` alone.
2. **Re-run `init` with your original flags — and do NOT add `--force`.** *(historical — since v2.16.0 a plain rerun over differing mechanism files exits 1 naming `--force`; see the v2.16.0 upgrade section)* Unlike v1.7, this release
   edits **no** `[P]` file you already have: the entire installable delta is two brand-new files, and
   `init` writes new files without `--force`. So `--force` buys you only a refreshed version stamp in
   `core/OWNER_COMMS.md`, and it **costs** you the hand-authored content of every `[G]` file —
   your completed Owner contract is reverted to the raw template, and `.claude/kit.config.json` is
   rewritten from flags, silently dropping any family you added by hand. Both leave a `.bak` and warn,
   and `init` still exits 0. Most adopters should skip `--force` entirely. (Earlier releases DID need
   it, which is why the v1.7 and v1.4 notes say so; the rule is per-release, not permanent.)
3. Read `PORTABILITY.md` § Why the Codex lane is unguarded, and **correct anything your team believes
   about Codex-lane enforcement.** If anyone is relying on those origin-repo `.codex/hooks/*` files,
   they are relying on scripts that have never executed.

**Verify it landed — a green `init` exit is not evidence:**

Run this **in your adopted repo** (if you passed `--skip-codex-lane`, omit the first two lines **and
the `grep` line** — that `grep` reads one of the files you chose not to install):

```bash
test -f .codex/config.toml || { echo "FAIL missing .codex/config.toml"; exit 1; }
test -f .codex/agents/cold-reviewer.toml || { echo "FAIL missing cold-review seat"; exit 1; }
test -f core/GATES.md || { echo "FAIL core/ not adopted"; exit 1; }
grep -q 'CODEX_COLD_MODEL' .codex/agents/cold-reviewer.toml && echo "NOTE: cold-review seat model still unfilled"
echo "v2.0 adopt verified"
```

Each check tests existence **before** content: a `grep` against a missing file exits non-zero for the
wrong reason, which a `!`-negated check would read as clean. (`--risk-tokens` cannot be checked from
the adopted repo — `bin/init.mjs` ships only in the kit checkout. Verify it there:
`node bin/init.mjs --risk-tokens x; echo $?` must print `2`.)

## What's new in v1.7

**The three ritual skills — `/boot`, `/closeout`, `/lane-declare` — plus the word-budget gate
that governs the kit's own instruction artifacts.** The origin repo ran these rituals saturated
with its own names, paths, and deploy target; the kit ships the portable skeleton: each skill is
a checklist over doctrine the kit already carries, never a restatement of it.

- **Three new shared-body dual-lane skills** (the v1.3 mechanism, unchanged — one canonical body
  under `.agents/skills/<name>/`, a thin shim per harness, zero `init` edits):
  - **`/boot`** — the start-of-session ritual: the identity fingerprint (`git config --get
    remote.origin.url` against the entry stub's table — never a path), the nine-doc boot set read in order,
    the other-lane dirty-file check, the task-lane declaration, and the tier recommendation
    (`core/WORKFLOW.md` § Steer) before the first write.
  - **`/closeout`** — the PROCEDURE over `core/OPERATE.md` § End-of-work closeout: inventory →
    gate-ladder check → surgical staging → worktree merge+test → the Owner's push authorization →
    push → **verify on the ref you actually pushed** → the `CLOSEOUT: ARCHIVE-READY |
    NOT ARCHIVE-READY` receipt. The doctrine stays in `core/`; where they differ, `core/` wins.
  - **`/lane-declare`** — writes `.claude/task-lane.json` for the two readers that actually
    enforce it, and says **which reader enforces what**: both block an undeclared, malformed or
    stale declaration, but **only the Claude-lane write guard binds the session** — the
    every-lane commit floor has no live session to compare against, so another thread's leftover
    declaration still passes it. Cures for `stale`, session-mismatch and `ledger-error` are
    described from the kit's own controls (a `ledger-error` here is any ledger write the guard
    refuses — a symlinked ledger, a corrupt row, or a missing trailing newline — not only a
    failed append).
- **`scripts/check-skill-budgets.mjs` — budget is now a GATE for the kit's own artifacts, not an
  honour system.** `npm test` runs it and FAILS the build on a violation, governing **four**
  classes: `skills/**` (each file declares `Word budget: N` in its head; **marker-less is RED**,
  never skipped), `skill-shims/**` (class cap 250 — and a shim *declaring* a budget fails too:
  rules worth budgeting belong in the body), `agents/*.md` (500), and `commands/**` (650). Each
  file carries its OWN number — a body and its reference layer are never summed. The unit is
  `wc -w` over the whole file, checkable by hand in one command. Honest limits, stated in the
  file head: a `skills/` number is **self-declared** (the ratchet pins *recorded* debt only, and
  the class caps are author-set, not Owner-ratified); the four roots are all it governs —
  `core/` docs are `doc:size`'s job; and the checker governs the **kit repo only**, `init` does
  not install it into adopters.
- **`npm test` is now `scripts/run-checks.mjs`, which runs both rungs and combines their exit
  codes.** Chained with `&&`, one word over budget would have stopped the control suite, the
  acceptance harness and the FM1 guard from running at all — a prose notice preempting the proof
  that the controls work. Both always run; `npm test` is red if either is.
- **The boot-order enumerations are now asserted in lockstep.** The kit enumerates the boot set
  in **seven** places — both entry-stub templates, `core/README.md`, `core/MULTI_AGENT.md`,
  `core/WORKFLOW.md`'s six-method list, `templates/BINDINGS.md.tmpl`, and the new `/boot` —
  and nothing asserted they agree, so renaming or adding a method doc could silently drift them
  apart. A suite test pins every one to a single canon, proves it detects a planted reorder and
  omission in each real source, **and** asserts every name in the canon resolves to a file on
  disk (consistency and resolvability are different properties; agreeing on a doc that no longer
  exists is not a pass).
- **`core/ARTIFACT_CLASS.md`'s budget citation is repaired, and so is its twin.** Rule 1 pointed
  at `core/REPO_INVARIANTS.md` § Instruction-artifact word budgets — a section the generated
  template does not carry, so the pointer dangled in every adopted repo. `core/README.md`'s file
  table carried the same claim and is fixed with it. Rule 1 now describes the records that
  actually exist — the artifact's own `Word budget:` line where it has one, otherwise the
  mechanical cap its class is governed by — without naming a script adopters never receive.

**A correction this release ships, and the gap it exposes.** `core/MULTI_AGENT.md` said a
declaration blocks when it is "undeclared, malformed, stale, or **session-mismatched**" — stated
about the declaration, i.e. about both controls. Execution disproves the last one for the commit
floor: `.githooks/pre-commit` requires only that `sessionId` be a present, non-empty string, and
git exposes no live session for it to compare against, so **a declaration carrying another
thread's session id passes the every-lane commit floor** (reproduced with a real commit). The
doc and the new skill now attribute session binding to the write guard alone and say plainly
what the floor does instead. **The underlying gap is pre-existing (since v1.0), is not closed
here, and is now honestly documented** — closing it needs a binding mechanism the floor does not
have (mtime, branch, or other), which is new design and an Owner decision, not a v1.7 change.

**One open Owner decision, recorded rather than silently resolved.** `/closeout` (573/550)
absorbed gate-mandated corrections its author-set budget predates. Raising a budget to fit a fold
is an Owner call, so instead of rewriting the number the overage is **booked as ratcheted debt**:
it prints on every run, it may only shrink, and it is either ratified as a higher number or the
text comes down. Silently changing `550` to `573` is the move the checker exists to make
expensive. (`/lane-declare` was booked the same way and then cut back under its budget, so its
entry was deleted — which the checker's `STALE-EXEMPTION` state would have forced anyway.)

**Upgrading — two different rules, read both.** The three skills are NEW files: a plain `init`
re-run with your original flags installs them (bodies, shims, and the Codex prompts unless
`--skip-codex-prompt`). But v1.7 also edits two `[P]` files an existing adopter ALREADY has —
`core/ARTIFACT_CLASS.md` (the citation repair) and `.agents/skills/frontier-review/INVOKE.md`
(its budget marker) — and `init` never overwrites a file it did not write this run: without
`--force` those two stay stale while `init` exits 0. So: commit first, then re-run with your
original flags **plus `--force`** (the `--force` warnings in the v1.4/v1.3 notes apply — `[G]`
files get a `.bak`, **`[P]` files do not**; your commit is the backup).

**Verify it landed — a green `init` exit is not evidence:**

```bash
for f in .agents/skills/boot/SKILL.md .agents/skills/closeout/SKILL.md \
         .agents/skills/lane-declare/SKILL.md .agents/skills/frontier-review/INVOKE.md \
         core/ARTIFACT_CLASS.md core/MULTI_AGENT.md; do
  test -f "$f" || { echo "FAIL missing: $f"; exit 1; }
done
grep -q 'Word budget' .agents/skills/frontier-review/INVOKE.md || { echo "FAIL stale INVOKE.md"; exit 1; }
grep -q 'Instruction-artifact word budgets' core/ARTIFACT_CLASS.md && { echo "FAIL stale citation"; exit 1; }
grep -q 'session-mismatched' core/MULTI_AGENT.md && { echo "FAIL stale session claim"; exit 1; }
echo "v1.7 upgrade verified"
```

Each line tests existence **before** grepping, deliberately: a bare `! grep -q X f` *succeeds*
when `f` is merely missing (grep exits 2), which is how a half-upgraded repo reads as clean —
the same trap the v1.4 verification block documents.

## What's new in v1.6.1

**Three honesty fixes to the enforcement surfaces: the controls stop misdescribing the declaration
they just read, and the audit ledger records the tier its named reader can actually see.** No
enforcement decision changes — every allow stays an allow, every block stays a block, and the
gate-ladder sensor still fails closed to T3 on an exemption. What changes is what the controls
*say*, and what the ledger *records*. Found by an adopter back-porting the v1.5.0 exempt-tier work,
then reproduced against live hooks here before any edit.

- **`hooks/guard-lane-authoring.mjs` — the block text admits both polarities.** One state,
  `exempt-tier-missing`, covers an **absent** tier and a **present-but-invalid** one (`"tier":"T9"`),
  but the text asserted only that the tier was *MISSING* — false against a file visibly carrying
  one. It now reads **MISSING OR INVALID**. A control that misdescribes its own input trains the
  reader to discount it.
- **`hooks/guard-gate-ladder.mjs` — a true cause for a tiered exemption.** The sensor deliberately
  does **not** honour an exemption's tier (honouring it would route to a *lighter* ladder exactly
  when a review seat is already down) — **that resolution is unchanged: still T3, still fail-closed.**
  But it reported the cause `no-tier` and printed *"no valid tier declaration"* about a declaration
  that carries one. A tiered, sanctioned-reason exemption now gets its own cause,
  **`exempt-tier-not-honoured`**, whose text states the tier was read and deliberately not honoured.
  An **unsanctioned** reason still falls through to the generic cause — both enforcement controls
  reject it as malformed, so calling it a valid exemption would be the same false-cause defect one
  branch over.
- **The exempt ledger row carries the tier in clear text.** In-thread rows already recorded
  `state:"in-thread:T2"`; exempt rows recorded a bare `state:"exempt"` with the tier only inside
  `declarationHash` — and the ledger's named consumer is the **Owner's spot-check**, who cannot read
  a hash. An exempt ALLOW row now carries `tier`; a tier-rejecting DENY row carries `declaredTier`
  (the value rejected), which is **also in the dedupe key** — it is the only field distinguishing a
  tier-less deny from a `T9` deny, so without it the second was silently swallowed as a repeat.
  `declarationHash` is unchanged and still covers the tier.

The same *MISSING*-only wording was live at the **commit floor** (`githooks/pre-commit`) and is fixed
there too — fixing one layer and leaving its twin lying is the failure mode this release is about.
`writeLedger` now takes **one named object** instead of a widened positional list, the mechanism that
corrupted a real audit row in the adopter repo.

Two neighbours of the same defect are fixed with it, because leaving them is the thing this release
argues against. The **generic** sensor head said *"no valid tier declaration"* — false of a retired
`lane` route or an unsanctioned reason that carries a perfectly good `tier`, and self-contradicting on
`bad-task-id`, which named its real cause in the parenthetical; it now says *no tier this sensor can
use*. And `core/MULTI_AGENT.md`, the page that tells the Owner **what a ledger row contains**, now
documents `tier` and `declaredTier` — a release note is not the row contract.

**The gate caught this fix committing its own defect three times.** The first cut of `declaredTier`
took only *string* tiers and truncated them bluntly, so `tier: 7` — present and rejected — was
recorded as though absent and then deduped away against a genuinely tier-less row, and two over-long
values collapsed onto one: the same swallow the field exists to prevent, one *type* and one *length*
over. Rejected values now carry their type (`7 (number)`) and truncation is marked and digest-backed.
Worse, the new exempt head closed with *"Declare `in-thread` with the tier"* — one sentence after
*"it does not lower the ladder"*, and that edit **is** the lowering, T3 to the exemption's own tier,
on the mode chosen when a review seat is already down. A sensor must not print the bypass of the
fail-closed it just applied; the line is gone and the reviewer-protective *"do NOT write
`.claude/task-lane.json`"* it had dropped is back.

**Known divergence, deliberately not fixed here:** the gate-ladder sensor still honours a *symlinked*
declaration that both enforcement controls reject as malformed, so on that one input it describes a
declaration the controls refuse. It is pre-existing, already listed among the quirks the hook's own
header defers to a joint changeset, and the resolution is still T3 either way — but the alignment
this release buys is **per-field, not total**, and a characterization test pins the gap so it stays
visible rather than implied-absent. Also unchanged and pre-existing: three input-shaped deny states
(`malformed-hook-input`, `malformed-hook-path`, `missing-hook-path`) write no ledger row while the
deny text says every state change is appended. Nothing proceeds unlogged; the string over-promises.

Both suites extended; every new assertion mutation-proven — **twenty-two** reverts, each turning its
test red, restored green — including one pinning the fail-closed resolution itself. Two of those
mutations initially *survived*: a first draft of the field-scoping negative control asserted "every
row satisfies X" over a ledger holding only one row shape, so it was vacuously true. It now builds a
ledger containing all four shapes before asserting.

**Upgrading — `--force` is REQUIRED here, and a plain re-run silently gives you nothing.** Every file
this release changes (`hooks/guard-lane-authoring.mjs`, `hooks/guard-gate-ladder.mjs`,
`githooks/pre-commit`) is a **`[P]`** file, and `init` never overwrites a file it did not write this
run: a plain re-run prints `exists, kept`, **exits 0, and leaves you running the exact controls that
misdescribe their input** — the ones this release exists to fix. So:

1. **Commit first**, then re-run `init` with your original flags **plus `--force`**.
2. `--force` is global — read the `--force` warning in the v1.4/v1.3 notes below: it also rewrites a
   hand-authored `core/OWNER_COMMS.md` and resets `.claude/kit.config.json`. **`[P]` files get no
   `.bak`**; the `.bak` is written only for the generated `[G]` files. Your commit is the backup.
3. Verify the fixes actually landed — a green exit is not evidence:
   `grep -c 'MISSING OR INVALID' .claude/hooks/guard-lane-authoring.mjs .githooks/pre-commit` and
   `grep -c 'exempt-tier-not-honoured' .claude/hooks/guard-gate-ladder.mjs` must all be non-zero.

Existing ledger rows are never rewritten. One wrinkle worth knowing if you upgrade mid-task: a row
already written by v1.6.0 for the same task, session and path no longer suppresses the v1.6.1 row —
`tier` is part of the dedupe key, so the first write after upgrading appends a row carrying it.

## What's new in v1.6

**The frontier consult — a review seat that judges a packet, not a repo — plus the two reviewer
agent definitions that make its limits mechanical.** The origin repo ran this seat under model-named
commands; the kit ships it de-model-named as **`/frontier-review`**, with the models behind it bound
as ROLES in your generated `core/BINDINGS.md` (adopters may alias the command to their own frontier
model's name).

- **`skills/frontier-review/` — a new shared-body dual-lane skill** (the v1.3 mechanism, unchanged:
  one canonical body → `.agents/skills/frontier-review/`, a thin shim per harness). The procedure:
  spend the changeset's **one frontier firing** on a **single distilled decision question** — by
  default the fold-check on a remediation delta. The workhorse seat builds a **sufficiency-tested
  packet** (could a reader who knows nothing else *disprove* the claim from what is here?), the
  frontier seat judges **only that packet**, and the workhorse resumes as decider
  (`core/FOUNDATIONS.md` § Principles P3: pin the decider). **`INSUFFICIENT PACKET` is a
  first-class answer** — the seat names the gap and the skill re-sends once; it never fills gaps.
- **`agents/` — a new `[P]` asset class: reviewer seat definitions, installed to
  `.claude/agents/`.** Two ship: `cold-reviewer.md` (the blind cold seat — payload-only, read
  tools, defaults `model: opus`) and `frontier-consult.md` (the consult seat, defaults
  `model: fable`). The consult seat's frontmatter holds **`tools: []`**, which the Claude harness
  documents as *no tools at all*. **What v1.6 ships and proves is the declaration, not the
  enforcement**: `init` copies agents verbatim, checks the line survived into the installed file's
  **frontmatter**, warns when it did not, and warns when the seat the skill names is missing
  entirely; both suites discriminate on all three. Whether your harness then denies the seat every
  tool is its behavior to verify, not something this kit observes — `PORTABILITY.md` § the consult
  seat is explicit about that. Like the skills, discovery is from disk — a future agent is one file
  dropped in `agents/`, no `init` edit.
- **`core/BINDINGS.md` gains the consult-role rows** (`{{FRONTIER_MODEL}}`,
  `{{CODEX_FRONTIER_MODEL}}`): the skill names roles — frontier judge · workhorse · Codex-lane
  frontier — and the generated bindings say which concrete models hold them.
- **The Codex lane is referenced generically — and is NOT packet-only.** The shipped gate runner
  (needs `init --with-gate-runners` + the `codex` CLI — see `PORTABILITY.md`) hands its seat the
  repository and requires a GO/NO-GO verdict, so neither the tool restriction nor `INSUFFICIENT
  PACKET` carries across; there it is a cross-family gate on the same question. The skill says so
  at the point of use. The origin repo's Codex agent config (`.codex/agents/*.toml`) is **not** in
  this release — it ships with the Codex-lane enforcement work reserved for v2.0.
  **↑ Superseded: v2.0 shipped the agent config but NOT Codex-lane enforcement — the two were
  separated once the enforcement was measured. See "What's new in v2.0". Do not read this sentence
  as a claim that v2.0 guards the Codex lane; it does not.**

**v1.6 adds no `core/` method doc changes** — the skill and agents cite the existing doctrine
(`core/REVIEW.md` payload contract and pass-types, `core/GATES.md` § Model · effort matrix,
`core/WORKFLOW.md` § Gate). **One rule here is genuinely new and lives only in the skill body**: the
one-firing-per-changeset budget. It is not in `core/`, and **nothing counts it** — round count is a
conversation fact *(historical justification — since v2.16.0 a RECORDED program's ROUNDS are
ledger-walled; the FIRING count here remains uncounted)*, so the cap binds the agent that reads
it and nothing else. The skill says so
where it states the cap, rather than implying a hook enforces it.

Upgrading: re-run `init` with your original flags (no `--force` needed — the new files simply
install) *(historical — since v2.16.0 a rerun that KEEPS differing mechanism files exits 1 naming `--force`; see the v2.16.0 upgrade section)*; then fill the two new placeholders in `core/BINDINGS.md`.

## What's new in v1.5.1

**Two executed-verified fixes to the Owner-comms Stop sensor (`hooks/guard-owner-comms.mjs`), both
exposed by a real adopter's back-port evidence.** Both move the sensor toward allowing or warning.
The one behavioral widening — the reserved `TOKEN`-definition shape now harvests from mid-prose,
glosses included — is documented in the template and pinned by test (see the second bullet).

- **An inline `<system-reminder>…</system-reminder>` pair in the Owner's own sentence is no longer
  stripped.** The closed-tag strip rule is now line-start anchored, like the unclosed rule always
  was (the kit's own principle: an injected block begins its own line). Unanchored, it erased the
  Owner's words from around a mid-sentence pair — shrinking a long question below the short-question
  ceiling and **falsely blocking** a correct answer. Genuine own-line injected blocks (leading,
  trailing, indented) are stripped exactly as before, and the strip iterates to a fixpoint so
  several blocks glued onto one line all strip. Two boundaries are documented and pinned by test,
  both failing open: a block glued directly onto the Owner's own text with no separator reads as
  Owner text (the own-line principle), and a *nested* block of the same tag still defeats the lazy
  matcher, so the size check skips (the harness has never been observed to emit either shape; the
  nested case carries a labeled "DEFERRED — delete when fixed" characterization test).
- **The question-shorthand harvest no longer requires one row per line — and an empty harvest warns
  instead of silently disarming.** The line-anchored harvest read ZERO tokens from a doc whose
  `` `TOKEN` = gloss `` definitions sit inline in prose (a real adopter format), so question
  coverage was off with no sign anywhere. The harvest is now unanchored (a gloss runs to the next
  definition or a blank line); the template's fenced format examples are still never mistaken for
  the Owner's vocabulary, and its prose format mention is stripped too. When a named-Owner doc
  carries definition-shaped rows but NONE parse outside the fence — including a row written with
  double backticks, which a human reads as a definition but the parser cannot — the hook emits a
  **non-blocking stderr warning**: the kit has no fallback vocabulary to fail toward, so it says it
  is uncovered rather than pretending otherwise. A doc with no shorthand section at all stays
  silent (that is a legitimate state), as does an all-instruction vocabulary. One shape is reserved
  doc-wide and now documented in the template: a backticked ALL-CAPS token followed by `=` harvests
  wherever it appears — mid-prose (as it already did at a line start) and even inside another
  token's gloss, where it ends that gloss and starts the next definition. Keep the shape out of
  unrelated prose and out of glosses; the template says so, and both behaviors are pinned by
  labeled residual tests.

No control tightens; no adopter action required. Re-run `init --force` (see the v1.3 `--force`
notes) or hand-copy `hooks/guard-owner-comms.mjs` into `.claude/hooks/` to pick up the fixed sensor.

## What's new in v1.5

**The cost-inversion lane's retirement is now mechanical, not just doctrinal.** v1.4 retired the lane
in the METHOD (deleted `core/LANES.md`) while both enforcement controls still *accepted* a
`mode:"lane"` declaration — a documented doc/machinery inconsistency. v1.5 completes the retirement
in the machinery itself:

- **Both controls now REFUSE the route with an explicit named state.** A `mode:"lane"` declaration is
  blocked at write time (`guard-lane-authoring.mjs`) and at commit time (`.githooks/pre-commit`) with
  a `lane-retired` state and a remediation that says WHY — the route is RETIRED, not that your JSON
  is wrong — and points at the two live routes (`in-thread` with the tier · `exempt` with a ledgered
  reason). The refusal is ledgered like every other gated decision.
- **The dead lane-eligibility machinery is removed.** The risk-token deny-set (`laneRiskTokens` and
  the built-in token defaults) had exactly one consumer — lane-eligibility screening — so it is gone
  from both hooks. The fail-closed posture is UNCHANGED: a structurally corrupt
  `.claude/kit.config.json` (bad JSON, not an object, symlinked, unreadable) still blocks a code
  write *and* a code commit, and a malformed `executedPathDirs` still blocks the write guard.
- **`init --risk-tokens` is DEPRECATED, not removed** (flag removal is a breaking CLI change reserved
  for v2.0): still parsed so a saved init invocation keeps working, warns loudly that it configures
  nothing, and no longer writes `laneRiskTokens`. Every control **tolerates** a legacy
  `laneRiskTokens` key in an older adopter's config — ignored, never fatal.
  **↑ Superseded at v2.0: the flag is now REMOVED and exits 2. See "What's new in v2.0". The legacy
  `laneRiskTokens` KEY is still tolerated — only the flag went away.**
- **`exempt` now declares a tier — the one behavior change to a LIVE route.** It was the only route
  carrying no tier, which meant a reason set entirely about review-seat availability (`codex-down` /
  `codex-quota` / `trivial-edit`) silently selected the mode that skipped tier declaration. Which seat
  is unavailable says nothing about how risky the work is. Both controls now require
  `"tier":"T0".."T3"` on `exempt` exactly as on `in-thread`, and a pre-v1.5 tier-less exemption is
  **not grandfathered**: it blocks with an explicit `exempt-tier-missing` state naming the field to
  add. `in-thread` is unchanged.
- **The refusal is observed both ways at both layers.** The acceptance suite blocks a `mode:"lane"`
  declaration at write *and* commit time with the retirement string asserted, and permits the same
  write/commit under a documented route — likewise for the tier-less exemption.

### Upgrading an existing adopter to v1.5

Re-run `init` with your original flags plus `--force` (read the `--force` warning in the v1.3 notes
first — commit before you run it; `[G]` files get a `.bak`, `[P]` files do not). Then:

- **If you use `exempt`, add a tier to it.** This is the one change that can block work you were
  doing before: a tier-less exemption now fails closed at both the write guard and the commit floor.
  The block names the missing field.
- Dropping `--risk-tokens` from your saved invocation is optional — it now just warns. A stale
  `laneRiskTokens` entry in your `kit.config.json` is harmless: every control ignores it.
  (**At v2.0 dropping it is no longer optional** — the flag exits 2. The stale key stays harmless.)
- If anything was still using the `lane` route (v1.4 already said not to), re-declare it `in-thread`
  with the tier.

## What's new in v1.4

**The method set was re-cut from 3 files into 6, and the cost-inversion lane was retired.** No rule
changed in the split: the same doctrine, at the same total size, divided at concept seams instead of
at the point where one file once got too long to read. The three new docs are `FOUNDATIONS.md`
(the principles and roles every other doc uses without redefining them — so it is read first),
`ARTIFACT_CLASS.md` (how a finding is weighed and tiered depending on whether the artifact is run by
a machine or by an LLM), and `MULTI_AGENT.md` (everything about working alongside other agents:
delegation, shared-checkout staging, the task-lane declaration, onboarding a new model).

- **Why split at all.** Each of the three originals had grown to carry two unrelated jobs, and the
  terms the whole method leans on — the principles, the roles — were defined two thirds of the way
  into the first file, after several rules had already used them. The new boot order fixes that:
  `FOUNDATIONS` → `WORKFLOW` → `REVIEW` → `ARTIFACT_CLASS` → `OPERATE` → `MULTI_AGENT` → `BINDINGS`
  → `SYSTEM_MAP` → `OWNER_COMMS`. **No RULE was reworded or relaxed** — verified by byte-diffing each
  relocated section against v1.3. Two deliberate exceptions, both listed in `core/README.md`
  § Provenance rather than folded into the "nothing changed" claim: the retired lane's section was
  rewritten rather than moved, and the onboarding read order gained `OWNER_COMMS.md`.
- **`core/LANES.md` is retired**, by Owner ruling, and the file is gone. The lane let a cheaper model
  author spec-able T0/T1 work from a falsifiable ticket. **Retired by Owner ruling on pilot evidence
  measured in the repo this method was extracted from — that data does not travel with the kit, so
  this is a decision of record, not a claim the kit can substantiate for you.** The reported basis
  was cost: the cheaper builder did not save enough to pay for the review rounds a thinner build
  buys. Note the lane's own kill-criterion keyed on *bounce grade*, not on cost, so this was a
  judgement against the lane's purpose rather than that criterion firing.
  What went with it, and what survived generally, is recorded in `core/README.md` § Provenance.
- **Authoring is in-thread.** The task-lane declaration itself is unchanged and still fails closed —
  it now lives in `core/MULTI_AGENT.md` § Task-lane declaration.
- **`core/OWNER_COMMS.md` joins the boot set.** v1.3 shipped the doc but never added it to the entry
  stubs' read-this-first list, so an agent only met it by accident. It is now step 9.

### Upgrading an existing adopter to v1.4

**This is the first release that RESTRUCTURES `core/`, so a plain re-run is NOT enough — it leaves you
silently broken.** `init` never overwrites a file it did not write this run. That is the right default
for an additive release and the wrong one here: a plain re-run installs the three new docs and *keeps*
your v1.3 copies of the five that were slimmed. Measured on a real two-version adopt, you get
`core/OPERATE.md` and `core/MULTI_AGENT.md` both carrying the multi-writer section and both calling
themselves "the authoritative text", three new BINDING docs that no boot set points at, and a live
`core/BINDINGS.md` pointer to a `core/LANES.md` that should be gone. **Nothing errors** — `doc:size`
still exits 0. The agent just reads contradictory doctrine, which is exactly the fail-invisibly mode
`core/README.md` warns about.

Do this instead:

1. **Re-run `init` with your original flags PLUS `--force`.** This is what actually replaces the eight
   `[P]` method docs and regenerates the `[G]` files, which is what moves your entry stubs and
   `core/BINDINGS.md` onto the new nine-step boot order. Read the `--force` warning in the v1.3 notes
   below first: it is global, so it also rewrites a hand-authored `core/OWNER_COMMS.md` and resets
   `.claude/kit.config.json`. **Commit before you run it.** `init` writes a `.bak` and prints the path
   only for the seven **generated `[G]`** files (the two entry stubs, four `core/*.md`, and
   `.claude/kit.config.json`), and only when the content actually differs; the **portable `[P]`** files — every `core/*.md`, the
   hooks, `pre-commit`, `scripts/` — are overwritten with **no backup**, so local edits to those are
   recoverable only from git. Re-apply your own content from the `.bak` files afterwards.
2. **Delete `core/LANES.md` by hand.** `--force` does *not* remove it; `init` only ever writes files,
   it never deletes them. This is the one step no flag does for you.
3. **Repoint your own local text** — a runbook, custom `CLAUDE.md` additions — from `core/OPERATE.md`
   § Multi-writer checkout / § Delegation to `core/MULTI_AGENT.md`.

**Verify the upgrade landed** (all three must hold):

```bash
for f in core/FOUNDATIONS.md core/ARTIFACT_CLASS.md core/MULTI_AGENT.md \
         core/WORKFLOW.md core/REVIEW.md core/OPERATE.md \
         core/SYSTEM_MAP.md core/OWNER_COMMS.md CLAUDE.md AGENTS.md core/BINDINGS.md; do
  test -f "$f" || { echo "FAIL missing: $f"; exit 1; }
done
test -e core/LANES.md && { echo "FAIL still present: core/LANES.md"; exit 1; }
for f in CLAUDE.md AGENTS.md core/BINDINGS.md; do
  grep -q "core/LANES.md" "$f" && { echo "FAIL stale pointer in: $f"; exit 1; }
done
grep -q "^## Multi-writer checkout" core/OPERATE.md  && { echo "FAIL stale v1.3 doc: core/OPERATE.md"; exit 1; }
grep -q "^## Principles"            core/WORKFLOW.md && { echo "FAIL stale v1.3 doc: core/WORKFLOW.md"; exit 1; }
grep -q "^## Artifact-class review physics — code" core/REVIEW.md && { echo "FAIL stale v1.3 doc: core/REVIEW.md"; exit 1; }
echo "v1.4 upgrade verified"
```

Three things about that block are deliberate, and each closes a way it previously reported green on a
broken repo:

- **It tests existence before grepping.** A bare `! grep ... a b c` *succeeds* when a file is merely
  **missing** (grep exits 2, and `!` turns that into a pass), so a half-upgraded repo read as clean.
- **It greps for stale pointers only in the three files that ROUTE an agent.** `core/README.md` still
  mentions `LANES.md` on purpose, in the retirement record, and that mention is correct.
- **The last three lines are a CONTENT probe, and they are the only thing that can catch the most
  likely failure** — the five slimmed `[P]` docs not actually being replaced. Every `[P]` doc declares
  `Kit v1.0` at **both** v1.3 and v1.4 by design (`core/README.md` § Versioning: a version says
  *current until superseded*), so nothing can tell the two apart by reading a version marker. Those
  three headings exist in v1.3 and are gone in v1.4, which makes them the available discriminator.

## What's new in v1.3

**Owner communication — the method finally says how to talk to the human it reports to.** Every other
doc in this kit tells an agent how to *build*; none told it how to *report*. A technically sharp Owner
who does not write code was getting five hundred words of inventory in answer to a three-word
question. v1.3 adds the missing half: a generated contract, a skill that repairs a message against it,
and a sensor that notices the most common miss.

- **`core/OWNER_COMMS.md`** — seven rules (v2.1.1 adds an eighth, v2.6.0 a ninth) for writing to a decision-maker
  rather than a fellow engineer: answer first in one sentence · define every term on first use ·
  give the background · say
  why it matters to *them* · a decision means the choice, each option's cost, and a recommendation ·
  plain language · and `/humanize` to repair a message that missed. It is **`[G]` (generated per
  repo, never copied)** — it names a person, and copying one repo's Owner into another re-creates the
  cross-repo confusion the identity fingerprint exists to prevent. `init --owner-name <name>` fills
  the name; the profile, the irreversible asset, and the Owner's shorthand are judgment calls `init`
  lists in its checklist for you to complete.
- **`/humanize` and `/humanize-bullet`** — the Owner types one when a message did not land, and the
  agent rewrites its own last message against those rules (bullet mode also restructures it). Same
  conclusion, same asks, no new facts, and never cutting a risk or a blocker.
- **The shared-body dual-lane skill mechanism** — the `/thread-restart` dual-harness pattern taken one
  step further. Instead of two copies of a method kept in lockstep, there is now **one body**:
  `init` installs the canonical skill to `.agents/skills/<name>/`, then writes a thin shim per harness
  that does nothing but point at it — `.claude/skills/<name>/SKILL.md` for Claude, `<name>.md` in your
  Codex prompts dir for Codex (same `--codex-prompts-dir` / `--skip-codex-prompt` flags). Both sides
  are discovered from disk, so a future skill is two files dropped in, not an `init` edit; and `init`
  verifies at adopt time that every shim's body reference actually resolves, rather than shipping a
  menu entry that dead-ends.
- **`.claude/hooks/guard-owner-comms.mjs` — a Stop-event SENSOR that FAILS OPEN.** It reads the final
  message of a turn and flags two things: narrating the work instead of reporting the result, and
  answering a short question at length. **It is not enforcement and must never be described as such.**
  A Stop hook fires *after* the message is already sent, so blocking cannot retract it — it can only
  prompt a corrected follow-up, which is the "give me the short version" round-trip an Owner was
  making by hand. Every parse error, missing field, or unreadable file ALLOWS, so a clean run proves
  nothing. It stays **dormant** until `{{OWNER_NAME}}` is filled, and reads the Owner's own question
  shorthand out of the generated doc rather than hardcoding anyone's.

**v1.3 adds no `core/` method doc changes.** The existing method docs are untouched; `core/OWNER_COMMS.md`
is new and generated, and (like every `core/*.md`) is automatically governed by `doc:size` at the
BINDING-method cap.


### Upgrading an existing adopter to v1.3

Re-run `init` against your repo with the same flags you originally used, plus `--owner-name`. Existing
files are **kept**, so the new pieces (the Stop hook file, the skills, `core/OWNER_COMMS.md`) install
while everything you already have is left alone — and `init` now lists the specific placeholders still
unfilled **on every run**, reading them from the files on disk rather than only from what that run
wrote.

The one thing to know: **`--force` is global.** It is also the remedy `init` recommends for a stale
hook, and it regenerates *every* `[G]` file — including a `core/OWNER_COMMS.md` you hand-wrote and a
`.claude/kit.config.json` whose families you configured (regenerating that with no family flags resets
it to `{}`, which *widens* your write guard). Since v1.3, `init` writes a `.bak` beside any such file
before overwriting it and says so on the console, so the upgrade path is recoverable rather than
silently destructive. Prefer a re-run without `--force` *(historical — since v2.16.0 a plain rerun over differing mechanism files exits 1 naming `--force`; see the v2.16.0 upgrade section)* unless you actually want the kit's versions
back.

## What's new in v1.2.1

**`init --with-gate-runners` now gitignores `.gemini-gate/`.** The v1.2 Gemini-gate doctrine treats the
one sanctioned in-repo gate-artifact prefix as gitignored (the common-case layer that keeps
`cold-review-gemini.sh`'s `git add -A` freeze from ever staging it; the freeze-index `rm` + the
validator's exact-path exclusion remain the defense-in-depth net). Adopting an existing repo missed the
ignore entry — `init` only managed the per-session lane files. Now, when gate runners are installed, the
adopter's `.gitignore` gets `.gemini-gate/` too (idempotent; runners-only, so a no-gate adopt is
unchanged). Re-run `node bin/init.mjs --with-gate-runners` on an already-adopted repo to add just the
entry — the already-present runner scripts and `core/` docs are kept untouched.

## What's new in v1.2

**Gemini-gate runner hardening — post-extraction refinements that ran in anger downstream, now folded
back into the source of truth.** Three files change: `scripts/gemini-gate-slices.mjs`,
`scripts/cold-review-gemini.sh`, and the matching doctrine in `core/GATES.md`.

- **Gate artifacts must resolve OUTSIDE the repository** (or under the one canonical, gitignored
  `.gemini-gate/` prefix). `fingerprint`'s `--out-dir` is now optional and defaults to a fresh
  system-temp dir; an in-repo `--out-dir` is rejected *before* any evidence is written. This is
  load-bearing: an in-repo out-dir writes untracked files that `freeze_artifact`'s `git add -A` would
  otherwise bake into the review snapshot as a **false changed surface**. The refusal is symlink-safe
  (canonicalizes the longest existing ancestor) and treats the repo root itself as inside.
- **The validator excludes by RECOGNIZED EXACT PATH** — the durable log, the manifest, and the canonical
  `.gemini-gate/` dir — **never** by "is this file untracked". An untracked-ness test would fail *open*:
  an unknown untracked sibling (stray debug file, secrets, editor temp) would silently drop from the
  reviewed surface. Now it stays in scope, fails closed, and is journaled to the durable log as a
  non-verdict `SCOPE_MISMATCH_DIAGNOSTIC`.
- **`cold-review-gemini.sh` refuses a repo-internal `$TMPDIR`** before the freeze and drops a real
  physical `.gemini-gate/` directory (guarded `-d && ! -L`, so a bare file or symlink of that name stays
  in scope and fails closed) from the freeze index — defense-in-depth matching the validator's exclusion.

**v1.2 refines one core doc.** Unlike v1.1, this release touches `core/GATES.md` (the fingerprint/validator
doctrine above). The other `core/` method docs remain unchanged from v1.0.

## What's new in v1.1

**`/thread-restart` — a dual-harness command asset.** A "smart thread compaction + fresh restart":
distil the current agent thread into a durable, **verified** digest, then continue in a fresh context
window that loses nothing essential. It embodies the kit's efficiency principle — a durable handoff plus
a fresh, task-bounded session — and is a productivity **nudge, not a control** (it ships no enforcement,
so it carries no fail-closed behavior; `init`'s *wiring* is what the acceptance suite gates, not the
command's advice).

`init` installs it into **both** harnesses: the Claude command → `.claude/commands/thread-restart.md`,
the Codex prompt → your Codex prompts dir (`~/.codex/prompts/` by default; `--codex-prompts-dir` to
override, `--skip-codex-prompt` to opt out), plus a short fallback pointer appended to `AGENTS.md` so a
Codex / non-Claude lane finds the procedure even where custom slash-commands are unsupported.

**The dual-harness pattern — this is its reference implementation: the *method* is portable, the
*plumbing* is dual-shipped.** The load-bearing part — index-don't-duplicate · a mandatory
VERIFY-before-finalize pass · drop-operational-noise — is the **same method** in both, lightly adapted
per harness in wording (memory nouns like *in-thread* vs *in-conversation*, the example identifier sets,
a Claude-only fresh-session spawn offer, and the restart verb `/clear` vs `/new`); `init` installs each
asset **verbatim** — `copyFileSync`, no per-repo rewrite. A third harness is a new wrapper over the same
method, never a re-derivation. See `PORTABILITY.md`.

**Honest limit.** The agent produces the digest and the one-line restart seed; the **user** performs the
`/clear` (Claude) or `/new` (Codex). No agent resets its own context — the command never claims it did.

**v1.1 is additive.** The `core/` method docs are unchanged from v1.0 and remain marked `v1.0` — the
method is stable; v1.1 adds only the `/thread-restart` asset and its `init` wiring.

## What you get

**The method** (`core/`, portable — copies verbatim, versioned `v1.0`):
- `FOUNDATIONS.md` — the principles (P1–P3) and roles every other doc presupposes. Read first.
- `WORKFLOW.md` — Steer (tier classification) + the Gate ladder + PM dispositions.
- `REVIEW.md` — how a review is constructed and judged (cold payload, decorrelation, cross-family lens).
- `ARTIFACT_CLASS.md` — how findings are weighed and tiered for CODE vs INSTRUCTION artifacts.
- `OPERATE.md` — execution protocol, invariants, closeout, working norms.
- `MULTI_AGENT.md` — delegation, multi-writer staging, the task-lane declaration, onboarding.
- `INVARIANTS.md` — the epistemic rules + failure classes shipped to every reviewer (machine payload).
- `GATES.md` — the Codex / Gemini gate tool manuals (reference).
- `README.md` — the layer model + staged read.

**The controls** (installed into your repo by `init`):
- `.claude/hooks/guard-cross-repo-writes.mjs` — blocks Write/Edit outside the repo *(Claude lane)*.
- `.claude/hooks/guard-lane-authoring.mjs` — blocks an undeclared code write *(Claude lane)*.
- `.claude/hooks/guard-gate-ladder.mjs` — surfaces the tier's owed ladder on a gate command *(Claude lane, sensor)*.
- `.githooks/pre-commit` — blocks an undeclared code **commit** *(**every** lane — see PORTABILITY.md)*.
- `scripts/check-doc-size.mjs` — caps the BINDING method docs by role; fail-closed on a bad config.

**The one sensor** (installed alongside the controls, but categorically different — read the distinction):
- `.claude/hooks/guard-owner-comms.mjs` — a **Stop**-event nudge toward `core/OWNER_COMMS.md` rules 1 and 8.
  It **fails OPEN**, fires only *after* the message is already sent, and is dormant until you name your
  Owner. **It enforces nothing.** A clean run proves nothing about a message *(Claude lane, sensor)*.

**The generators** (`templates/`, `[G]` — `init` fills them per repo, never copies verbatim):
root `CLAUDE.md` / `AGENTS.md` entry stubs, `core/BINDINGS.md`, `core/REPO_INVARIANTS.md`,
`core/SYSTEM_MAP.md`, `core/OWNER_COMMS.md`, and `.claude/kit.config.json` (your repo-specific families).

**The commands** (`commands/`, `[P]` dual-harness assets — `init` installs them into an adopting repo):
- `commands/claude/thread-restart.md` — the `/thread-restart` Claude command → `.claude/commands/`.
- `commands/codex/thread-restart.md` — the same procedure as a Codex prompt → your Codex prompts dir.
- `commands/agents-pointer.md` — the `AGENTS.md` fallback pointer (appended idempotently).

**The skills** (`skills/` + `skill-shims/`, `[P]` — one shared body, a thin shim per harness):
- `skills/humanize/SKILL.md` + `BULLET.md` — the canonical `/humanize` procedure → `.agents/skills/humanize/`.
- `skills/frontier-review/SKILL.md` — the canonical `/frontier-review` consult procedure →
  `.agents/skills/frontier-review/`.
- `skills/boot/` · `skills/closeout/` · `skills/lane-declare/` — the ritual skills (v1.7) →
  `.agents/skills/<name>/`.
- `skill-shims/claude/*.md` → `.claude/skills/<name>/SKILL.md`; `skill-shims/codex/*.md` → your Codex
  prompts dir. `humanize-bullet` ships in both lanes as an **alias** shim with no body of its own.
- `scripts/check-skill-budgets.mjs` — the KIT repo's own word-budget gate over `skills/`,
  `skill-shims/`, `agents/` and `commands/` (the first rung of the kit's `npm test`; **not**
  installed by `init` — see `PORTABILITY.md`).

**The agents** (`agents/`, `[P]` — reviewer seat definitions → `.claude/agents/`, Claude lane only):
- `agents/cold-reviewer.md` — the blind cold seat (payload-only mandate; `tools: Read, Grep, Glob`).
- `agents/frontier-consult.md` — the consult seat; its `tools: []` is a harness-enforced cage on
  what the seat can **REACH**, which the `/frontier-review` skill relies on. Never remove that line.
  ⚠ **It is not a packet-only guarantee, and never was.** The cage bounds fetching; it does not bound
  what the harness PRE-LOADS — measured 2026-08-12, a seat at `tools: []` with `tool_uses: 0` against
  a paired control still received a repository memory index and recent commit subjects. **Bounded
  reach, never a proven input set**, which is why the seat is asked to disclose what reached it
  rather than certified as unframed.

## Adopt in three steps

```
git clone <this kit> /path/to/workflow-kit
cd /path/to/your-repo
node /path/to/workflow-kit/bin/init.mjs \
  --repo-name your-repo --remote-url git@github.com:you/your-repo.git \
  --owner-name "Your Name" \
  --source-dirs src,lib
```

`init` copies the `[P]` files in, generates the `[G]` files from templates, installs the shared skill
bodies and their per-harness shims, **merges** the five PreToolUse registrations (three fail-closed
guards + two never-denying sensors) *and* the Stop-event
sensor into `.claude/settings.json`, installs the `pre-commit` hook and sets `core.hooksPath=.githooks`,
writes `.claude/kit.config.json` from your flags, and prints a checklist. Then: complete the
`{{PLACEHOLDER}}`s in the generated `[G]` files, and wire `doc:size` + `test:kit-controls` into your CI
(`node bin/init.mjs --print-package-scripts`). `node bin/init.mjs --help` lists every flag.

## The one thing you must not miss

**Enforcement is still asymmetric, and v2.1 narrowed the gap without closing it.** The PreToolUse
guards now register in the Codex lane too — but they are **INERT there until a human grants Codex
hook trust in an interactive session**, and an untrusted hook is skipped **silently**. They also bind
write *tools* only: a write issued through a plain shell command is invisible to them, and in the
Codex lane that is a main road. A human with an editor loads nothing at all. What binds *every* lane
is the prose in `AGENTS.md` + the `pre-commit` hook. **Read `PORTABILITY.md`, and run
`node scripts/check-codex-hooks-armed.mjs`, before you tell your team the guards protect them.**

## Parameterization is fail-closed by design

`init` never rewrites hook *source* from your inputs — the mechanism copies verbatim and only *data*
(`.claude/kit.config.json`) is per-repo. Each control **fails CLOSED** on a config it cannot read
(symlinked, permission-denied, or malformed JSON) or that is malformed in a field **that control
uses** — a mis-parameterized `executedPathDirs` blocks the write guard, it never silently permits.
(A field a control does not use cannot make *that* control fail open — which is also why a legacy
`laneRiskTokens` key from a pre-v1.5 adopt is ignored, never fatal; and even with no config at all,
the `pre-commit` floor gates every non-docs path, so an *undeclared code commit* is blocked
regardless.)

`guard-cross-repo-writes` reads that same file for one family, `worktreeRoots` (v2.28.0):
the ABSOLUTE roots where **this** repo's private worktrees live, written by
`init --worktree-roots <abs>,<abs>` and added to the guard's allowed write roots alongside the
project dir, `~/.claude` and `/tmp` / `/private/tmp`. Omit the flag and you get the shipped roots
only. It obeys the same fail-closed rule as every other family: a `worktreeRoots` that is not an
array of non-empty absolute paths — or a `kit.config.json` that is symlinked, unreadable or not
JSON — **denies every gated write** until you fix it (with a shell command; this guard binds write
*tools*), delete the file, or re-run `init`.

**Coverage: a tripwire and a floor.** The Claude `guard-lane-authoring` write-time gate is a *tripwire*
— it catches undeclared writes to known code extensions and to your configured/default source dirs, but
it is not exhaustive (an unusual extension outside a source dir may slip it). The harness-agnostic
`pre-commit` hook is the *floor*: it treats **every** non-docs path as code, so an undeclared
code **commit** is blocked for every lane. Rely on the commit floor for completeness; the write-time
guards are early, best-effort convenience. **What no control checks is task SCOPE** — since v1.5.0
the per-file allowlist retired with the `lane` route, so "only the files my task touches" is a
method rule (`core/MULTI_AGENT.md` § Multi-writer checkout), not a mechanical one.

Proven by `acceptance/plant-the-bug.sh` and the `tests/` suite, each of which observes every control
**both** blocking and permitting — a control only ever seen green is a control never observed working.

## License
`init`-generated files are yours. The kit files carry no license header; pick a license for your fork
(the `package.json` field is `UNLICENSED` as a deliberate placeholder).
