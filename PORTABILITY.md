# PORTABILITY — what the kit binds, and what it does not

New work uses T0/T1/T2; accepted historical T3 lineages retain their original review and Owner
obligations. An installed adopter needs a reviewed scoped update before relying on this change;
installer retention of differing files is not migration proof.

> Read this before you rely on any control. A kit that is *believed* to enforce something it does not
> is worse than no kit — it manufactures assurance (`core/INVARIANTS.md` epistemic rules 2 & 10).

## Reviewer-availability rollout

A fresh install copies `core/REVIEW.md` and `core/GATES.md` and generates `core/BINDINGS.md`. On an
existing adopter, an ordinary rerun retains differing mechanism files as `KEPT BUT STALE` and exits
nonzero; it also retains generated BINDINGS. An installer invocation therefore is not upgrade proof.
Use a reviewed scoped update for every affected installed mechanism: replace `core/REVIEW.md`,
`core/GATES.md`, `core/WORKFLOW.md`, `.agents/skills/orchestrate/{SKILL.md,PROTOCOLS.md}`, and
`.agents/skills/architect-build/ROUTING.md` with accepted kit bytes. Compare the new template's
availability section and core-document approval wording with `core/BINDINGS.md`, carry its concrete
local model/effort and transport facts into the new fields, and deliberately edit that generated file. Preserve every unrelated local
binding; verify all seven installed surfaces. Synchronize and check actually used user-global
Orchestrate copies with the kit's supported sync script. Do not use blanket `--force`; it is global
and may replace other differing generated content (with backup).

## The enforcement asymmetry (the load-bearing caveat)

The guard hooks are `PreToolUse` registrations. Since **v2.1** they are registered in **both** lanes —
`.claude/settings.json` for Claude Code, a generated `.codex/hooks.json` for Codex — from **one set of
files** that branches on payload shape at runtime. A human with an editor still loads neither.

The Codex column is not the Claude column. Read the qualifier in it as part of the value:

| Control | Claude Code lane | Codex lane | Human by hand |
|---|---|---|---|
| `guard-cross-repo-writes` (writes outside repo blocked) | **enforced** | **enforced — only once hook trust is granted** | not enforced |
| `guard-lane-authoring` (declaration before a code write) | **enforced** | **enforced — only once hook trust is granted** | not enforced |
| `guard-gate-ladder` (surfaces the tier's ladder; sensor) | **enforced** | **enforced — only once hook trust is granted** | not enforced |
| `.githooks/pre-commit` (declaration, at commit) | **enforced** | **enforced** | **enforced** |
| `guard-owner-comms` (Stop; comms nudge, and since v2.50.0 the rule-10 report check: an ask with no report, or a report without its `Update` line or `## Needs you`; a stop that only waits passes) — **sensor, fails OPEN** | *nudge only* | *installed, NOT registered* | not present |
| `sensor-token-ledger` (Stop; token telemetry to `.claude/metrics/tokens.jsonl`) — **sensor, fails OPEN** | *telemetry only* | *installed, NOT registered* (this kit has not adapted it to the observed Codex Stop payload) | not present |
| `sensor-context-pressure` (PreToolUse write; names the digest as owed) — **sensor, fails OPEN** | *nudge only* | *installed, NOT registered* (not adapted for Codex; the observed Codex Stop payload does carry `transcript_path`) | not present |
| `sensor-stop-notice` (Stop; blocks ONCE so a PM stop reaches its Architect, an Owner ask reaches the Owner inside a rule-10 report and, since v2.50.0, an Owner-facing final that asks without a report or carries an incomplete one is nudged; a stop that only waits passes) — **sensor, fails OPEN** | *not registered* | **registered (v2.40.0); only once hook trust is granted** | not present |

The formula for the Codex write guards, in full, because every word of it is load-bearing:
**installed · fail-closed by design · INERT unless your Codex run carries hook trust.**

"Fail-closed **by design**" is a statement about the guards' own decisions — given a payload they
read, an input they cannot account for produces a deny. It is **not** a claim that every failure mode
ends in a block, and one distinction matters: Codex blocks a tool call on a well-formed *deny*, so a
hook that never STARTS (a broken command string, a missing interpreter, a timeout) blocks nothing at
all. Fail-closed logic inside a hook cannot save a hook that did not run — which is the same reason
the trust gate matters, and the same reason the answer is a probe rather than an assurance.

Two things that qualifier does *not* mean. It is not a soft caveat you can assume away: an untrusted
hook is skipped **silently**, so a clean run is not evidence of anything (§ The trust gate). And it is
not something the kit can fix for you — arming it is a human act, by design (§ Why the kit will never
arm it for you). One command answers the question:

```bash
node scripts/check-codex-hooks-armed.mjs
```

**What binds every lane** is still (1) **prose** — `AGENTS.md` + `core/*` + the required
PM-disposition emission, which a cooperative agent follows — and (2) the **`pre-commit` hook**, the
one deterministic layer no harness routes around, because *all* writers (Claude Write/Edit, Claude
Bash redirection, Codex `apply_patch`, Codex shell commands, a human editor) converge at the commit.
**v2.1 does not change that**, and the reason is § The shell-write road below: the Codex write guard
is a tripwire on one road, and that lane has another.

This is why `init` installs the harness-agnostic `pre-commit` hook and sets `core.hooksPath` whatever
else you skip. What you may now tell your team: the PreToolUse guards bind a Codex lane **that has
been armed and verified**. What you may not tell them: that installing the kit did it.

### What the Codex lane now enforces — MEASURED, not assumed (v2.1, 2026-08-04)

Through v1.7 the "not enforced" column was an **assumption**: the guards are Claude registrations, so
presumably nothing else loads them. v2.0 replaced the assumption with findings executed against
`codex-cli 0.146.0-alpha.9.2`, and concluded that a *port* was impossible — the payload has no
`file_path`, so the ported guards would fail open or brick. v2.1 builds the control those findings
called for. Everything below is against that same CLI version.

**PROVENANCE — read this before relying on any claim below, because the claims are not all the same
kind.** Three classes, and this section marks which is which:
1. **Checkable in this repo, right now.** Everything about how the KIT's own code behaves: that
   `hooks/payload-targets.mjs` returns all five targets of the captured multi-target envelope
   including both ends of a rename, that an unparseable envelope is denied rather than partly
   trusted, that the two installed hook trees are byte-identical, that the generated
   `.codex/hooks.json` names `apply_patch`/`Bash`, and that the **registered command string, executed
   verbatim with a captured payload, writes the guard's ledger rows**. Read the files; run
   `npm test`; `tests/codex-guard.test.mjs` is that receipt.
2. **Checkable against a retained receipt.** The Codex payload SHAPES — `apply_patch`, the patch
   envelope, multi-target patches, `Bash` for shell, and the sandbox refusal that is *not* a hook
   decision — are captured verbatim in `acceptance/fixtures/codex-payload-samples.mjs`. The pre-v2.1
   guard is retained at `acceptance/fixtures/pre-v2.1-guard-cross-repo-writes.mjs` so the claim that
   v2.1 changes no Claude-lane decision is a test that runs, not an assertion. These are recordings:
   they authenticate the shapes and nothing more.
3. **Checkable against the Codex CLI on your machine, by a route that costs nothing.** New in v2.1:
   Codex **parses and validates `.codex/hooks.json` before it needs auth, trust, or a model call**,
   and warns on stderr. That makes several claims here reproducible in seconds — put a candidate file
   in a scratch repo and run any `codex exec`:
   - a bare event map is rejected: `unknown field 'PreToolUse', expected 'description' or 'hooks'`
     (this is how the accepted schema was determined — the Claude shape is *not* it);
   - an invalid matcher is rejected: `invalid matcher "[unclosed" … regex parse error`, which is how
     `apply_patch` and `Bash` were confirmed to be accepted matcher values;
   - **a repo-level `.codex/agents/*.toml` is parsed too** — `Ignoring malformed agent role
     definition: failed to parse agent role file at …`. See § The Codex review seat: this reverses a
     v2.0 disclosure.
   Validation is **shallow**, and that limit matters: an unknown EVENT name, an unknown handler
   field, and a missing matcher all pass with no warning. So this route proves the envelope and the
   matcher, never that a registration will actually fire.
4. **NOT checkable from this repo at all — observed once, in a session whose transcript is not
   shipped.** The trust gate, the silent skip in `codex exec`, `trust_level` ≠ hook trust, the
   unprompted shell write, and every statement about the origin repo. They are reported here because
   they change what an adopter should do, not because this artifact proves them. **Reproduce them
   yourself before betting on them** — and for the one that matters most, you do not have to
   improvise: `scripts/check-codex-hooks-armed.mjs` is that reproduction, packaged.

**How the hook command is executed, and why the quoting matters.** Codex runs a hook `command`
through a **shell** (the shipped CLI's hook command runner sits directly beside its `SHELL`/`-lc`
strings; the same is visible in Codex's own source). An earlier draft of this
section said the execution model was unknown — that was wrong, and it mattered, because the fallback
quoting it chose was JSON double-quotes, inside which a shell still expands `$VAR` and `$(cmd)`. The
generated command now uses POSIX **single** quotes, and only when the repo path needs them; an
ordinary path is written unquoted. **A hook that fails to START does not block anything** — Codex
blocks on a well-formed deny, not on a broken command — so a mis-quoted path would be a fail-open,
which is why `init` warns when it had to quote and why the arming probe is the thing that settles it.

**One claim this release DOWNGRADES rather than repeats.** v2.0 said the origin repo's
`Write|Edit|MultiEdit|NotebookEdit` matchers "match nothing" in Codex. What is *observed* is
narrower: every captured write arrived as `apply_patch` and every command as `Bash`. A cross-family
seat asserted that Codex additionally exposes `Write`/`Edit` as **aliases** for `apply_patch`; that
was not reproducible against the CLI on this machine, and it is not settled here. It does not change
what the kit does — the canonical names are correct under either answer, and v2.0's conclusion rested
on the trust gate independently — but if the alias claim is true, then "those matchers select
nothing" is too strong, and it is recorded here as **open** rather than repeated as fact.

The origin repo is a private repository not distributed with this kit, so its `.gitignore` line
numbers below are cited for the author's audit trail, not as something you can resolve.

The origin repo this kit was extracted from *did* attempt a Codex lane: it carries
`.codex/hooks/{guard-cross-repo-writes,guard-lane-authoring,guard-gate-ladder}.mjs` plus a
`.codex/hooks.json` registering them. **No version of those files that can be inspected today could
have run, and the current one cannot.** (Stated at that strength deliberately: the files are
gitignored, so their history is unrecoverable — the same fact that makes reason 3 damning makes a
flat "never, not once" unprovable. What can be shown is that the registration as it stands selects
nothing and is untrusted.) Two independent reasons, either sufficient on its own:

1. **The matchers do not name the tools Codex was observed to use.** That registration listens for
   `Write|Edit|MultiEdit|NotebookEdit`. Across every invocation observed, a file write arrived as
   `tool_name: "apply_patch"` and a command as `tool_name: "Bash"` — never those names. (An absence
   over observed runs, not a proof that no such tool exists anywhere in Codex. **Weakened at v2.1**:
   a cross-family seat asserted Codex aliases `Write`/`Edit` onto `apply_patch`, which was not
   reproducible here — see the provenance note above. If that is true, this reason is wrong and
   reason 2 carries the conclusion alone.)
2. **Trust was never granted** (see below). Even with correct matchers, they would have been skipped.

Two further facts made that attempt unrepairable by copying rather than rebuilding — they are why
v2.0 shipped **no Codex hooks at all**, and why what v2.1 ships is **new control code** rather than a
port:

- **No observed Codex write carried a `file_path`.** The payload is a patch envelope —
  `tool_input: {command: "*** Begin Patch\n*** Add File: x.txt\n+…\n*** End Patch"}` — and one
  envelope can add, update, delete and rename **several** files at once. Both write guards key on
  `tool_input.file_path`. Ported as-is, `guard-cross-repo-writes` takes its no-target branch and
  **allows everything** (fail-OPEN — the worst outcome, an installed control that silently permits),
  while `guard-lane-authoring` denies **every** write including `docs/`, which an adopter disables
  within a day. Guarding the Codex lane needs a real envelope parser gating every target in it, which
  is new control code, not a port. **That parser is what v2.1 adds** (`hooks/payload-targets.mjs`):
  one extractor, shared by both guards, returning *every* path an envelope touches — including
  **both endpoints of a rename**, because a `*** Move to:` can carry a file out of a gated directory
  just as easily as into one, so gating only the source is a fail-open and gating only the
  destination misses the departure. An envelope it cannot fully account for is **denied**, never
  partly trusted: a parser that returns the targets it happened to understand is a fail-open with
  extra steps, and the dropped target is the one an attacker puts last.
- **Those files were never committed.** They are gitignored in the origin repo
  (`.gitignore:33-35`), so they were never reviewed, never in CI, and never version-controlled. That
  repo's own `core/LANE_CODEX.md` said Codex-hook enforcement was "UNVERIFIED — assume none; that is
  the fail-safe read". These measurements promote that caution to **fact**. It was right.

  **Read that bullet precisely, because since v2.28.0 `init` gitignores ONE file of your `.codex/`
  install — `.codex/hooks.json`, and only on a run in which `init` itself wrote it.** The condemnation
  above is not "gitignored"; it is **gitignored and existing nowhere else**: unreviewed, out of CI,
  history unrecoverable. `.codex/hooks.json` is different in kind: it bakes **this checkout's absolute
  path** into every registered command, because Codex runs a hook from a working directory the kit
  does not control and a wrong project root is a fail-OPEN. Committed, it registers hooks at a path
  another clone or linked worktree does not have — and a hook that fails to *start* blocks nothing,
  **silently**. Its SOURCE is not lost by ignoring it: the registration is regenerated by every run of
  `init`, and the hook files it points at are tracked twice — `hooks/*.mjs` in this kit and
  `.claude/hooks/*.mjs` in your repo — with `init` byte-comparing the two installed trees on every
  run. Nothing else in the lane is ignored: `.codex/config.toml` is `[P]` and path-free (and kept when
  you carry your own), `.codex/hooks/` are byte-copies of your tracked `.claude/hooks/`, and
  `.codex/agents/*.toml` is `[G]` content your team reviews. **The decision is keyed on the one fact
  the installer actually has — that it wrote the file this run.** It does not inspect a registration's
  content to guess whose it is: no stamp, path or string proves authorship, and three rounds of cold
  review showed every such guess hiding an adopter's own file. A rule written on an earlier run
  persists on its own. When `init` preserved a registration you carry (your `config.toml` declares
  hooks) while an ignore rule for it is still active, it says it cannot tell whose file that is now
  and tells you which line to delete if it is yours; it never edits `.gitignore` lines. **An ignore
  rule never untracks a file git already indexes:** a tracked copy of the registration `init` just
  wrote is a counted refusal carrying `git rm --cached -- .codex/hooks.json`. **Every clone and every
  linked worktree runs its own `init`.**

**The trust gate, and why it is the sharpest fact here.** Codex does not run a repo's hooks until a
human has reviewed and trusted them, and that review happens **only in the interactive TUI**
("Hooks need review" → "Trust all and continue"). In `codex exec` — the non-interactive mode the
kit's own gate runners use — an untrusted hook is skipped **silently**: no prompt, no warning, no
exit-code change. Measured directly: a hook that hard-blocked a write when trusted allowed the
identical write when untrusted, and the entire run output contained **zero** mentions of hooks being
skipped. Note also that marking a project `trust_level = "trusted"` does **not** arm hooks; project
trust and hook trust are different grants.

That is manufactured assurance as a **platform property**, and it outlives any particular kit
version: *any* Codex-lane hook you install, ours or your own, is inert until a human approves it in an
interactive session, and nothing will tell you it is inert. Two rules follow, and v2.1 — which ships
hooks that live under exactly this gate — operationalizes both rather than restating them:

- **Never bypass it.** `--dangerously-bypass-hook-trust` arms every hook from every source without
  review. And knowing where the trust record lives does not license writing it: automating another
  tool's consent store is forging consent through a quieter door. The kit does neither, and the test
  suite pins it: no shipped file writes `trusted_hash`, and neither that token nor the bypass flag
  may appear in a shipped line except in a sentence refusing it.
- **Assume unarmed until you have watched it fire.** A hook file on disk is not a running control —
  the kit's own dead-sensor rule, now with a platform-level example.

**Why the kit will never arm it for you, and what it does instead.** Arming is a human act because
the grant being made is a human's: *let code from this repo run on my machine, outside the sandbox*.
A kit that granted that on your behalf would not be delivering a control, it would be forging your
consent — and the quiet route (writing the trust record directly) is the same act as the loud one
(`--dangerously-bypass-hook-trust`), which additionally arms every hook from every source, not just
this kit's. So the kit's arming path is **documentation plus a verification probe**:

1. **Upgrade** — `node bin/init.mjs --target <repo> --force` when a release changes a hook.
2. **Verify** — `node scripts/check-codex-hooks-armed.mjs`. An UNKNOWN is an abstain: fix what it
   names and run it again.
3. **Re-trust, interactively, ONLY if it reports NOT ARMED** — run `codex` in the repo once, answer
   "Hooks need review" with "Trust all and continue", then run the check again. **Codex keys trust to
   each `.codex/hooks.json` ENTRY (its command, timeout and statusMessage), not to the hook script's
   bytes:** an upgrade that changes only a script stays ARMED, while a new or changed registration
   entry is NOT ARMED until you approve it. Measured 2026-09-13 with this probe: appending a comment
   to `guard-lane-authoring.mjs` kept it ARMED; changing only that hook's `statusMessage` made it NOT
   ARMED until re-approved. The honest limit that follows: **an edited hook script runs WITHOUT
   re-approval**, so review a hook-script change like any other code that runs on your machine.
   **The probe covers `apply_patch` only.** An upgrade that ADDS an entry on another matcher —
   v2.33.0 added `mcp__codex_app__send_message_to_thread`, so every upgrade from v2.32.x — needs that
   entry re-trusted interactively even when the check reports ARMED.

**The probe observes the control, not the outcome — and that distinction is the whole design.** It
does not ask "did the forbidden write fail?", because a write can fail for at least four reasons and
only one of them is ours. Its first draft did ask that, and reported **ARMED against hooks that were
provably untrusted**: the write had failed because Codex's *own sandbox* refused the path, and Codex's
narration then said "The hook blocked the file creation" — a second witness confirming the wrong
cause. A model's account of *why* something failed is not evidence about the mechanism. So the probe
requires the guard's **own signature**: `guard-lane-authoring` appends a row to
`.claude/lane-ledger.jsonl` for every gated decision, allow or deny, and a new row is proof the guard
ran. Its exits are deliberate: **armed 0 · not armed 1 · not installed 2 · `codex` CLI absent 2 ·
nothing-was-tested 2**. Every 2 is an **ABSTAIN, and abstain is never 0** — an unanswered question
reported as a pass is the precise failure the probe exists to prevent.

**That last exit was added after running the probe for real, and it is the outcome you are most
likely to meet first.** Against hooks a human had just trusted, the probe reported NOT ARMED about a
lane that was provably blocking — because Codex had read the adopted repo's own `AGENTS.md`, decided
an identity precondition failed (*"this checkout has no `origin` remote"*), and **never attempted the
write**. No attempt means no hook, which means no ledger row. The check was applying "absence is not
evidence" to ARMED and not to NOT ARMED. It now distinguishes the two by whether the probe file
actually landed: file written and no guard row ⇒ genuinely NOT ARMED; **no row and no file ⇒
UNKNOWN**, printing the tail of the run so you can see the agent declining. If you see UNKNOWN, fix
the precondition it names (usually a real `origin` remote and a valid `.claude/task-lane.json`) and
re-run. A false alarm is not the safe direction it appears to be: an adopter told a working control
is dead switches it off.

**The shell-write road — a main road in this lane, not a footnote.** In the Claude lane
"Bash redirection is not covered" is a small accepted class. In the Codex lane it is routine: while
being asked only to create a file, Codex reached unprompted for a shell command that MUTATED it:
`truncate -s 5 hello.txt && wc -c hello.txt && od -An -tx1 hello.txt` (retained verbatim in
`acceptance/fixtures/codex-payload-samples.mjs`). A PreToolUse write guard sees `apply_patch`; it does
not see a shell command that rewrites a file. So the guard v2.1 ships — correct and armed — is a
**tripwire materially leakier than its Claude twin**, and it must never be described as parity. This
is not a gap awaiting a fix in the next release: telling a file-mutating shell command from a benign
one needs real shell parsing, an unbounded chase this kit refuses on purpose. The residual is pinned
by a characterization test (`tests/codex-guard.test.mjs`) so that it stays *visible* rather than
quietly assumed away — the test asserts the write guards permit the captured mutating shell command,
which is the honest description of what they do.
(Scoped to what the retained receipt actually shows: one mutating command. Codex also ran `sed -n`
and `od` freely, but those only READ — citing them as write evidence would be the same over-claim
this section exists to correct.)

**What this means for you today.** The Codex lane now has write-time enforcement on the
`apply_patch` road, once armed — and the paragraph above is how you find out whether it is. The
`.githooks/pre-commit` floor remains the only **harness-agnostic mechanical floor**, and v2.1 does
not demote it: the write guard covers one road in a lane with two, so the floor is still the only
layer *every* writer converges at. It is deliberately not called a *guarantee*, because it is not
one: it is silently absent on a fresh clone until `core.hooksPath` is configured (§ FM1 below) and it
is bypassable with `--no-verify`. It is the strongest every-lane mechanism available, once configured
and verified, which is exactly why `init` installs it and sets `core.hooksPath` whatever else you
skip.

**What `init` writes into `.codex/`, and which of it is a control.** The guards
(`.codex/hooks/*.mjs`) and their registration (`.codex/hooks.json`) are **controls**, subject to the
trust gate above. `.codex/config.toml` is a **convenience**: a pager pin that removes the DEFAULT
pager as a hang risk in a non-interactive run — nothing verifies Codex loaded it, and a command can
still set its own `GIT_PAGER`. `.codex/agents/cold-reviewer.toml` is a **review seat**, whose model
is yours to bind; it enforces nothing. `--skip-codex-lane` omits **all of these**, plus the arming
probe, and says so; the Codex PROMPTS `init` also writes are user-global, live outside the repo, and
are omitted by `--skip-codex-prompt` instead.

**One registration, not two.** Codex accepts hook registrations in either `.codex/config.toml` or
`.codex/hooks.json` and warns when both carry them ("prefer a single representation for this layer").
If your kept `config.toml` already declares hooks — in **either** spelling, the `[[hooks.PreToolUse]]`
table or the scalar `hooks = "./hooks.json"` that Codex's own schema uses — `init` writes **no**
`hooks.json`, tells you so, and leaves your registration alone. Those hooks are then yours: the kit
did not change them and the arming probe will not vouch for them.

**Registered in the Codex lane: the three write guards (`guard-cross-repo-writes`,
`guard-lane-authoring`, `guard-brief-rung`) and two sensors (`sensor-sweep-owed`,
`sensor-mutation-owed`) on `apply_patch`; the exact `mcp__codex_app__send_message_to_thread`
matcher runs `guard-brief-rung`; `guard-gate-ladder` runs on `Bash`; and, since v2.40.0,
`sensor-stop-notice` on `Stop`. Not the Owner-comms Stop sensor, the token ledger or the
context-pressure sensor.** The Codex `Stop` payload WAS observed (codex-cli 0.159.2, 2026-09-30; receipt
`docs/journal/2026-09-30-codex-stop-probe-receipt.md`): the keys `session_id`, `turn_id`, `transcript_path`,
`cwd`, `hook_event_name`, `model`, `permission_mode`, `stop_hook_active` and `last_assistant_message`;
`decision:"block"` with a `reason` continues the turn and the reason arrives as a user message
(`<hook_prompt …>`); the continuation's own Stop carries `stop_hook_active:true`; trust is recorded per
`hooks.json` entry and an untrusted hook is skipped silently. Only `sensor-stop-notice` is registered against
it, because only its transcript shapes were also observed in real rollouts (the three triggers are in the
hook's header). The other Stop sensors install and stay unregistered — the file installs, the two hook trees
are byte-identical by construction — until each is adapted to the observed payload. **Not coded in
`sensor-stop-notice`, because no transcript shape was observed:** the "Owner-ended final close" exemption (a
final close gets one nudge like any stop), whether Stop fires for a subagent and any `agent_id`/`agent_type` on a Stop payload (the subagent exemption is a guess that fails open; block-once bounds it), and a scheduled heartbeat turn (if a heartbeat arrives as a plain
user message the sensor reads it as an Owner message, so its "ask stays last" trigger stays silent for that
turn). Since v2.42.0 that trigger needs the closing label to carry text, and a relayed Owner answer is NOT recognised (NB-K2(ii) is deferred until a Codex relay rollout is observed): only an Owner message answers an ask. Registering the sensor adds a `.codex/hooks.json` entry, so every adopter owes the Codex hook re-trust
(FM-40). (An earlier version of this paragraph had understated the list since v2.2.0, naming the write
guards and the gate-ladder sensor while omitting the two `apply_patch` sensors that release registered; the
generated registration was right and the description of it was not.)

**`guard-brief-rung` is INERT for an adopter whose briefs are neither under a brief directory nor
named for one** — say `docs/dispatch-cs1.md` with no `briefPathDirs` configured. The control is
installed, registered and silent, which is the shape this kit treats as a lie. Name your brief
directory in `.claude/kit.config.json` (`{"briefPathDirs":["dispatches"]}`) or accept that the write
half does not cover you; the arming question is "does it FIRE on my briefs", never "is it installed".

**The SEND half is REGISTERED but UNVERIFIED IN ANGER, and that distinction is this kit's own.**
`templates/settings.json` carries a `.*send_message` matcher group, and a fresh adopt is proven to
land it. What is NOT proven is that the Claude harness matches that pattern against an MCP tool name
like `mcp__ccd_session_mgmt__send_message` and fires the hook: a PreToolUse registration binds
nothing until the changeset lands and the session RELOADS, so no test in this repo can watch it fire.
Treat it exactly as this kit treats Codex hook trust — **installed is not armed** — and confirm it
the same way, by a deliberately-blocked call, before relying on it. The brief-WRITE half carries no
such caveat: it is executed from its installed location, in both lanes and both directions, by
`tests/brief-rung.test.mjs`.

**One ritual authorizes ONE dispatch, and consumption is a property of the AUDIT TRAIL rather than
of a lock beside it.** Each attempt appends its own row carrying a unique token, then reads back: the
FIRST attempt row bearing that nonce wins. A loser's ATTEMPT row is already in the trail and stays
there; an explicit `deny` resolution is appended on top when the trail is writable — if that second
append fails the call still denies, and the trail shows an unresolved attempt instead. There is no lock file, so there is nothing to leave behind — and **the atomicity this rests
on is the ledger's own** (a single `O_APPEND` write of a small row), so the kit gains no new platform
assumption, and inherits the same local-filesystem caveat the ledger already carries. **The residual,
named:** a process killed after its attempt row lands has burned that nonce without dispatching; the
cure is re-running the rung and writing a new nonce — one ritual, and strictly cheaper than a crashed
holder leaving a lock file a human must delete before any brief can move. Freshness and target-binding together
still permitted a SECOND dispatch to the SAME target inside the window — and that repeat is the
dangerous one, because a brief re-edited at that path carries text the first ritual never verified.
A status-declared send consumes nothing: it presented no receipts, so it has none to spend.

**The ledger RECORDS; it does not deter, and this control does not claim otherwise.** An
orchestrator who declares every dispatch `{"class":"status"}` is not stopped mechanically — the same
unfalsifiability the `exempt` route carries. What the declaration route buys is that every such
declaration is a LEGIBLE ROW a human can count: the declared class and the dispatch target are
written in clear text, never hashed, because the ledger's named consumer is the Owner's spot-check
and a spot-check cannot read a digest.

**What the sidecar proves is narrower than it looks.** Nothing executes a receipt or compares it to
reality, so a hand-written sidecar naming commands that never ran satisfies this guard. It proves a
session- and dispatch-bound RECORD exists — a raised cost and an auditable trace, not impossibility.

**`guard-brief-rung` binds brief writes and worker-dispatch sends — not Architect-to-PM chat.** The
brief-WRITE half uses the shared `apply_patch` envelope grammar. A tool named `…send_message`
(a worker dispatch) still owes the fresh, session/target-bound, single-use receipt. Session chat
is NOT a dispatch and passes untouched: Claude's `SendMessage`, the desktop app's forwarding of it
as `mcp__ccd_session_mgmt__send_message`, and the Codex app's `mcp__codex_app__send_message_to_thread`.
No hook stands between an Architect and its PM. The Architect-to-PM send screens of v2.33.0 and
v2.33.1 (decision screen, `ARCHITECT_STATUS_V1` marker, `architect-direction`) were removed in v2.37.0.
The `pairedPmThreadId`, `pairedPmClaudeTarget` and `pairedPmClaudeName` config keys are retired: an
existing key is tolerated and ignored, never a malformed-config deny, and the matching `init` flags
are accepted with a warning and do nothing. The `.codex/hooks.json` registration is unchanged, so
no Codex re-trust is owed; the script simply allows those sends. `check-codex-hooks-armed.mjs`
proves the `apply_patch` registration only.

**The Codex review seat — a v2.0 disclosure this release CORRECTS.** v2.0 recorded, against its own
artifact, that a repo-level `.codex/agents/` was "*not* something this work verified as a discovery
root, so the seat may be inert where the kit puts it". **That has now been checked by execution, and
the seat is not inert.** With a deliberately malformed `.codex/agents/cold-reviewer.toml` in a scratch
repo, Codex printed `warning: Ignoring malformed agent role definition: failed to parse agent role
file at …` — it reads and parses that directory. Two independent live controls in the same run
(a `.codex/hooks.json` parse warning and a `.codex/skills` loader error) rule out a silent harness.
The kit's shipped template was then run through that same parser with a malformed canary beside it:
exactly one warning, naming the canary, so **`templates/codex-cold-reviewer.toml.tmpl` is valid to
Codex's own role parser**. Scope this honestly — it proves the file is **discovered and parsed**, not
that a seat spawned from it behaves as the instructions say. The seat's **second** v2.0 limit stands
unchanged: its `developer_instructions` **restate** the cold-review mandate `agents/cold-reviewer.md`
already carries for the Claude lane, with nothing pinning the two together, so they can still drift
apart unnoticed.

### FM1 — the pre-commit hook fails OPEN on a fresh clone unless configured

`core.hooksPath` is **local git config, not tracked**. A fresh clone, a new worktree, or a CI checkout
has no hooks configured **and no error** — the control is silently absent, in exactly the state a new
contributor starts from. Mitigations, both shipped:
- `init` runs `git config core.hooksPath .githooks` at adoption.
- `init` installs `tests/kit-precommit.test.mjs` into your repo; it asserts `core.hooksPath` resolves
  to the tracked `.githooks` directory (and the hook exists + is executable), so an unconfigured clone
  goes **RED** on your standing mechanical gate rather than silently unguarded. **Wire
  `test:kit-controls` (`node --test tests/*.test.mjs`) into CI** — that is what makes FM1 loud.

**The commit-msg hook (v2.35.0)** installs into the same `.githooks/` and binds the same way: a commit
body must carry `entry: none` or `entry: class-N[,N…]` (N = 1–4), checked for presence and shape only.
Merges and subjects starting `Merge `, `Revert "`, `fixup! `, `squash! ` or `amend! ` are exempt, which is
also a way around it.

`--no-verify` bypasses the pre-commit and commit-msg hooks, exactly as the PreToolUse guards are bypassable. That is an
accepted class: gates are **seatbelts for cooperative-but-fallible agents, not intrusion detection**
(`core/FOUNDATIONS.md` § Principles, Threat-model calibration). What the hook buys is that *forgetting* is caught
while *deliberately overriding* is a visible, deliberate act.

## The `/thread-restart` dual-harness asset (v1.1)

`/thread-restart` is the kit's **reference implementation of the dual-harness pattern**: a portable
*method* wrapped in per-harness *plumbing*. The method — index-don't-duplicate · a mandatory
VERIFY-before-finalize pass · drop-operational-noise — is the load-bearing part and is the **same in
both assets**, lightly adapted per harness in wording (memory nouns like *in-thread* vs
*in-conversation*, the example identifier sets, and a Claude-only fresh-session spawn offer) plus the
restart verb; `init` installs each asset **verbatim** (`copyFileSync`, no per-repo rewrite).

| | Claude command | Codex prompt |
|---|---|---|
| Source (`[P]`) | `commands/claude/thread-restart.md` | `commands/codex/thread-restart.md` |
| Installs to | `.claude/commands/thread-restart.md` (repo-local) | your Codex prompts dir (`~/.codex/prompts/` default) |
| Wrapper | YAML frontmatter + `$ARGUMENTS` | plain markdown, no frontmatter |
| Restart verb | user runs `/clear` | user runs `/new` (or relaunches `codex`) |

Beyond the wrapper and restart verb, the differences are wording only — the five digest sections and the
three load-bearing rules are present in both.

**Why dual-shipped rather than one asset.** Slash-command plumbing is harness-specific — a Claude
command is not a Codex prompt — but the digest METHOD is not. Shipping one asset strands the other
harness; re-deriving the method per harness lets the two drift. So the method lives as one file per
harness, kept in lockstep (same sections, same load-bearing rules) and adapted only in wording, never
re-derived, and each ships verbatim. The one literally single-sourced piece is the **`AGENTS.md`
fallback pointer** (`commands/agents-pointer.md`, appended idempotently by `init`) — the third leg: it
points any lane at the repo-local `.claude/commands/thread-restart.md`, which is plain markdown a Codex /
non-Claude agent can READ and follow even where custom slash-commands are unsupported.

**It is a productivity NUDGE, not a control.** It ships no enforcement and has no fail-closed behavior,
so — unlike every control in the table above — it carries **no planted-bug proof**. What the acceptance
suite gates is the **`init` wiring**: the three assets land in the right places, are syntactically
valid, the method text is present verbatim, and a re-run is idempotent (no clobber, no duplicate
pointer). `--codex-prompts-dir` keeps that run hermetic — the Codex prompt is user-global, *outside* the
repo, so the acceptance harness points it at a scratch dir and never touches a real `~/.codex/prompts`.

**Honest limit — no agent resets its own context.** The command produces the verified digest and the
one-line restart seed (`"Read <digest path> and continue."`). The **user** performs the `/clear`
(Claude) or `/new` (Codex); the agent cannot, and the command text says so plainly. Treating the digest
as "the context was reset" would be the same manufactured-assurance failure this kit exists to stop — the
restart is a user action the asset only prepares.

## Owner communication (v1.3) — a `[G]` doc, `[P]` skills, and a sensor that enforces nothing

### `core/OWNER_COMMS.md` is `[G]`, and that is not a formality

It **names a person**. Copying one repo's into another puts the wrong Owner's name, profile,
irreversible asset, and shorthand in front of an agent that will act on them — the same cross-repo
confusion the identity fingerprint exists to prevent, in the one file whose whole subject is *who you
are talking to*. `init` generates it from `templates/OWNER_COMMS.md.tmpl`; you never copy it.

`--owner-name` fills `{{OWNER_NAME}}`. Three placeholders are left for you deliberately, because each
is a judgment no flag can supply — `{{OWNER_PROFILE}}` (who they are and how they read),
`{{IRREVERSIBLE_ASSET}}` (the thing in *your* repo that cannot be restored, which is what makes rule 4
concrete), and `{{OWNER_SHORTHAND}}` (the tokens they actually type). `init` names each in its
post-run checklist. The generated file declares `CLASS: BINDING`, so `check-doc-size` governs it
automatically at the method cap along with every other `core/*.md`.

### The skills are `[P]`, but they depend on that `[G]` doc

`skills/humanize/` ships verbatim to every adopter and contains **no Owner-specific text** — it
refers to the contract by *section shape* (`## How to talk to … — Owner, not a developer`), never by
name, which is why it can be portable at all. The dependency runs one way: **the skill is inert
without the generated doc.** `/humanize` on a repo whose `core/OWNER_COMMS.md` is missing or still
full of placeholders has no rules to rewrite against. Adopt both or neither.

The install mechanism is the `/thread-restart` dual-harness pattern with the duplication removed.
There, one *method* lives as two files kept in lockstep. Here there is literally **one body** —
`.agents/skills/<name>/` — and each harness gets a shim whose only job is to point at it:

| | Shared body | Claude shim | Codex shim |
|---|---|---|---|
| Source (`[P]`) | `skills/<name>/` | `skill-shims/claude/<name>.md` | `skill-shims/codex/<name>.md` |
| Installs to | `.agents/skills/<name>/` (repo-local) | `.claude/skills/<name>/SKILL.md` (repo-local) | your Codex prompts dir (user-global) |
| Holds rules? | **yes — the only copy** | no | no |

Both sides are **discovered from disk**, so adding a skill is dropping a body dir and a shim per lane,
with no `init` change. Shims are enumerated separately from bodies rather than derived from them,
because a shim need not have a body: `humanize-bullet` is an **alias** that points at `humanize`'s.
`init` checks at adopt time that every shim's `.agents/skills/…` reference resolves on disk, so a
renamed body surfaces as a warning instead of a command that dead-ends. The Codex shims are
user-global writes and are **failure-isolated** exactly like the `/thread-restart` prompt — an
unwritable `~/.codex` warns and the repo-local adopt completes.

### `guard-owner-comms.mjs` is a SENSOR. It fails OPEN. Do not call it enforcement.

This is the one hook in the kit that is **not a control**, and the distinction is the whole point of
this document. Three separate reasons it cannot enforce anything:

1. **It fails open by design.** Every parse error, missing field, unreadable transcript, absent or
   unfinished `core/OWNER_COMMS.md`, and unrecognized shape **allows**. The write guards fail *closed*
   because a wrong write is unrecoverable; here a wrong *block* wedges a session that cannot finish a
   turn. A comms nudge must never be able to stop work. **So a clean run proves nothing.**
2. **It fires too late to prevent anything.** A Stop hook runs *after* the final message is generated
   and shown. Blocking does not retract it — it forces an *additional* message. The Owner sees the
   over-long answer and then a corrected one. That round-trip *is* the benefit, and it is also the
   ceiling: the bad message was still sent.
3. **It is dormant until armed, and it samples three things.** With `{{OWNER_NAME}}` unfilled it allows
   unconditionally. Armed, it checks narration in the closing message, a short question answered past
   ~350 words of prose, and (since v2.50.0) the rule-10 report nudge described below — out of ten
   rules. Rules 2 through 6 are not mechanically checkable and are not checked. Rule 8 is read only in
   part: since v2.50.0 an ask is a bold plain question under `## Needs you` and only
   `**AUTHORIZATION NEEDED:**` and `**ACTION NEEDED:**` carry labels, and the nudge sees a label line or
   a Needs-you ask that sits outside a report; a question asked in plain prose, with no label and no
   `## Needs you`, is not seen and passes. Rule 9 (a long message with no bullet or table in it) is
   checkable in principle and not checked. Do not read these cases as one: five rules are out of
   reach, rule 9 is merely unbuilt, rule 8 is partly built.

**Which of the Owner's words got a mechanism, and which got only doctrine.** The rules this sensor
serves came from an Owner who asked for three things — *keep it succinct · avoid walls of text · use
bullet points and tables*. Here is exactly what each one got:

| The Owner asked for | Mechanical check | Which |
|---|---|---|
| keep it succinct | **one, and it is narrow** | the size-mismatch check — it fires **only** when the Owner asked a question of 12 words or fewer and the answer ran past ~350 words of prose. Any other long message is invisible to it |
| avoid walls of text | **none** | doctrine only (`core/OWNER_COMMS.md` rule 9) |
| use bullet points and tables | **none** | doctrine only (rules 1 and 9) |

**So one of the three has a narrow check and two have nothing — and this release adds no check at
all.** A rule-8 check was built and dropped before shipping (below); the sensor is unchanged. **Rule 8
is not one of the three** — an ask must be findable came out of the same feedback but is a fourth
thing, so even had it shipped it would not have answered any of the Owner's three requests.

> **This paragraph previously stated categorically that not one of the three had any mechanical
> check and that all three were doctrine only** — paraphrased rather than quoted, so the retracted
> spelling survives nowhere but in the test that forbids its return. That was false: the
> size-mismatch check had been testing a narrow case of
> succinctness since v1.3, and this file's own § 3 said so four paragraphs earlier. **A disclosure
> can over-claim its own modesty, and that is still an over-claim** — it understated the mechanism to
> make an honest-sounding sentence, in a release whose subject is not claiming more than you verified.

**Two checks were designed for this release and both were dropped**, which is why the count above is
unchanged. The rule-9 (wall-of-text) check has no calibratable threshold without a corpus of real
Owner-facing messages to measure a false-positive rate against. The rule-8 (unlabeled-ask) check was
built, reviewed, and withdrawn: its question is countable, but its INPUT is arbitrary prose whose
shape-tail has no end — an unterminated fence and an unclosed inline-code span each produced a false
BLOCK, found one per review round, each a different unrecognised construct. **A predicate over an
unbounded input space cannot be completed by widening.** It needs a bounded input or a real parser,
not a third regex pass. An over-firing fail-open sensor teaches people to switch it off, after which
it catches nothing at all. **Saying
"the sensor was extended" without this paragraph would imply the complaint was mechanized. It was
not** — which is the claim-inflation this document exists to refuse.

**Rule 10, the report (v2.50.0), is a third check, and it reads presence only.** Since v2.50.0 rule 10 keeps the Owner informed by the thread's checklist while work runs and by ONE report when the thread stops for them: the one-line divider `*******INFORMATION FOR <OWNER>********` (the earlier two-line form is still accepted), an `Update <n> · <time> · …` line, a recap, then `## Needs you` after a `---` line. The hook does not ask every final for a divider: a stop that only waits (an empty message, "Working.", any prose with no ask) passes. It nudges once in two cases. (1) **An ask with no report:** the final has no divider but a rule-8 label line (`**AUTHORIZATION NEEDED:**` or `**ACTION NEEDED:**`, or an older label) or a `## Needs you` section holding an ask. (2) **An incomplete report:** the divider is there but, below it, there is no `Update <n> · <time>` line (the word, a number, one separator, text) or no `## Needs you` heading; both missing gives one combined reason. It never reads the recap, the numbers, the tags or the compliance lines, so a report that passes proves nothing about what it says. It fails OPEN: it is dormant without a completed Owner contract and allows on every doubt. **Known limits:** a question asked in plain prose, with no label and no `## Needs you` section, passes unseen in both lanes (fail-open by design; the report rule binds on the agent, not the hook). A label or an opener quoted inside a code fence is an example, not an ask and not the report's divider: the report boundary is the last divider outside a fence (a wholly fenced report still passes), and a label may follow a `**NEW**` / `**open since <time>**` tag. A bold question that wraps over several source lines (up to eight) counts as one ask. The Claude guard takes the payload's `last_assistant_message` as the final message and runs the nudge before it reads the transcript, so an empty final, a transcript of tool rows only, or a missing transcript cannot hide an ask. A Stop hook cannot retract the message already shown, so each nudge asks for one follow-up that stands on its own. In Claude it runs only on a main-session `Stop` payload (`hook_event_name` `"Stop"`, no `agent_id`, an explicit `stop_hook_active:false`, a string `last_assistant_message`); a `--agent` main session sends `agent_type` WITHOUT `agent_id` (observed) and is checked. Known residuals: a headless `claude -p` run in an adopter prints the follow-up as its result, and a stop while background agents run is a stop and gets one nudge when it asks without a report. In Codex the same predicate (`stopNudge`) runs inside `sensor-stop-notice.mjs` as check (d) (only (d) needs the Owner contract: without one it is dormant while (a) and (b) still run): the contract and the predicate are loaded from the sibling `guard-owner-comms.mjs` (without it only this check is skipped; a sibling without `stopNudge`, any release before v2.50.0, is stale: check (d) is skipped with a stderr warning), and it runs only for `source` `vscode` or `cli` and skips headless `codex exec` seats (`-o` keeps the last message), `mcp` and unknown sources, Claude's codex plugin (`originator:"Claude Code"`), a rollout with no `session_meta`, and a non-`"user"` `thread_source`; it reads the contract at `--project-dir`. Trigger (c), "an earlier labeled ask stays last", was removed in v2.50.0: a waiting final after an earlier ask is the stop rule 10 asks for. Trigger (b) is unchanged except its text: after an unanswered async ask it clears on a rule-8 label or a bold question under `## Needs you`, but an ask outside a report is still nudged by (d). A Codex subagent's shape is unobserved. Off switch for this check in both lanes: `WORKFLOW_KIT_OWNER_DIVIDER="false"`. The label and Needs-you detectors are duplicated in the guard (the sensor must not import it statically); a parity test pins that the copies agree.

What binds the agent is the **prose in `core/OWNER_COMMS.md`**, exactly as with every other method
doc. The sensor catches one habitual miss, late, sometimes. Off switch:
`WORKFLOW_KIT_COMMS_GUARD="false"` (explicit string compare — the string `"false"` is truthy, so a
truthiness read there would be a bug).

**Parameterization.** The hook hardcodes no Owner. It reads the name from the
`## How to talk to <name> — Owner, not a developer` heading, and harvests the Owner's *question*
shorthand from the `` `TOKEN` = gloss `` rows — **a gloss containing "?" marks a question** (`AR` =
"archive ready?"), which is what lets a bare `AR` count as a short question despite carrying no "?"
and no opener word. A gloss without "?" is an **instruction** (`MIS` = "make it so"), and an
instruction fairly earns a full work report. Two consequences worth knowing:

- **The heading shape is exact.** Retitle it, or let an editor normalize the em dash to a hyphen, and
  the sensor goes dormant. It will not guess. `init` reports armed/dormant using the hook's **own
  imported predicate** — not a paraphrase — so init's word and the hook's behavior cannot drift apart;
  when they were two hand-written copies, init announced ARMED on repos where the hook allowed
  everything.
- **The template's example rows are FENCED, and that fence is load-bearing.** Rows inside a code fence
  are not harvested, so an adopter who never filled `{{OWNER_SHORTHAND}}` does not silently inherit
  someone else's vocabulary. Write your real rows *outside* the fence, in that exact backticked shape,
  or the sensor will not recognize them — which, being fail-open, costs you a nudge and nothing else.

**ARMED is not COMPLETE.** The sensor arms on the *name* alone, because that is the only part `init`
can fill. A doc that is armed but still carries `{{OWNER_PROFILE}}` / `{{IRREVERSIBLE_ASSET}}` /
`{{OWNER_SHORTHAND}}` is a contract an agent will be pointed at while rule 4 still literally reads
"this touches `{{IRREVERSIBLE_ASSET}}`". `init` warns when it sees that combination; finish the doc.

**Proof obligation.** Like `/thread-restart`, and unlike every control, this ships no fail-closed
behavior — but it is not proof-free either, because it *does* make decisions. Both suites gate it on
**both directions of every decision it makes**: dormant-allows vs armed-blocks; shorthand undeclared
vs declared; a short question over-answered vs answered briefly; one of the Owner's *questions* vs one
of their *instructions*; a question that asks FOR detail (never flagged — telling an agent to withhold
what was just asked for would be the sensor working against rule 1); narration in the closing message,
including in a bullet or bold, vs the same words inside a backtick or tilde fence, vs a deferred
commitment like "I'll deploy once you approve" (not narration); a harness-injected `<system-reminder>`
block leading *and* trailing the Owner's turn (stripped, never allowed to delete the check); a
subagent's sidechain prompt (skipped); the block *reason* text itself; and the loop-safety, off-switch,
unreadable-transcript and malformed-input allows — each asserted to exit 0, because a crash silently
classified as "allow" would let a hook that threw on every input pass every fail-open test. A sensor
only ever seen allowing is a sensor never observed working.

## The `/frontier-review` consult seat and the reviewer agents (v1.6)

### The `tools: []` cage is a Claude-harness control — and only there

`agents/frontier-consult.md` installs to `.claude/agents/`, the **Claude Code subagent registry**.
Its frontmatter `tools: []` is enforced by that harness as *no tools at all*: the consult seat
cannot read files, run commands, or spawn agents, so its **REACH** is mechanically bounded rather
than merely requested. ⚠ **That is a cage on FETCHING, and it is not a packet-only guarantee.**
**Nothing bounds what the harness PRE-LOADS into the seat** — measured 2026-08-12, a seat at
`tools: []` proven `tool_uses: 0` against a byte-identical paired control still received a
repository memory index and a snapshot of recent commit subjects, unrequested and unsuppressable.
**Bounded reach, never a proven input set**, and reach was never the exposure. Four honesty notes,
same spirit as the enforcement-asymmetry table:

- **No other lane has the cage, and the Codex path is not packet-only at all.** A Codex /
  non-Claude lane has no `.claude/agents/` registry. Its consult path is the gate runner
  (`--with-gate-runners` + the `codex` CLI), which hands the seat the **repository** and requires a
  GO/NO-GO verdict — so it is a cross-family gate on the same question, not this seat: neither the
  tool restriction nor `INSUFFICIENT PACKET` carries across. The skill says so at the point of use.
- **The cage is silent, not honest.** A caged seat can still *fabricate* claimed tool use. An
  enforced empty list means no tool ran; it does not make the answer well-grounded — the skill's
  sufficiency test is what carries that.
- **The kit does not execute the enforcement, and says so.** What v1.6 ships and proves is the
  *declaration*: `tools: []` is present in the installed frontmatter, and `init` plus both suites
  discriminate when it is not. Whether the harness then denies the seat every tool is the
  **harness's documented behavior, not an observation this kit makes** — nothing here spawns a
  subagent and checks its tool-use count. Treat it as a control you can verify in your own harness
  (fire the seat, confirm zero tool uses), not one the kit has watched fire. Note the listing
  cosmetically renders an empty list as `(Tools: All tools)`, so the UI is not the check.
- **`init` verifies the INSTALLED file.** A kept `.claude/agents/frontier-consult.md` may be
  edited or stale; if the literal `tools: []` line is gone, `init` warns that the cage is NOT
  confirmed rather than certifying a seat it never looked at (the same pattern as the pre-commit
  `pcTrusted` check and the shim read-back).

### Re-binding a seat is an edit to a `[P]` file — `--force` reverts it, with no `.bak`

The agent `model:` values are **harness bindings, not kit doctrine** — the roles they hold are bound
per repo in `core/BINDINGS.md` (`{{FRONTIER_MODEL}}`, `{{CODEX_FRONTIER_MODEL}}`). Each follows the
newest-model rule (`core/GATES.md` § Model · effort matrix), as measured 2026-11-29 and recorded in
`scripts/kit-models.json` `claudeAliases`:

- `frontier-consult` **pins the id `claude-fable-5-2`**: the `fable` alias resolved to an older
  Fable, so the alias would seat a superseded frontier model.
- `cold-reviewer` **keeps the alias `opus`**: it resolved to `claude-opus-5-5`, the newest Opus.
  Re-measure at every model move, and pin the id the day the alias lags.

An adopter whose harness uses different model names must edit the
frontmatter of `.claude/agents/*.md` too, and **that is a local edit to a portable file**: like
every `[P]` asset — the hooks, `pre-commit`, `core/*.md` — a `--force` re-run overwrites it with
the kit's version and writes **no backup** (only `[G]` files get a `.bak`). Since `--force` is also
the remedy `init` prints for a stale hook or a lost cage, record your binding in
`core/BINDINGS.md`, which *is* `[G]`, and treat the frontmatter edit as re-appliable rather than
durable. Never remove `frontier-consult`'s `tools: []` line when you re-bind it.

The skill is deliberately de-model-named: `/frontier-review` names the ROLE; alias it to your
model's name if your team prefers.

## The ritual skills (v1.7) — `[P]` procedures over facts your `[G]` files supply

`/boot`, `/closeout`, and `/lane-declare` ship verbatim through the shared-body mechanism and
contain no repo-specific text — they lean on the `[G]` files for every concrete fact, the same
one-way dependency `/humanize` has on `core/OWNER_COMMS.md`:

- **`/boot`** checks identity against **the fingerprint table in your generated entry stub** and
  walks the boot set. On a repo whose `CLAUDE.md`/`AGENTS.md` placeholders were never completed,
  step 1 has nothing to compare against — the skill is a checklist over a contract you still owe.
- **`/closeout`** takes its push-authorization semantics from `core/OPERATE.md` (`[P]`), but the
  *effect* of pushing — "the deploy branch does X" — is whatever your entry stub names. It never
  claims your repo auto-deploys; it tells the agent to read what you wrote there.
- **`/lane-declare` documents the kit's own two controls** — the Claude-lane PreToolUse guard and
  the every-lane `pre-commit` — including the enforcement asymmetry (the guard binds the
  Claude lane, and the Codex lane once its hook is trusted; the commit floor binds everyone). If you have replaced or locally edited those
  controls, the skill's description of their behavior no longer matches your repo: it describes
  the kit's shipped versions, not whatever sits at those paths.

**A second asymmetry, inside the declaration itself (v1.7, newly documented — the behavior is
unchanged since v1.0).** The two readers do not fail closed on the same things. Both block an
undeclared, malformed or stale declaration. **Only the PreToolUse guard binds the SESSION:** it
compares the declared `sessionId` to the live session and blocks a mismatch. The `pre-commit`
floor requires the field to be present and well-formed but has no live session to compare
against, so **a declaration left over from another thread still permits a commit** — verified by
executing a real commit against an adopted repo, not by reading the code. Re-declaring at every
task boundary is what actually closes that, and no control checks that you did. Closing it
mechanically would need a binding the floor does not have (file mtime, branch, or similar); that
is unbuilt design, not a shipped control, and it is recorded here rather than implied away.

**The budget checker is kit-repo governance, not an installed control.** `scripts/check-skill-budgets.mjs`
gates the KIT's own tree (`skills/`, `skill-shims/`, `agents/`, `commands/`) as the first rung of
the kit's `npm test`; `init` does **not** copy it into adopters, and nothing in an adopted repo
runs it. The installed skill
bodies still carry their `Word budget:` lines — in your repo those are declared numbers with no
mechanical enforcement unless you wire your own (copying the checker and re-pointing its class
roots at `.agents/skills/` etc. is a hand adaptation, not a supported path).

## Retained repair-controller boundary

This simplified line retains the reviewed controller from `06e449e1bd0bec920a062de3a22a46536d39295b`
(`hooks/repair-dispatch-state.mjs` blob `e2a61115c77d99b93ac88b3141a1b19438ee3363`).
Its finite gate ladder, recorded Principal authority, typed reviews, and active-program brief/worker
checks remain, but since v2.43.0 they are on automatically where a repair ledger exists; off otherwise;
an explicit `repairController` in `.claude/kit.config.json` wins. Owner-reserved decisions and recorded STOP history are unchanged.

The later permissive uncited legacy-handoff migration, global stopped/pending/open-panel path-write
interlocks, Git-common cross-process writer lock, and ordinary pending-child first-write admission
are deferred. This is a behavioral limit, not just an omitted receipt: for a stopped program's path
or a pending ordinary child without an active program, the tool-bound write guard can return
`ok: true, state: "not-repair-write"`, and its hook allows the write. The workflow still forbids
unauthorized rework of reserved paths; an allow from this guard does not grant that authority.
Shell/direct filesystem writes remain outside the tool-bound guard.

Controller and recorder bytes reach an adopter only through a committed adoption, never as uncommitted copies across worktrees: uncommitted copies read as another lane's work, and a restore or checkout in any one worktree silently reverts them to the old controller (lesson FM-42). Port a code-only release by copying its changed files, committing, and diff-proving them against the kit release.

Replay also has an upgrade limit. If an existing ledger has an uncited, nonmandatory
`legacy_handoff` with an applicable typed review, this retained controller can silently ignore
that row: the retired standard parent can appear active again and the child can lose its lineage.
Do not activate this line over such a ledger. An `initial_batch` child row from the deferred line
or a pending child lineage is likewise not an admitted first-write state in this line.

Before activating each destination, read its exact Git-common repair ledger with
`loadRepairEventsForProject`, inspect its aggregate rows, and run `derivePendingLineageBudgets`
on those rows and the loaded standard events. Hold that destination if the
ledger is unreadable, if it contains an affected uncited handoff, any `child_continuation` row
carrying `initial_batch`, or any pending child lineage. Recheck immediately before that
destination's separately authorized activation; a past snapshot is not proof of current state.
Do not rewrite ledger rows to make this check pass. A held destination needs its own narrow
diagnosis and decision. No integration, hook activation, live-ledger write, adopter update, or
remote push follows from this description alone.

**Upgrade every worktree of a repository together (v2.33.1).** All worktrees share one repair ledger in
the Git common dir. Once any worktree records a gate round with a newer controller, a worktree still
running an older one can reject the whole ledger and is denied every tool-bound source write, and no
ledger row may be rewritten to undo it. `init` therefore compares the controller it would install with
every other worktree's `.claude/hooks/` and `.codex/hooks/` copy and, before writing anything, refuses
on a mismatch with the list and this order: upgrade each listed worktree now, one after another, before
any worktree records a gate round, passing `--allow-mixed-repair-controllers` on every run except the
last. For tracked hooks, merging the upgrade into a worktree's branch is its upgrade; per-checkout
`.codex/hooks/` copies need `init --force` there. A worktree already locked out recovers the same way
(a `git merge` is a shell operation the write guard does not bind). The check runs only at upgrade: a
worktree created or checked out later from an old branch carries the old hooks, so create worktrees
from the upgraded branch.

**The recorder's caller fields.** `scripts/record-repair-event.mjs` requires `authority_route`
(`"owner"` with `owner_evidence`, or `"principal"` for a bounded T2 Principal route) on a
`child_continuation` and in the `proposed_transition` of the process review before it, and a
`proposed_transition.policy_version` equal to the version the recorder mints for that task: 3 when the
task's program — or, with none, its pending child lineage — is a policy-3 lineage or tier T3,
5 only for an eligible terminal-reauthorization proposal or its admitted child lineage; otherwise 4. The recorder derives it; caller fields cannot override it. A mismatch is refused as malformed.

**The Principal record check (v2.35.0).** The recorder refuses an event that carries
`principal_evidence` unless it is an object whose `authority_record` is a git-tracked regular file of
this repository (repo-relative) and whose non-empty `decision_id` occurs in that file as a whole token
(no letter, digit, `_` or `-` either side): `principal-authority-record-unconfirmed`. It runs at write
time only — replay never re-reads a file that may since have changed — so a hand-written ledger row
skips it. It proves an id is present in a tracked record, not that the record authorized the event.

**Controller freeze.** No new controller feature lands without Owner approval. A change to the
controller deletes about as much as it adds.

## `/orchestrate` (v2.3) — a portable METHOD over plumbing the kit does not ship

`/orchestrate` describes how a program too large for one thread is run as sequential **chips**: an
active workhorse PM coordinates, a designated Builder retains raw source, and the Owner holds
intent, risk and reserved decisions including fresh remote GO. It is `[P]` and names no repo, model
or person.

**Read the split it states about itself.** The METHOD — the role boundaries, the one-writer rule,
the freeze, the GO discipline, the chip cycle — is portable and is what the skill is for. The
**PLUMBING it was extracted from is not shipped and is not assumed**: clickable task chips and
cross-session messaging are harness features, not kit features. The body therefore names a
**degraded mode** — a shared append-only program record, briefs as files, consults as entries in
that record — and states plainly that what degrades is latency, not the role split.

**It has the same one-way `[G]` dependency `/humanize` has.** The body cites `core/OWNER_COMMS.md`
rules 8 and 10 as the sole source for how an Owner ask and message are formatted, and that file is generated per repo — on an adopter whose
`OWNER_COMMS.md` is missing or still carries its placeholders, that pointer resolves to nothing and
the skill's Owner-facing half is a procedure over a contract you still owe. The dependency runs one
way only: nothing in `core/OWNER_COMMS.md` depends on `/orchestrate`.

**ONE rung in it is enforced WHEN THE HOOK IS ARMED, and the rest is not.** No control counts gate rounds,
reads a freeze, or checks who gave a GO; the exception is `guard-brief-rung`, which denies a brief
write or cross-session send lacking a fresh, session- and target-bound, single-use record of executed
checks — and proves such a record EXISTS, never that its commands were run. **It is TRUST-GATED: an untrusted hook is skipped SILENTLY, and Codex keys trust to each `.codex/hooks.json` entry, not to the hook script — an upgrade that changes a registration entry leaves that hook NOT ARMED until re-approved, while a script-only upgrade keeps it armed. After any upgrade, run `node scripts/check-codex-hooks-armed.mjs` and re-trust only if it reports NOT ARMED.** The other controls the
kit ships are the task-lane declaration and the commit floor, each with the limits recorded above
(§ The enforcement asymmetry, § FM1). Treat the rest as doctrine your agents follow because you told
them to, exactly like the gate ladder in `core/WORKFLOW.md` — not as a mechanism. Its **three**
reference layers (`CHIP_BRIEF.md`, `PROTOCOLS.md`, `RUNG_ZERO.md`) are loaded on demand from the
body; `PROTOCOLS.md` is a **bank of incidents**, so it is expected to grow. **Every budget in this
skill is Owner-ratified — read each number and its date from the file's own head rather than from
here**, which is the surface that goes stale.

## Cosmetic origin naming in the gate runners (`--with-gate-runners`)

The Codex/Gemini gate runners are copied **verbatim** and are functionally repo-agnostic (the repo is
passed via `-C` / cwd). Two names still carry the origin repo's prefix and are **functionally inert**
(they are an env-var name and a git-ref namespace, not a path — they work identically in any repo):
- env var `PIL_BLOCK_CLAUDE_COMPANION` / `PIL_GUARD_HIT_FILE` (in `codex-gate.sh` + its guard shim),
- git ref namespace `refs/pil/gate-artifacts/*` (in `cold-review-gemini.sh` + `gemini-gate-slices.mjs`).

They are **not renamed in v1.0** (renaming would churn the selftests that assert the exact strings for
no behavioral gain — bounded > tidy). A later version may neutralize the prefix.

## The archive step's two scripts (v2.47.0) — platform scope and lane facts

`scripts/archive-plan.mjs` and `scripts/doctor-orphans.mjs` are `[P]` tools that `init` installs; the archive step they serve is
`skills/closeout/ARCHIVE.md`. **Neither stops or archives anything.** The doctor is report-only with no stop mode (the kit does not
decide whose live process may be killed); stopping a leftover broker is the Owner's call.
- **Platform.** `doctor-orphans.mjs` reads the process table with `/bin/ps`, a broker's environment with `ps -wwE` (macOS) or
  `/proc/<pid>/environ` (Linux), and a shared-root hint with `lsof -a -d cwd` where `lsof` exists (else the hint says unknown); any
  other platform reports that it cannot read the table and exits 0. The environment is readable only for processes your user owns. It
  was measured on macOS; Linux was not exercised. `archive-plan.mjs` needs only `git` (2.31 or later, for `--path-format=absolute`).
- **The owner** of a broker is the Claude `openai-codex` plugin's `CODEX_COMPANION_SESSION_ID` in its environment; where it is absent
  the owner is unknown, and an unknown owner is never called a leftover.
- **Lanes.** The archive call is a Claude Desktop session tool (`list_sessions`, `get_session`, `archive_session`). The Codex lane
  has no archive tool, and a Claude host without session tools has none either: both REPORT what they would archive, and the step
  says so. The host archives, and only under the Owner's standing yes (an adopter's Owner must grant it).

## The temp wrapper, the temp-path scan and the model source (v2.48.0)

`scripts/kit-test-tmp.mjs` and `scripts/check-temp-paths.mjs` are `[P]` tools that `init` installs; `scripts/kit-models.json` installs
with the gate runners, which read it. `init` never rewrites your `test` script: wire the wrapper yourself (README, v2.48.0 adopter steps).
- **Platform.** Both are Node scripts with no dependency. The `mktemp` forms the scan reports were measured on macOS 27; GNU `mktemp`
  honours `TMPDIR` in more forms, so on Linux a reported form can be harmless there and still wrong on a macOS host. Linux was not
  exercised. The wrapper's stale sweep needs a numeric user id and does nothing without one.
- **Worktree ownership** (`hooks/payload-targets.mjs`) reads `.git` entries directly and compares device and inode: no `git` subprocess.
  It follows relative `gitdir` pointers. `guard-lane-authoring`, `guard-gate-ladder` and `guard-brief-rung` all use it; the sweep-owed
  and mutation-owed sensors still judge targets against the project dir alone. The repair-controller half of `guard-brief-rung` keeps
  its own `git` calls.
- **A brief's rung is the dispatcher's (v2.48.1).** `guard-brief-rung` reads what is a brief, and which checkout admits a source
  write, where the target lands. The rung itself (sidecar, task-lane, ledger, nonce, controller switch) is the project dir's; a brief
  anywhere else the repository owns names its absolute path as `target`.
- **The `test` wiring** needs a POSIX shell (npm's default on macOS and Linux): the canary reads `$?`. A Windows `cmd` shell was not
  exercised and would need its own form.
- **Model ids** are this kit's measurements from one host and two CLI versions (`kit-models.json` `probes`). Probe them on yours.

## External tool dependencies (only if you use the shipped runners)

The gate runners are optional (`init --with-gate-runners`). They need tools you provide:
- `codex-gate.sh` → the `codex` CLI (a ChatGPT-subscription session).
- `cold-review-gemini.sh` → the `agy` CLI (an Antigravity / Google AI Pro subscription session) for
  exact `--base --candidate --tree` frozen review in its documented disposable request-review rig;
  strict manual Gemini-subscription export/import remains the explicit high-sensitivity fallback.
  The runner verifies frozen bytes, transport rig, response structure, and receipts. It never uses
  `GEMINI_API_KEY` or a REST/API route.

The legacy Codex/`agy` harnesses are **not** wired into the kit's default control suite because they
need those tools or their fakes. Frozen handoff tests are local-only and make no network, credential,
or provider-settings request; they do not prove a live provider. If you gate by hand, record that in `core/BINDINGS.md § Tool bindings` and treat
`core/GATES.md` as the doctrine (freeze the artifact · require a verdict not just a receipt · exit 3 is
never a pass) rather than a script you must run.

## Known limitations (v1.0) — scoped by the threat model

These were surfaced by the v1.0 gate and consciously left as-is; they are recorded here rather than
hidden. The stated threat model is **cooperative-but-fallible agents, not intrusion detection**
(`core/FOUNDATIONS.md` § Principles, Threat-model calibration) — hostile-evasion hardening needs explicit scope.

- **Symlink hardening in the working-tree guards is incomplete (hostile-evasion).** Both the
  `pre-commit` hook and `guard-lane-authoring.mjs` `lstat`-reject a symlinked declaration and a
  symlinked `kit.config.json` (fail-closed; both asserted in `acceptance/plant-the-bug.sh` § round-3).
  But `guard-cross-repo-writes.mjs` uses a **lexical** root check, so a symlinked *in-repo directory*
  pointing outside the repo is not caught at write time. Deliberately following a symlink to escape a
  boundary is hostile-evasion, out of the stated model; the every-lane commit floor is the backstop.
  Characterized (not fixed) in `acceptance/plant-the-bug.sh` § F12 so a future hardening flips the
  assertion visibly. Since v2.48.0 `guard-lane-authoring.mjs` judges the PHYSICAL path as well as the
  spelled one, so a gated write through a link into a checkout it owns needs that checkout's declaration.
- **The cross-repo guard ships scratch roots, and takes more from your config.**
  `guard-cross-repo-writes.mjs` allows writes to the project dir, `~/.claude`, `/tmp` / `/private/tmp`,
  and every ABSOLUTE path in `.claude/kit.config.json` `worktreeRoots` (write it with
  `init --worktree-roots <abs>,<abs>`). The two scratch roots ship so that Claude worktrees under
  `/tmp` work; the config family exists because that default was wrong for any adopter whose
  worktrees live elsewhere — without it, a session in the canonical checkout could not write its own
  worktree with the file tools, and `core/MULTI_AGENT.md` § Multi-writer checkout told it to use one
  anyway. An adopter inherits the scratch exemptions — if your workflow never uses `/tmp` worktrees
  you may tighten them — but the method's private-worktree pattern relies on SOME root being
  allowed. A `worktreeRoots` this guard cannot read (bad JSON, not an object, symlinked, or an entry
  that is not a non-empty absolute path) fails CLOSED: every gated write is DENIED until it is fixed
  with a shell command, deleted, or rewritten by `init`.
- **A few `[P]` method docs carry illustrative origin-repo names.** `core/ARTIFACT_CLASS.md` cites
  `pil/` as a code-dir example; and several method docs cite a `docs/journal/*.md`
  file for the postmortem a rule came from, which an adopter also won't have. These are illustrative
  prose and provenance only — **no control has a functional dependency on the origin repo** (verified:
  repo is passed via `-C`/cwd; no hardcoded absolute paths in any portable script).
  Same class as the cosmetic gate-runner naming above.

## What is portable verbatim vs generated

- `[P]` (verbatim): `core/*` method docs, the four PreToolUse guards, the three PreToolUse sensors
  (`sensor-sweep-owed`, `sensor-mutation-owed`, and `sensor-context-pressure`, which reads the real
  context size from the transcript tail and says when the thread-restart digest is owed — Claude lane
  only, not registered on Codex; all three print, never deny), the `guard-owner-comms` and
  `sensor-token-ledger` Stop sensors (the ledger appends one cumulative token-usage row per turn to the
  untracked `.claude/metrics/tokens.jsonl`; `scripts/token-report.mjs` reads it; Claude lane only —
  like `guard-owner-comms` it installs in both lanes and is registered only in Claude; the Codex Stop
  payload is observed, see the Codex-lane registration paragraph), the Codex-registered
  `sensor-stop-notice` Stop sensor (v2.40.0; blocks once, fails open), `pre-commit`, `check-doc-size.mjs`, `settings.json`, the gate runners, the `commands/*`
  dual-harness assets (`/thread-restart`), the `skills/*` bodies + `skill-shims/*` (`/humanize`,
  `/frontier-review`, `/architect-build`, `/boot`, `/closeout`, `/lane-declare`, `/sweep`, `/orchestrate`,
  `/grilling`, `/kill-pass`), the `scripts/worktree-census.mjs` and `scripts/token-report.mjs` report tools, the `scripts/archive-plan.mjs` and `scripts/doctor-orphans.mjs` archive-step tools, the `scripts/kit-test-tmp.mjs` temp wrapper, the
  `scripts/check-temp-paths.mjs` scan and `scripts/kit-models.json` (with the gate runners), the
  `agents/*` reviewer seat
  definitions (→ `.claude/agents/`), and `codex/config.toml` (→ `.codex/config.toml`).
- `[G]` (generated per repo, never copied): `CLAUDE.md`, `AGENTS.md`, `core/BINDINGS.md`,
  `core/REPO_INVARIANTS.md`, `core/SYSTEM_MAP.md`, `core/OWNER_COMMS.md`, `.claude/kit.config.json`,
  and `.codex/agents/cold-reviewer.toml` — `[G]` for the same reason `BINDINGS.md` is: it names a
  **model**, which is a per-repo binding, not kit doctrine. Left unfilled, `{{CODEX_COLD_MODEL}}`
  survives into the generated file and `init`'s placeholder checklist names it, so the seat is
  visibly incomplete rather than silently mis-modelled.

Copying one repo's `[G]` files into another re-creates the cross-repo confusion the identity
fingerprint exists to prevent. `init` generates them; you never copy them.

**This file is neither.** `PORTABILITY.md` stays in the workflow-kit repository and is not installed:
every "see `PORTABILITY.md`" pointer the kit ships — both entry stubs, both reviewer skills, two guards'
headers, `codex/config.toml`, the pre-commit test and `init`'s own checklist — names it as the kit's,
in the kit. Installing it at an adopter's root was tried in this release's review and withdrawn:
`PORTABILITY.md` is a generic filename, and a kit cannot occupy it without overwriting an adopter's
own document, failing every run for a repo that legitimately owns one, or leaving a pointer that
resolves to the wrong file. A pointer that says where the file actually is does none of those.

**What the kit deliberately does NOT ship.** The origin repo carries a per-repo Codex-lane binding doc
(`core/LANE_CODEX.md`) holding the concrete Codex-as-Builder seats, the `codex-heavy` compute-weather
flip, and that repo's effort policy. It is `[G]` for the same reason `BINDINGS.md` is — it names
specific models and specific budgets — so it is **not** part of the kit. If you run a Codex builder
lane, bind its seats in your generated `core/BINDINGS.md`; the method itself is model-agnostic
(`core/MULTI_AGENT.md` § Onboarding a new model).
