# GATES — cross-family gate tool manual

> **CLASS: REFERENCE (lookup-only).** **Kit v1.0** (portable). Loaded **only when a gate actually
> runs** — grep to the section you need. It is not part of the boot read-set.
>
> **Read `## Non-negotiable gate contract` before any invocation below.** The gate *doctrine* — the
> ladder, decorrelation, free-vs-folded passes, PM dispositions and the round/root-cause controller — is
> `core/WORKFLOW.md` § Gate and `core/REVIEW.md`, both BINDING. This file is **how to invoke**:
> runners, flags, receipts, exit codes, traps. Missing a section here costs you an invocation
> detail, never a rule — **except `## PM disposition — riders on a DEFER`: two binding riders kept
> here for gate-time reachability (the disposition *doctrine* stays in `core/WORKFLOW.md` § Gate).**
>
> Merged 2026-07-18 from `docs/CODEX_GATE_PROTOCOL.md` + `docs/GEMINI_GATE_PROTOCOL.md`; the routing
> banner and the model·effort matrix each existed in four places and are now stated once.

## Contents
- [Pre-flight — run BEFORE the contract is written](#pre-flight--run-before-the-contract-is-written) — the cheap checks that remove rounds
- [Non-negotiable gate contract](#non-negotiable-gate-contract) — do NOT weaken
- [PM disposition — riders on a DEFER](#pm-disposition--riders-on-a-defer) — self-contradiction escalates · behavioral defers get a labeled test
- [Routing — which family gates what](#routing--which-family-gates-what) — pick by WHO BUILT
- [Model · effort matrix](#model--effort-matrix) — change class → model · effort
- [Codex gate](#codex-gate) — what it does · Codex seats and brokers · how to run · rounds & receipts · retired mechanisms · traps
- [Retired before shipping: commit-time gate-adjudication records](#retired-before-shipping-commit-time-gate-adjudication-records) —
  why a commit hook cannot count verdicts · do not rebuild
- [Gemini cross-family gate](#gemini-cross-family-gate) — purpose · commands · delivery vs ingestion ·
  transport tiers · finite runtime · durable records · bounded slicing · exit codes & traps

*Every subsection below sits under one of those `##` headings; grep the heading text to jump.*

## Pre-flight — run BEFORE the contract is written

*Steps 1–2 are ordered before any contract is drafted, packet assembled, or seat spawned; steps 3–4
each name the input they wait for. Rounds, not seats, are the expensive unit. Advisory: findings are
fixed, or named in the contract. None of this is wired into `npm test` or CI.*

*Commands and order only. **Every RULE this procedure serves lives in `core/REVIEW.md` § Cold review**
— what the packet carries, what it excludes, how a pass-type is recorded. Nothing here is binding, by
this file's own promise; if a step below looks like a rule, `core/REVIEW.md` is the text that governs.*

> **⚠ ONE EXCEPTION: the RUNG ORDER is binding, and it is stated in `core/WORKFLOW.md` § Steer —
> read it there, not here.** The *commands* below stay advisory; *when each rung fires* does not.
> This banner deliberately does not restate the rules: a second copy drifts from the first, and
> there is no reader who benefits from two.

1. **Check the `§` references you touched — by hand.** ⚠ **This kit ships NO deterministic
   reference checker**, so *both* within-document and cross-file `§` rot are unchecked by any
   mechanism here: a renamed or deleted heading leaves every pointer to it silently wrong. Two
   traps make the manual check less obvious than it sounds. **(a) This corpus marks subsections as
   line-start bold lead-ins (`**Name — tagline**`) as well as `##` headings, and cites both with
   `§`** — verify a pointer against *both* anchor forms or correct citations report as broken.
   **(b)** On a changeset that deletes or renames a heading, the sweep sensor (`node
   scripts/sweep.mjs`, or `/sweep`) may run the enumeration over every clause that depends on the
   edited rule — vocabulary AND premise-sharers. Its findings are candidates for your judgment, not
   a substitute for it; **a zero-finding sweep is not a clear.** *(A cross-file checker of this
   shape was built and CUT in the repo this method came from — four defects in four rounds, one of
   them a false CLEAR. A checker that clears a broken pointer is worse than no checker: it
   manufactures assurance. If you build one, the matcher needs a third state — `unresolved` — not a
   patch.)*
2. **Run `node scripts/check-doc-size.mjs` early** — a cap overflow discovered at gate time costs a round.

### Then — two steps whose inputs do NOT exist yet at pre-flight time

*Named here because they belong to the same procedure and the same ordering rule, but each states the
input it waits for. Running either earlier is not possible; skipping either because "pre-flight is
done" is the failure this heading exists to prevent.*

3. **Once the CONTRACT exists and before the panel is spawned — run the cross-family lens on it.**
   It is metered separately from the build seats, so it is the cheapest seat available; running it
   before the panel keeps its findings out of a blind seat's payload; and running it before the
   BUILD is what kills a wrong premise while it is still one paragraph instead of a changeset.
   Design mode is its documented strength, and a contract is exactly a design. How many firings this
   is, and how it relates to the code-stage lens, is rung-order rule 1 — `core/WORKFLOW.md` § Steer,
   not restated here.
4. **Once the DIFF exists — a recurring-defect sweep.** The shapes this method pays for more than
   once — prose naming a mechanism nothing reads · a field recorded with a value no source reported ·
   a canary that exercises the backstop instead of the risk's own path · a fixture that structurally
   cannot reproduce the target's conditions. **All four recurred inside one changeset** with three of
   them already written down as lessons, so reading the list is demonstrably not enough: check the
   diff against each. *No deterministic checker exists for any of these shapes; `node
   scripts/sweep.mjs` (or `/sweep`) may run the enumeration. Calling either a control would be
   exactly the first shape.*

## Non-negotiable gate contract

*Repo-agnostic. Applies to every gate below, whichever family runs it.*

- **Drive it on the CODE/DIFF + the design-as-contract — NEVER an advocacy ticket as the primary artifact.** A
  ticket of "what passed / cases I pinned" anchors a false clear (correlated framing → confident-wrong GO). The
  *code* is the artifact; the *design* is the contract whose claims are hypotheses to falsify. (This is the
  single most important rule — a review framed on your own advocacy is not a decorrelated check.)
- **External gate XOR advisory lens for the same artifact — never both.** If Codex is the authority pass, don't
  also count its cheap MCP pass as the independent lens.
- **Free pass vs folded pass:** the **free/blind pass** gets the redacted contract + invariants and **no prior
  findings/verdicts/rationale** (posture-decorrelation); a later **folded pass** may receive prior findings to
  hunt the gaps. A critical/autonomous gate is NO-GO unless a genuinely free pass is named.
- **Read-only, verify-not-trust:** Codex checks mitigation claims *against the code*, never accepts them on the
  doc's word. The Owner spot-checks that the free pass was truly unframed.

## PM disposition — riders on a DEFER

*Two riders on the PM `DEFER` disposition, read at disposition time — what a legitimate `DEFER`
additionally owes. The disposition **doctrine** — the rubric, **Precedence**, the round policy — is
`core/WORKFLOW.md` § Gate, in full and without a copy here. Distinct from **Precedence** — which forbids `DEFER`ring a strict-list failure on rarity; these two fire on a `DEFER` that is individually legitimate.*

- **Self-contradiction ESCALATEs — never a silent PM-DEFER.** Before finalizing any `DEFER`, ask:
  *does deferring this leave the change contradicting its own stated purpose, or an invariant the Owner
  set (an agent-written one is dropped, `core/FOUNDATIONS.md` RULE #1)?* If yes → `ESCALATE` the fix-now-vs-defer trade to the Owner, don't PM-`DEFER` it. Scope the
  **check** to the change's stated purpose so it fires rarely, not on every deferrable edge.
- **A behavioral DEFER gets a labeled characterization test.** When the deferred item is a *behavioral*
  limitation (not a build-it-later feature), add a test asserting the **current** behavior, labeled
  `DEFERRED — not desired; see <ticket>; delete when fixed`. The label is load-bearing: unlabeled, the
  test reads as *spec* and discourages the very fix it documents; labeled, a future fix flips it visibly
  instead of silently passing.

## Routing — which family gates what

**Availability route.** The preferred Claude code seat is not an exclusive or wait condition: if it
has capacity/outage/unsupported-runtime failure, record no verdict and apply `core/REVIEW.md` §
External gate — supported full-coverage Gemini first, otherwise cold Astra. Host denial remains held;
the route never weakens a Gemini binding, envelope, slice, tool, identity or permission control.
**Mirror:** on a Claude build an unavailable Codex seat (`scripts/codex-gate.sh`, installed by
`init --with-gate-runners`) takes the same route — full-coverage Gemini first, otherwise a fresh cold
Claude frontier pass recorded `same-family-only`, which spends the changeset's one discretionary
frontier firing (§ Model · effort matrix); spent ⇒ a Principal-routed second firing.

### ⚠ GEMINI REVIEWS DESIGNS, NOT DIFFS — pick by WHO BUILT the change (Owner ruling 2026-07-28; supersedes the 2026-07-15 routing)

| Builder | Design gate | Code gate |
|---|---|---|
| **Claude** | **Gemini** (`--design`) | **Codex** (`scripts/codex-gate.sh`) |
| **Codex** | **Gemini** (`--design`) | **Claude Code** (`core/BINDINGS.md` § When Codex is the Builder names the seat) |

*A frontier design-gate firing is **additive to** the Gemini lens, never a substitute — a same-family
frontier pass replacing it would record a decorrelated gate that never happened.*

**Both lanes now use Gemini the same way: on the DESIGN doc, never on a code changeset.** For a
Codex-built change Gemini is still the cross-family lens — it just runs in **design mode** on the
design-as-contract. Codex still cannot gate itself; the seat it cannot fill is the *code* gate, and
**the Claude lane fills it**. (`core/WORKFLOW.md` § Steer requires a design doc for all T2/T3 work,
so design mode always has an artifact to run on.)

> **⚠ THIS IS A REDUCTION IN CROSS-FAMILY COVERAGE OF THE CODE — say so, do not call it equivalent.**
> In the Codex lane the **code** was nominally seen by two non-Codex families (Gemini code-mode +
> Claude); it is now seen by **one** (Claude). At T3 the *letter* of `core/WORKFLOW.md`'s "both
> cross-family families" still holds — Gemini and Claude are both seated — but the second family now
> sees only the design. **Accepted because an unreliable seat is not coverage:** the seat being
> removed did not complete at changeset size (below). Design mode is a *different* lens, not a
> replacement one — it cannot catch an implementation defect with no design-level shadow (a
> truthiness read of a `"false"` flag, a fixture column typo, a wrong-key join). Those now rest on
> the code gate alone.

> **⚠ PRECONDITION — the Codex COLD PANEL must be hijack-proofed, or this route collapses to one family.**
> Making the Claude lane the standing code gate means a Claude-companion Codex plugin is effectively
> always installed, and § Gotchas / traps below explains that such a plugin hijacks review-shaped
> prompts in a pure-Codex run into a real Claude review — non-empty and on-topic, so an output check
> passes it. A Codex cold panel launched as a bare `codex exec` can therefore silently become a
> Claude panel; combined with a Claude code gate that is **one family on the code with every box
> ticked.** So: **the Codex cold panel MUST run through a guarded site (the `claude`-shim wrapper,
> `scripts/codex-gate.sh`) or a hermetic `CODEX_HOME`** — see `core/BINDINGS.md` § When Codex is the
> Builder. This is a precondition of the route, not a nicety.

**Why the change — two independent reasons, both measured.** *(Provenance: both measurements were
taken in the repo this method came from, on its runner and its host. They are **not** checkable from
inside this kit — treat them as the recorded basis for the ruling, not as a claim you can re-derive
here. The mechanism each describes is inspectable in `scripts/cold-review-gemini.sh`.)*
1. **Reliability is a function of PAYLOAD SIZE, and code gates are always large.** Transport is chosen
   per invocation by one size branch: `combined ≤ 80 KiB → INLINE`, else `FILE`. INLINE is the
   reliable envelope (the cap sits just under the observed-good ~83 KB run); **FILE under-reads at
   code-changeset sizes.** Measured on a 461 KB code-mode run: 15 of 16 distributed canaries echoed
   in order, the final canary and the EOF receipt **absent** — a tail under-read, and the model still
   emitted a confident, specific, on-topic `NO-GO` from the partial read. The canary contract caught
   it; nothing else would have. A design doc fits INLINE, so this failure mode never fires in design
   mode.
2. **Yield.** This file's own § Evidence records design mode's starred breakthrough (5 real issues an
   Opus panel missed) against code mode's *"the diff run found nothing useful"*. Code mode was both
   the unreliable transport and the low-yield lens.

**Division of labour, sharper than before:** Gemini asks *is the contract itself sound?*; the code gate
asks *does the code violate the contract?*

**`GEMINI_ALLOW_CODE_MODE=1` is DEMOTED to a documented escape — no longer the standing route.** Use it
only when the code gate for this lane is genuinely unavailable (e.g. the Claude seat is exhausted), and
then **only within the INLINE envelope**: if the payload exceeds 80 KiB you must take the bounded
slice route (§ Gemini → Bounded slicing), because a single oversized FILE run is the failure above.
`scripts/cold-review-gemini.sh` still refuses an unqualified code-mode run (rc2), so the choice stays
deliberate.

> **Residual, stated: this concentrates the Codex code gate on Claude — both its AVAILABILITY and its
> FAMILY INTEGRITY.** Availability: when Claude is exhausted, apply `core/REVIEW.md`'s required-review
> availability route: supported full-coverage Gemini first, otherwise cold Astra with the reduced
> decorrelation recorded; do not wait for a reset or escalate merely because Gemini cannot cover the
> payload. Family integrity: see the hijack precondition above — with only one non-Codex family
> on the code, a compromised same-family panel is no longer caught by a second family. Removing code
> mode as the default does not remove the fallback; it stops it being the everyday path.

> **⚠ SUPERSEDED 2026-07-28 — read the ruling above first.** The next two blocks (CORRECTION, and
> "the failure is AGENTIC DRIFT") argued AGAINST retiring code mode and are overridden; the third
> ("Why design mode survives") argues FOR the ruling and its yield evidence still stands. All three
> are retained for the agentic-drift evidence, which is still true and still the reason the
> receipt/canary contract exists. In particular *"Delivery was never the problem"* was written before
> the payload-size measurement above: it is correct that delivery (bytes reaching the transport) was
> never the issue, and it says nothing about **ingestion**, which is what fails at changeset size. Do
> not read it as licence to run a code-mode gate.

**CORRECTION (2026-07-15, superseded — see above):** the first framing said code mode was *retired* because `agy` drifts.
That over-generalised from ONE drift instance and ignored the Codex ladder. The log's own tally that day was
**10 PASS / 6 FAIL**, and the dominant failure was **the verifier rejecting proofs that had SUCCEEDED** — it
demanded one exact `CANARIES:` line and a bare receipt while the payload itself presents `RECEIPT: <token>`.
One rejection literally read *"0/8 distributed canary token(s) absent ()"* — zero absent, full ingestion proven,
thrown away on line breaks. That cost a Codex thread two clean reviews and ~15 min. **Fixed** (order-tolerant
canary walk + narrow `RECEIPT:` label tolerance; both selftest-pinned, controls discriminate).

**Why — the failure is AGENTIC DRIFT, not delivery.** Three hardening passes targeted delivery
(INLINE↔FILE, argv caps, the 80 KiB ingest ceiling, receipts). Delivery was never the problem. `agy` is an
**agent harness, not a review endpoint** — `--help` exposes no way to disable tool use (`--mode plan` and
`--sandbox` restrain the loop; they do not remove it). Sat in a repo with `npm test` in reach it goes off-task:
the 2026-07-15 run **delivered its payload fine** (it quoted the frozen SHA back), then burned its entire
`--print-timeout` "executing `npm test`" and "switching the repository to the frozen SHA", never emitted the
receipt, and **confabulated test results it never produced**. The receipt caught it (`FAILED_DELIVERY`) — that is
the only reason it was not a false GO — but nothing *prevents* the drift.

**Why design mode survives:** the artifact is a document with nothing to run, and it holds this log's one
starred breakthrough (5 real issues an Opus panel missed, 2026-06-26). Code mode holds the opposite record
("the diff run found nothing useful"); its last outing returned two LOWs — one a comment nit the Builder had
already predicted, one declined — on the very change where **Codex found a BLOCKER + a HIGH that three Claude
reviewers missed**. Play each family to its measured strength.

The receipt/canary/completion-token contract below still applies **unconditionally** to design mode.


### Evidence — design mode vs diff mode
**Hard lesson (2026-06-26, crystallized):** running the **diff** reviewer on a **docs-only** changeset at a design gate
returns an unhelpful NOTHING ("docs only, SAFE") — it at most grades a tracked doc *diff* (the wrong lens), not the design
as an artifact. The **`--design`** run of the same model on the same
design caught **5 real issues a 3-person Opus panel missed** (unbounded proposal-table growth · FTS rebuild inside the
global write lock · silent dedupe data-loss · validate-vs-stamp timing break · an §8↔§12 lock contradiction). So at a
**design gate, always use `--design` + `--folded`**, never the bare diff. The lens is most valuable on the **artifact**
(design or code), with the prior same-family findings supplied so it hunts the decorrelated remainder.

## Model · effort matrix
*Change class → model · effort. The cell names a **capability tier**; the concrete model IDs are a binding (`core/BINDINGS.md`) and drift — confirm against the runtime config.*

*Vocabulary — three **capability tiers**, named here and bound to concrete ids in `core/BINDINGS.md`
§ Roles → exact models: **frontier** (most capable, most expensive) · **workhorse** (balanced; the standing
gate seat) · **fast-cheap**. Each family supplies its own three. Effort dial
`low→medium→high→xhigh→max→ultra` (`ultra` = max reasoning + auto-delegation; frontier only).
**The gate floor is the workhorse: the fast-cheap tier never gates.***

> **⚠ MAP THE TIERS BY CAPABILITY, NOT BY ROLE NAME.** A lineup's *names* outlive its *shape*: when a
> family adds a tier above its old top model, a mapping written as "our biggest = their biggest"
> silently promotes the former top model into the frontier cell and the gate starts spending frontier
> budget on a workhorse question — or, worse, seats a workhorse where the rare cell demanded the
> frontier. **Re-derive the mapping from measured capability whenever either lineup changes**, and
> record the result in `core/BINDINGS.md` rather than here; this file names tiers precisely so that a
> re-binding never requires editing it.

**POLICY — DEFAULT LOW, ESCALATE ON EVIDENCE (Owner ruling 2026-07-21).** A gate that is *unavailable*
because it burned the quota is worse than an adequate gate that is *present*. Gate strength across the
whole ladder — cold panel + PM dispositions + the independent cross-family seat — never rested on
reasoning-effort alone; high effort is a rare pressure-relief valve, not the standing posture.

**SCOPE: this governs the DEV / build-review gate ladder** (gates reviewing changes to *this* repo).
**Autonomous *runtime* gates on live money — an automated investment-committee seat, a payments
approver — are OUT OF SCOPE** and governed by their own subsystem design; an autonomous + irreversible
+ money seat is the one place `max` reasoning can earn its cost, so it may keep a higher floor. If such
a gate should also be lowered, that is a separate reconciliation with that lane, not this amendment.
So, for dev gates:

| Change class | Codex gate | Claude gate (when Codex builds) |
|---|---|---|
| **Ordinary new T2, or routine historical T3** (incl. reversible prod, chain/stateful) | **workhorse · high** | **workhorse · high** |
| **Action flag: irreversible · money/ledger · auth/credential** (rare, catastrophic-if-wrong) | **frontier · xhigh** | **frontier · xhigh** |

**SEATS BIND THE NEWEST MODEL OF THEIR FAMILY (Owner rule); a frontier Claude seat binds the newest
Fable.** Before any pin moves, **prove the exact id serves here** with one recorded probe: it replied,
and the served id was read from the CLI's own record of the run (session record, result JSON or log).
Where a CLI echoes no served id, record what it did prove. Then move **every repo's pins together** and
re-measure each friendly alias; where an alias does not resolve to the newest, pin the id.
`scripts/kit-models.json` is the one place: current ids, measured aliases, probe receipts, and retired
ids with replacements.

**Current ids** (from `scripts/kit-models.json`; a test holds this paragraph to it), for the matrix
cells and your `core/BINDINGS.md`: **Codex** workhorse `gpt-6.2-sol` (also the runner's default),
frontier `gpt-6.2-astra` for the highest-stakes cell only; also current: `gpt-6.1-terra`,
`gpt-6-luna`. **Claude** frontier `claude-fable-5-2`; also current: `claude-opus-5-5`,
`claude-sonnet-5-5`, `claude-haiku-5-5`.

*Both columns are capability-equal per the vocabulary above. **Standing effort is `high`**, completing
the DEFAULT-LOW ruling whose prose an all-`xhigh` matrix would contradict. A compute-weather mode that
leans on one family gets no reduced seat in the other — it uses these same cells, so that mode costs
more of the leaned-on family than it did; the verdict records the active binding.*

- **A CLAUDE SEAT'S EFFORT IS WHAT THE HARNESS REQUESTED, PROVEN FROM OUTSIDE THE SEAT; A SEAT'S OWN WORD FOR IT IS NEVER EVIDENCE.**
  A seat cannot read its own effort (measured: seats passed `high` called themselves "low" or "not shown"). So a gate
  record logs a Claude seat's effort as `requested: <value> via <agent file | Agent parameter | CLI --effort flag>`, and anything the seat
  says about itself as `reported:`, never as the effort. What is proven (workflow-kit's `scripts/probe-seat-effort.mjs`, receipt
  workflow-kit's `docs/SEAT_EFFORT_PROBE.md`, Claude Code 2.1.312 CLI, read off the seat's own API request): an agent file's
  `effort:` is requested as written; the Agent tool's `effort` parameter overrides the file; with neither, the seat INHERITS the
  spawning session's effort, not a model default. So the kit's `cold-reviewer` seat file binds `effort: high` and its
  `frontier-consult` seat file binds `effort: xhigh` (this matrix's workhorse and frontier cells), and a brief that seats an
  ad-hoc Claude seat passes `effort` on the Agent call. Not proven: that the API serves the request, or that a host other
  than that CLI sends it; log those as "requested, host not probed". Rerun the probe after a Claude Code upgrade.
- **`max` and `ultra` are NOT standing defaults for any dev gate.** They are **Owner-invoked only**.
  Same-class recurrence or a repair-introduced harm enters `core/WORKFLOW.md`'s root-cause queue; it
  does **not by itself** mint a frontier firing or fresh authority. The PM declares semantic sameness
  and diagnoses the shared cause. After Round 2, the PM must consult the frontier reviewer when the
  correction requires a design change, a product tradeoff, or more than one additional repair round.
  It is a checkpoint outside the discretionary cap below and grants no repair authority by itself.
  `ultra` is retired from standing use; Owner-invoked last resort only. *(4A ground four rounds at the
  floor; under this policy it escalates once instead — which, since review dominates gate cost, plausibly
  costs less.)*
- **The rare cell follows the actual action, not the T2 label.** The flag is set from concrete effects
  under `core/WORKFLOW.md` § Steer; re-labelling at the gate cannot dodge it.
- **This policy sets the CROSS-FAMILY GATE seat's model·effort, not the same-family cold panel.** The
  blind cold panel (`core/BINDINGS.md` § Roles) is the same-family spine, a distinct seat; whether *it*
  also drops to the workhorse to conserve budget is a separate Owner call, not folded in here.
- **THE FRONTIER TIER IS CAPPED AT ONE DISCRETIONARY FIRING PER CHANGESET.** The frontier seat is reserved on
  **cost**, and a cap is what makes the reservation operational rather than aspirational: one firing
  per changeset is not "regularly". **"Changeset" is as `core/WORKFLOW.md` § Gate defines it — the
  task, not the file version**, so re-freezing after a fix, splitting findings, or swapping reviewers
  does not mint a second allowance. **Default consumer: the fold-check on a remediation delta**, before
  the cross-family bookend. **A second DISCRETIONARY firing requires a Principal GO; any agent MAY request
  one with a reason — requesting is not authorizing.** Discretionary consumers **compete for that one
  budget and are never additive**: a design gate spends the allowance *instead of* the fold-check; on an
  irreversible/money/auth change the rare-cell gate seat **is** the firing. **Outside the cap:** the
  controller-required focused planning/process consult after the R2 design/tradeoff trigger and
  before cumulative gates 4, 8, 12…; these checkpoints record one ruling and grant no review loop.
  Also outside are an Owner-initiated frontier review (`/frontier-review`) and **the pinned DECIDER seat — the cap
  governs REVIEW and CONSULT firings, and a decider is neither**
  (`core/FOUNDATIONS.md` § Principles P3 pins the decider). **The verdict record stamps each firing**,
  which is what makes the cap a spot-checkable number rather than a claim. ⚠ **A cap with no recorded
  count is not a control** — if the firings are not stamped, nothing distinguishes one from four.
  ⚠ **AND THE CAP IS PER-CHANGESET, SO SUBDIVIDING THE WORK MULTIPLIES IT.** `core/WORKFLOW.md`
  § Steer actively tells you to split a change bundling separable tiers into separately-gated
  commits — and each resulting changeset carries its own allowance, with every box still ticked. That
  is a legitimate consequence of splitting; it is never **a reason** to split. Splitting to buy
  frontier firings is this cap's compliant-yet-defeating path, it is invisible to any per-changeset
  count, and the only thing that sees it is an Owner spot-check across the **task**. So when one task
  ships as several changesets, say so in the record.
- **⚠ AN ENTITLEMENT ERROR IS NOT A REVIEWER VERDICT. WHETHER IT IS A HOLD DEPENDS ON WHICH ID FAILED.**
  A CLI or companion plugin that accepts **friendly aliases** (`opus`, `sonnet`) may expand them to
  ids you did not ask for — a **superseded generation**, or a large-context variant gated behind
  credits your account lacks. Invoked by alias, the gate then dies **before reading the artifact** with
  an entitlement error. That is an **entitlement failure — not a verdict and not a finding against the
  change.** The alias is doubly wrong when it pins an old generation: wrong model *and* credit-gated.
  Bind the **concrete current-generation id** in `core/BINDINGS.md`, which passes through such a mapping
  unchanged, and never "fix" a binding back to the friendly alias.
  - **⚠ WHICH ID FAILED DECIDES WHETHER YOU RETRY AT ALL. THERE IS NO BLANKET RETRY.** An operator
    following a concrete-id binding is *already* on the concrete id — so "retry with the concrete id"
    would be a no-op re-run, not a fix. Branch on the failing invocation:
    - **The failing invocation used an ALIAS** → the alias expansion *is* the bug. Re-invoke **exactly
      once** with the **full bound invocation — concrete id AND an explicit effort flag**, never a bare
      model flag. A retry that drops the effort flag still returns a verdict, but at the CLI's own
      default tier instead of the bound depth. Then fix the caller so it stops using the alias.
    - **The failing invocation already used the CONCRETE id** → this is a **genuine entitlement
      failure** on that account. **Do NOT retry** — an identical re-run cannot discriminate and only
      manufactures the appearance of a second data point. Go **straight to the substitution/HOLD path**
      (`core/REVIEW.md` § External gate).
    - **⚠ IT IS NEVER A PASS.** "Not a HOLD" means *this error is not itself the HOLD trigger*; it does
      **not** license proceeding ungated. Whichever branch you took, if no verdict was produced the
      gate **HOLDs**: **no verdict still means no pass** (`core/INVARIANTS.md`, fail closed). There is
      no third attempt and no retry loop.
  - **Always pass the effort flag explicitly.** A CLI's default-effort table is keyed to the ids its
    authors knew about, so it may have **no entry for a newer id** — an invocation that omits the flag
    then silently falls back to the CLI's own default instead of the gate's bound depth. The flag is
    load-bearing, not decorative.
- **The rare cell keeps the stronger MODEL at the capped effort** (frontier · xhigh), never higher
  effort — so the strongest gate stays on the one irrecoverable category without any `max`/`ultra`
  spend. That cell fires rarely, so it barely touches aggregate burn.
- **Escalation is a FOLDED ADJUDICATION, not a blind re-review.** The escalated pass is handed the
  contested finding PLUS the original artifact: *"the workhorse seat rejected this for X; here is the change — is
  it right?"* Never a finding-only vacuum (it can't adjudicate a technical claim without the code), and
  never a clean-slate pass (a blind re-gate lets the stronger model silently *erase* a valid finding —
  approval-shopping).
- **Objective triggers, not vibes.** The rare cell is set by *properties of the change* — an
  **auth/credential boundary** (any diff size — a 5-line scope change can be catastrophic), **moving
  money / a ledger**, or an **irreversible prod write** — never by effort-vibes (P1: gate ∝ blast-radius).
- **Always pass `-m` AND `-e` explicitly** — never inherit the config default (`~/.codex/config.toml`
  may ship a workhorse/`xhigh` default, so an un-pinned *build* silently runs the gate ceiling; see the builder policy
  in `core/BINDINGS.md`). The verdict record stamps `{model · effort · tier · contributing-families}`,
  each family **runtime-stamped from the model actually invoked** (`-m`/API key), not self-reported.
  The Owner spot-check covers **tier-appropriate model** AND **gate-family ∉ contributing-families**.
  ⚠ Subagent cold panels must stamp their model too (and a requested effort, never a reported one — the bullet above) — Phase 4A's panels were unstamped, so
  "was the gate model appropriate?" was unauditable from the repo. Bounded-retention (TTL / row-cap).

## Codex gate

### What it does
Codex is a **different model family** from Claude, so it catches blind spots a same-family Claude panel misses.
Two roles (pick ONE per artifact — never both for the same review):
- **External gate** — the authority review at flagged or high-stakes T2 and historical T3, *after* the same-family cold passes. Consumes the external-gate
  budget; its verdict is consumed under the project's collaboration framework.
- **Budget-free cross-family lens** — a cheap shift-left advisory read (not the
  authority). Gemini is the *default* budget-free lens; use Codex here when you want a second family cheaply.

Read-only: run it in a sandbox that cannot write code/git. Its output is a review, not a change.

### Codex seats and brokers
A Codex gate seat runs ONLY through `scripts/codex-gate.sh` (`codex exec`); the Claude `openai-codex` plugin is **never** used for a
gate seat. The plugin starts one `app-server-broker.mjs` per `--cwd` (or per git toplevel), always `detached` (so **every broker has
ppid 1 from birth**), and its SessionEnd hook tears down only the broker keyed to the SESSION's cwd, so a seat run with
`--cwd <packet dir>` is never found and its broker and `codex app-server` child outlive the thread (measured 2026-11-21: 24
orphaned broker trees, 3.2 GB, on one host). `codex exec` leaves no resident process; that is the whole cure.
- **The kit stops nothing.** `node scripts/doctor-orphans.mjs` is report-only: it lists each broker (its `--cwd`, its owner session
  from `CODEX_COMPANION_SESSION_ID` and whether the owner looks alive, a shared-root hint, its tree RSS) and each Claude process, and
  flags a **likely leftover** (owner gone and older than `--broker-hours`). It prints no stop command and has no stop flag.
  Stopping a process is the Owner's call; closeout (`.agents/skills/closeout/ARCHIVE.md` step 4) puts the report in the receipt
  and surfaces the likely-leftover list to the Owner as an item to decide.

### How to run
Two transports:
- **MCP tool `mcp__codex__codex`** — quick, scoped passes. Has a short per-call timeout cap (~2 min observed on this host), so keep it
  **lean and diff-scoped**; it will KILL a deep pass. Good for a fast advisory lens.
- **`codex exec` via Bash** — deep gates; **avoids the MCP per-call timeout cap** (use it for long/deep passes). Reads design + code at full reasoning. This is the
  form for a real gate. Canonical invocation:

```
codex exec -s read-only -m <model> -c model_reasoning_effort=<effort> \
  -C <repo> -o <out_file> "<prompt>" </dev/null
```
  - `-s read-only` — sandbox: Codex may read/execute but not write. **Never** `--dangerously-bypass-approvals-and-sandbox` for a gate.
  - **`--disable code_mode_host` — DO NOT PASS IT, and grep your runners for it too.** Measured 2026-08-12 on **0.147.0-alpha.6.5**, one variable changed: with the flag the seat **could not open the file it was asked for** (router: `error=code-mode host is disabled`) and **the run still exited 0**; without it, same prompt, model, repo and sandbox, it quoted the requested line byte-for-byte. `codex features list` reports `code_mode_host` as `stable`, default ON. *(Found first by the `llm-peripheral-brain` lane on 0.147.0-alpha.6.5 and re-measured independently here.)* **`grep -n code_mode_host scripts/codex-gate.sh scripts/sweep.mjs` must return nothing** — it reached three call sites in this repo, and a fourth in the sweep sensor, by being copied rather than typed. *History, not instruction:* 0.144-alpha REQUIRED it (a missing helper binary killed every run), 0.145-alpha.18 was indifferent (verified 2026-07-17), and it was then kept as cross-version insurance. **The general rule this incident bought — on relying at all on version-pinned tool behaviour — is `core/WORKFLOW.md` § Gate. It is a RULE, not an invocation detail, so it is NOT restated here: go and read it.** *(Deliberately a pointer and not a copy. A second copy is a second thing to keep in step, and a stale mirror of a rule is worse than no mirror — this file's own class declaration is what puts the rule there.)* **If a future CLI needs this flag again, re-add it only with a canary proving the seat can still quote a file it was NOT given, and record the version you proved it on.** Symptom and detection: § Gotchas / traps.
  - `-m <model>` / `-c model_reasoning_effort=<effort>` — pick per the matrix below. **Always set `-m` explicitly** — the config default drifts.
  - `-C <repo>` — run in the repo root. `-o <out_file>` — write the final agent message (the verdict) to a file. `</dev/null` — closes stdin so any inherited/piped stdin is NOT appended to the prompt (`codex exec` appends piped stdin even when an explicit prompt is supplied).
  - **Companion-plugin guard (when a Claude-companion plugin like `cc@sendbird` may be installed):** primary defense is **keep the plugin removed by default** — then a bare `codex exec` cannot be hijacked (safe by construction). It is a dev-time-only tool; install on-demand for a Codex-as-Builder session. As defense-in-depth for that window, run gates through a **guarded wrapper** that (1) prepends a fail-closed `claude` shim to PATH, (2) exports `PIL_BLOCK_CLAUDE_COMPANION=1`, (3) prepends anti-delegation hygiene. PIL implements this as `scripts/codex-gate.sh` (+ `scripts/codex-gate-guard/claude`); to port, copy both. The shim refuses `claude` while the var is set, so the companion physically cannot produce a same-family review; hygiene keeps Codex reviewing directly. **The shim is for a READ-ONLY dev gate.** An autonomous runtime cron that must stay pure-Codex (e.g. a "run the analysis in Codex" seat) should NOT use the shim — it would block the cron's own legitimate `claude` calls — but run in a **hermetic `CODEX_HOME`** (no dev plugins) so the companion can never load there.
  - **Self-timeout (fail-closed):** `scripts/codex-gate.sh` enforces a hard `-t SECS` (default 1800, or `$CODEX_GATE_TIMEOUT`). If codex stalls (20-27 min *silent* init hangs have been seen on some CLI/host states) it is killed (with its direct MCP children — codex's own TERM tears down deeper ones) and the gate exits **3** — a hang can never become an unbounded silent block. Foreground callers should pass a `-t` under their harness cap so the gate fail-closes cleanly before the harness SIGKILLs it.
  - **Launch mode matters when an agent runs the gate.** A foreground harness call is time-capped (~10 min in Claude Code) and a *plain* background task can be SIGTERM'd by a runner cap on long runs. For any **deep/long** gate, launch it **backgrounded/detached** — `nohup scripts/codex-gate.sh … &` (macOS has no `setsid`; use `nohup`, or the agent's own background-task mechanism) — and **watch the PROCESS** (`wait`/`kill -0`), not just poll the verdict file: the gate FAILS CLOSED (exit 3, no OUT) on a timeout/auth-death, so a file-only poll would hang forever — the caller-side twin of the wrapper hang this change kills. Break on process exit; treat a nonzero exit or a missing receipt in OUT as a non-pass. **Short gates run fine foreground.** (Verified 2026-07-17 on 0.145-alpha.18: single-threaded *and* 3-way-concurrent gates complete in seconds; the earlier failures were a background/runner wall-clock cap on long runs, and cross-thread Codex-session contention. Concurrent Codex gates are ALLOWED as of 2026-07-18 — see § Rounds — but two DEEP passes are still better serialised.)

### Rounds — full COLD passes vs WARM delta rounds
`scripts/codex-gate.sh` wraps the invocation above with the companion guard, a per-round receipt, and
a warm-resume mode (to port: copy it, `scripts/codex-gate-guard/claude` and `scripts/kit-models.json`, which it reads
its default model from):

```
scripts/codex-gate.sh -o OUT [-m MODEL] [-e EFFORT] [-C REPO] [-t SECS] -f PROMPT_FILE            # FULL cold pass
scripts/codex-gate.sh -o OUT2 -m MODEL -e EFFORT -C REPO [-t SECS] --resume "$(cat OUT.thread)" -f DELTA_PROMPT_FILE # WARM delta round; -m and -e match the cold pass, or an Astra pass resumes as the default model (Sol)
# deep/long gate — do not block a time-capped foreground call: launch detached, then WAIT ON THE
# PROCESS (not just the file). (macOS has NO setsid; nohup is portable; an agent may use its own
# background mechanism.) CRITICAL: the gate FAILS CLOSED (exit 3, OUT absent) on a self-timeout or an
# auth death, so a poll that only waits for OUT to appear would hang FOREVER — break on the process
# exit; a nonzero exit OR a missing receipt in OUT is a fail-closed non-pass, never "keep polling".
nohup scripts/codex-gate.sh -o OUT -m gpt-6.2-astra -e xhigh -t 2400 -f PROMPT_FILE >OUT.log 2>&1 &  # edge-cell binding; effort capped at xhigh (max = escalation-only)
gate_pid=$!; wait "$gate_pid"; gate_rc=$?   # rc 0 AND receipt in OUT = verdict; else fail-closed (see OUT.log)
```

- **Ladder shape: full COLD pass → warm delta rounds → full COLD final pass.** A warm round resumes
  the reviewer's thread (`codex exec resume`), so a fix-delta re-verdict costs a fraction of a full
  pass. Warm rounds **never substitute for the mandated cold re-run**: a warm thread accumulates the
  author's framing round over round — that is both the point (cheap deltas) and the risk (an
  anchored reviewer), so the closing pass is always cold and fresh.
- **Per-round receipt, both modes:** each invocation appends a fresh random token the reviewer must
  echo; the wrapper checks the output for the token's **presence** (tolerant — never exact-line
  matching, which false-rejects honest verdicts) and exits 3 when absent. Because the token is fresh
  per round, this also rejects a **stale `OUT`** left by an earlier run — no extra machinery needed.
  **It proves COMPLETION, not substance:** a refusal or an off-topic answer that echoes the token
  still exits 0. Nothing mechanical can judge a verdict's quality (a deterministic layer must not
  decide for the higher one) — **you** confirm `-o` holds a real, on-topic, severity-ranked verdict
  **that cites evidence the payload did not contain.** ⚠ **The first three properties are exactly
  what a BLINDED seat still produces** (§ Gotchas / traps): it has the payload, so it is real, on
  topic and ranked, and resting on nothing. **Only the last discriminates** — so check it by the
  method in § Gotchas / traps (a line from a file that was *not* in the payload), not by reading the
  verdict and finding it convincing. **A blinded seat's verdict is convincing; that is the problem.**
  **Bound on this test:** it catches a seat that could not READ. It does **not** detect a silent
  degradation to another family — a hijacked companion review holds real tools and cites outside
  evidence perfectly. That failure is caught by attribution (the guarded site and the banner), never
  by this clause; two failure modes, two checks, and neither substitutes for the other.
- **Thread id capture:** a FULL pass runs `--json`, reads the `thread.started` event, and writes the
  id to `OUT.thread` — cleared before every run, so **that path's** sidecar is never stale: it names
  the thread of the run that produced *that* `OUT`, or is absent. (Sidecars beside *other* `-o` paths
  are untouched and remain valid for their own runs.) Pass the same `-C REPO` on warm rounds:
  `resume` has no `-C` and would otherwise run in the invoking cwd.
- **Empty/dead ids fail loud:** an empty `--resume` (missing sidecar via `$(cat …)`) or an
  option-shaped value is refused at parse (exit 2) — a warm round can never silently degrade into a
  fresh session. A dead id makes codex exit nonzero with no verdict → exit 3; do **not** retry it
  (a resume that errors having done zero work is a dead session) — run a fresh FULL pass.
- **Ids are home-bound, not ladder-bound:** codex refuses rollouts its home doesn't hold, but an old
  *live* id from a previous ladder resumes fine. Always source `--resume` from the current ladder's
  `OUT.thread`.
- **CONCURRENT CODEX GATES ARE ALLOWED** (Owner ruling 2026-07-18) — no concurrency machinery, and
  none needed. Evidence: two gates on one `CODEX_HOME` tested head-to-head (7/7 concurrent pairs,
  including two deep xhigh passes overlapping ~2.3 min) without collision; two `codex login` homes
  also run concurrently; and on 2026-07-18 two gates from **different worktrees of the same repo**
  (`sol`·max and `terra`·xhigh, launched ~4 min apart by separate agent lanes) **both returned
  receipt-verified verdicts.** Two lanes may therefore run Codex gates at the same time.
  **What is still true, and is the cost you are accepting:** quota is **ONE pool** — concurrent deep
  passes are *parallel-but-throttled*, run slower, and drain a shared budget, so exhaustion hits both
  lanes at once. Cross-thread session contention has been seen to stall at init on some CLI/host
  states; the `-t` fail-closed self-timeout is the backstop that keeps such a stall bounded rather
  than silent. Prefer serialising **deep edge-cell passes** (`current.codex.highestStakes` in `scripts/kit-models.json`, at `xhigh`) when both lanes need one.
  **This licence does NOT extend to the Gemini gate** — see the note under § Gemini, which refuses a
  second live invocation *mechanically*.
- **Exit codes:** 0 = receipt-verified verdict in OUT; 2 = usage error; 3 = no verdict / receipt
  missing / **gate self-timeout** (**never** a pass); otherwise codex's own status.

### Retired: the gate-manifest verifier (2026-07-18)
`scripts/verify-codex-gate-manifest.mjs` and `tests/codex-gate-manifest.test.mjs` were **deleted** in
Workflow v2 Phase 1, and the CI step that ran them was removed (the surrounding `npm ci` + `npm test`
job was **kept**). **Why:** the workflow bound `pull_request` only, while shipping here is
direct-to-main — so it verified nothing on the actual path while implying manifests were enforced.
Exactly one manifest was ever produced, and the last several real code commits carried none. **A
dormant control is worse than no control: it manufactures assurance.** Consequence to be explicit
about: the frontier-thin / cost-inversion lanes lose their *mechanical* release check and fall back to
the standard ladder + push-GO. *(Both build lanes were themselves retired later — authoring is
in-thread; see `core/README.md` § Provenance. This paragraph is kept as the manifest's history.)* `docs/journal/gate_manifests/` is kept as a historical artifact.
**Do not rebuild it** without first wiring it to the path work actually ships on (a pre-push hook).

### Retired before shipping: commit-time gate-adjudication records

**Built, gated, NO-GO twice, and discarded. Do not rebuild it at the commit boundary.** *(Provenance:
built and measured in the repo this method came from; the reasoning below is checkable here, the
counts are not.)* The intent was to stop a repeat of a ladder that ran ~18 remediation cycles because
the PM treated each NO-GO finding as an automatic work order instead of recording the
REAL?/SCOPE?/BOUNDED?/WORTH IT? disposition with a concrete `TRIGGER:` before editing. The mechanism: a
gated code commit would require an adjudication permit committed in the PARENT commit, with the round
number DERIVED from committed permits rather than self-reported.

**Why it cannot work — the ruling that already existed.** *Round counting is a **conversation** fact,
not a **tree** fact — a commit cannot observe how many reviewer verdicts preceded it.* Two blind cold
panels then **demonstrated** it. The decisive result: one permit of an `initial` kind — which the
schema forces to carry no findings — followed by **8 consecutive code commits, all accepted, 1 permit
in history, zero dispositions recorded.** The originating incident reproduced **unchanged**. Counting
permits counts *records the agent chose to write*, not verdicts, so no commit-boundary control closes
it. **This is why no hook INFERS rounds — the aggregate controller in `core/WORKFLOW.md` § Gate
RECORDS declared round transitions in its own ledger and walls what was recorded, never deriving a
round from the tree** — a conclusion from evidence, not a preference.

**Two further lessons worth more than the code.**
1. **Each patch round opened a new hole.** Unblocking a false-block on `git commit --amend` exempted
   the latest permit from the append-only rule *and* skipped its validation — letting the derived
   count be frozen indefinitely and an already-used authorisation be widened after the fact.
2. **Git does not funnel landings through `pre-commit`.** `cherry-pick`, `revert`,
   `rebase --continue` (detached HEAD) and clean merges never run it at all. **`--amend` DOES run
   it — and that is its own trap.** `git diff --cached` compares the index against the commit being
   *replaced*, so a record already committed there is **invisible in the staged set** while still
   landing in the amended commit, and the amended commit's parent holds neither record nor code. The
   two-stage "authorisation was committed first" invariant is structurally gone. It first surfaced as
   a false BLOCK — and unblocking *that* is the hole in lesson 1. **A commit-time hook is a tripwire
   for *forgetting*, never a boundary.** *(This bounds what `.githooks/pre-commit` can promise: it is
   this kit's only every-lane control, and it is still a tripwire — see `core/BINDINGS.md`
   § Enforcement asymmetry.)*

### Gotchas / traps
- **MCP tool's short per-call cap (~2 min observed) kills deep passes** — use `codex exec` via Bash for anything real; MCP only for a fast, diff-scoped lens.
- **`codex exec resume` does NOT inherit the session's sandbox — force it.** A fresh pass runs `-s read-only`, but `resume` has no `-s` flag and falls back to `$CODEX_HOME/config.toml` (here: `danger-full-access`). VERIFIED 2026-07-15 with a filesystem write-probe: a session created read-only resumed as danger-full-access. Every warm round must pass `-c sandbox_mode=read-only` (the wrapper does). `resume` also has no `-C` and runs in the **invoking cwd**.
- **A BLINDED SEAT EXITS 0, AND ITS VERDICT IS REAL, ON-TOPIC AND SEVERITY-RANKED.** Losing file access does not stop a run: the payload still reaches the seat over the prompt, so it answers from that alone — fluent, well-formed, and resting on nothing it could independently check. **This is a FAIL-OPEN, not a breakage: no exit code, no receipt and no verdict-shape check distinguishes it from a healthy gate.** **MEASURED 2026-08-12, not inferred** — paired planted-discrepancy runs, **n=3 per arm, all six valid, one variable**: both arms got a payload-complete review packet in which one quoted constant was false against the file on disk. **The sighted arm caught it 3/3, quoting the real line exactly. The blinded arm confirmed the false claim `HOLDS` 3/3, with no hedge and no mention of read failure anywhere in its output.** ⚠ **AND THE PART THAT MAKES IT INVISIBLE: the blinded seat hedges perfectly well — it returned `UNVERIFIED` 3/3 on a different claim whose excerpt the packet visibly omitted. Its hedging tracks PACKET completeness, not SOURCE access.** So *"the seat would have said something"* is false: it says something precisely when the gap is visible in the packet, and says nothing when the gap is only visible against disk. ⇒ **NEVER WRITE THIS CHECK AS "LOOK FOR HEDGING". Hedging is present, it is accurate, and it is not the signal** — a seat that hedges fluently about packet gaps reads as careful, which is worse than one that says nothing at all. **The signal is a specific claim about content the payload did not carry, checked by you against the file.** ⚠ **And do not take the seat's account of its own work as evidence either: one blinded run opened by narrating *"checking the contract directly against the current source"*, which it had not done and could not do.** A seat can confabulate the PROCESS as readily as the finding, so **any control that reads a seat's self-description of its method — an `INSPECTED SCOPE:` line, a "verified against" narration — is satisfied perfectly by the failure it is meant to catch.** Check the artifact, never the account. *Bound on this evidence: a planted falsehood is a stronger test than a live review — it proves the CAPABILITY is gone, not that blinding harms a review with no planted defect.* `--disable code_mode_host` did exactly this (§ How to run), and **the flag can hide in a runner you copied rather than a command you typed** — `grep -n code_mode_host scripts/codex-gate.sh scripts/sweep.mjs` must return nothing. **DETECT IT:** ask the seat to quote an exact line of a file **that was not in its payload**, and compare it against the file yourself. ⚠ **A file from the changeset does not work** — the packet contract carries every changed file in full, so a blinded seat quotes it from what it was handed and passes your check. The router's error goes to **stderr**, so it is captured only if you redirect it; on stdout the run looks clean. **A run detected blind is VOID: re-run it cold, never `--resume` it** — a warm round inherits the thread, not the eyesight, so resuming launders the same blindness into a second verdict. **The sweep sensor fails harder and quieter:** its prompt carries file PATHS, not contents, so a blinded sweep seat has nothing whatever to read, yet can still attest `COVERAGE: <file> :: scanned` for every file and exit 0 — a vacuous clean report that the wrapper cannot contradict. ⚠ **THIS IS A FAMILY, NOT AN ANECDOTE — THE FAILURE STATE PRODUCING THE SAME ARTIFACT AS SUCCESS.** The governing rule is `core/WORKFLOW.md` § Gate (*a blind verification tool returns success*); what belongs here is the count, because the count is the argument. **Four instances surfaced in a single day, on four different surfaces:** a blinded seat returning a fluent verdict at exit 0 · a dependency sweep that would have run vacuous-but-green · **a shell command that failed and still produced a commit** (`head -n -2`, unsupported on BSD, which silently truncated a commit message to a fragment and committed it — the build step errored, the artifact appeared, and only the verify step caught it) · and a `grep` run as a claim-check, returning a count that read as a clean result while counting the wrong thing. **None announced itself. Each was found by a later step that happened to look.** ⇒ **Ask of every step, not only of seats: if this had silently failed, would its output be distinguishable from success?**
- **A hung gate is now bounded, not silent.** The wrapper's `-t` self-timeout kills a stalled codex (+ its direct MCP children) and fail-closes (exit 3) instead of hanging forever. For a **deep** gate, launch it backgrounded/detached (`nohup … &`, or the agent's background mode) and poll the **process** (`wait`/`kill -0`), not just OUT — the gate fail-closes with no OUT on a timeout/auth-death, so a file-only poll hangs forever. A foreground harness call is time-capped and a plain background task can be SIGTERM'd by a runner cap on long runs. **Concurrent Codex gates across threads are ALLOWED** (Owner ruling 2026-07-18; see § Codex gate → Rounds for the evidence) — but they share ONE quota pool, run throttled, and have been seen to stall at init on some CLI/host states, so prefer serialising two *deep* passes and rely on `-t` to bound a stall. **Gemini is the exception: its runner enforces single-flight per repo (exit 4) and cannot be run concurrently.**
- **Always `-m`** — the config default drifts; an un-pinned gate can silently run a weaker model.
- **`</dev/null`** — closes stdin so inherited/piped stdin isn't appended to the prompt (`codex exec` appends piped stdin even with an explicit prompt given).
- **Auth:** Codex uses the Owner's cached ChatGPT-subscription session. If it fails on **AUTH**, re-login; an **MCP** call that fails on timeout is hitting the per-call cap — switch to `codex exec`.
- **A Claude-companion Codex plugin (e.g. `cc@sendbird`) can SILENTLY degrade a Codex run to same-family — keep it removed by default, and guard controlled sites deterministically.** Its `review`/`adversarial-review` skills grab review-shaped prompts and route into `claude-companion.mjs`, which runs a **real Claude review** — non-empty and on-topic, so a "verify `-o` non-empty" check *passes it* and the run silently becomes Claude-reviewing-Claude (a false GO on a gate; a mis-attributed run on a runtime seat). Soft prompt hygiene cannot *guarantee* this never fires; a per-invocation wrapper is deterministic only *if used* (an LLM or an autonomous cron can run a bare `codex exec`). **PRIMARY FIX = absence:** the plugin is only needed for the reverse Codex-as-Builder workflow (`core/BINDINGS.md` § When Codex is the Builder), so keep it **removed by default** and install on-demand for that dev-time session — a bare `codex exec` then can't be hijacked at all. **DEFENSE-IN-DEPTH (deterministic, verified 2026-07-13)** for the on-demand window: every controlled pure-Codex site prepends a fail-closed `claude` shim (`scripts/codex-gate-guard/claude`) to PATH and exports `PIL_BLOCK_CLAUDE_COMPANION=1`; because the companion spawns `claude` by bare name inheriting `process.env`, the shim refuses it (exit 97) → the companion **cannot** run a same-family review. Controlled sites: the read-only dev gate `scripts/codex-gate.sh` (shim + var + emptied `ANTHROPIC_API_KEY`/`CLAUDE_API_KEY` + hygiene); an autonomous runtime cron uses a **hermetic `CODEX_HOME`** instead of the shim (the shim would block its own legitimate `claude` calls). Note `-c 'plugins."<plugin>".enabled=false'` is **inert** (disables neither hooks nor skills). **Migration ordering** to re-enable Workflow B: keep the plugin removed until controlled pure-Codex sites carry the guard — INCLUDING any autonomous runtime cron, which must run in a **hermetic `CODEX_HOME`** (isolated config, no dev plugins) so a shared-`~/.codex/` install can neither hijack nor DOS it. Clean rule: *cron hermetic ⇒ on-demand installs safe; else keep removed.* Installing/removing the shared plugin is deliberate (never per-gate — that races the reverse workflow). Still: **confirm `-o` is a real, on-topic CODEX verdict citing evidence the payload did not contain.** ⚠ **But note which failure that last clause reaches.** It exists to catch a BLINDED seat, and **it cannot discriminate a hijacked run at all** — the substitute review holds real tools, reads the real repo, and cites outside evidence exactly as a healthy Codex seat would. **The only thing that distinguishes THIS failure is ATTRIBUTION** — the guarded site, the shim, and the banner — so do not read a verdict that cites outside evidence as evidence the run stayed pure-Codex.
- **Never on an advocacy ticket** (repeated because it's the trap that produced a real false-clean).

### Portability
The invocation, the model/effort matrix, and the usage contract are repo-agnostic. Per repo, only the **prompt**
you hand Codex is localized: drive it on that repo's diff + design-as-contract + its `core/INVARIANTS.md` + `core/REPO_INVARIANTS.md`
(the failure-classes to check against). Codex reads the repo directly, so there is no payload-delivery contract to
port (contrast the Gemini gate, which must ship the payload to `agy` — see § Gemini cross-family gate below).

## Gemini cross-family gate

Copy `scripts/cold-review-gemini.sh`, `scripts/gemini-gate-supervisor.mjs`, `scripts/gemini-gate-slices.mjs`, `scripts/kit-models.json` (the runner reads its model from it), and this file together. The runner is model-agnostic except for the `agy` invocation.

### Purpose

`scripts/cold-review-gemini.sh` uses Gemini 4 Neon High through the Antigravity CLI to cold-review a design or code changeset before commit/deploy. Its value is decorrelated blind spots. It is read-only with respect to code, Git, and production; its default durable side effect is an append to `docs/journal/gemini_review_log.md`.

Before every real model invocation, the runner creates a private-index snapshot commit from the caller's
current artifact and checks it out in a temporary **detached worktree**. Payload assembly, Git discovery,
full-file reads, and slice validation run only there; the durable attempt records the base SHA and snapshot
SHA. The pre-existing Gemini review log retains its base-tree entry and is never part of the next payload.
Snapshot or worktree setup failure exits nonzero before `agy` runs. `--dry-run` is diagnostic-only and does
not create a gate artifact.

Every file-valued gate input (`--design`, `--context`, `--folded` when it names a file, and
`--slice-manifest`) is rebound to a path inside that snapshot before the model runs. Slice contract contexts
are repository-relative and must also resolve inside the frozen worktree; absolute or escaping paths fail
closed rather than supplying mutable ambient bytes. A verified response is recorded only after the registered
temporary worktree and private index have been removed successfully. The inspected-scope line may use normal
Markdown or punctuation but must contain a real word token; punctuation alone is not a claimed scope.
Each artifact is retained locally under `refs/pil/gate-artifacts/<artifact-sha>` and named in the durable
attempt record, so ordinary Git garbage collection cannot erase the bytes behind a logged review SHA.

### Commands

- Code gate: `bash scripts/cold-review-gemini.sh --context <design.md>`
- Design gate: `bash scripts/cold-review-gemini.sh --design <doc> --folded <prior_review.md>`
- Dry-run: add `--dry-run` to print the exact routing decision and payload without `agy`.
- Diagnostic only: add `--no-log`. A receipt-verified `--no-log` run is not a release-gate receipt.
- Bounded slice: `bash scripts/cold-review-gemini.sh --slice-manifest <plan.json> --slice <name>`
- Finalize a fully successful slice set: `bash scripts/cold-review-gemini.sh --slice-manifest <plan.json> --finalize-slices`
- Deterministic harness: `bash scripts/cold-review-gemini.sh --selftest` (the shipped direct-API response firewall; no network, key lookup, or model quota).
- Compatibility selftest entrypoint: `bash scripts/cold-review-gemini.sh --selftest` delegates to the same deterministic harness.

At a design gate, use `--design`; a diff review of a docs-only changeset is the wrong artifact. Code mode reviews the uncommitted diff, full changed code files up to 120 KB each, untracked code files below 300 KB, invariants, and optional contract context.

Authentication is out-of-band through the cached Antigravity/Google AI Pro session. No API key is expected. `GEMINI_AGY_BIN` is a test/diagnostic executable override.

### Delivery and ingestion are different proofs

The gate must prove both:

1. **Delivery:** the intended bytes reached the model transport.
2. **Ingestion coverage:** the model attended to the artifact from head through middle to tail.

`ARG_MAX` proves only that `execve` accepted an argv. It does not prove Gemini retained the contiguous artifact. A 2026-07-14 run delivered roughly 340 KB inline but Gemini omitted later sections; an approximately 83 KB rerun ingested them. An EOF token alone can also miss a windowed read that jumps from head to tail.

Every real model run therefore has three independent token mechanisms:

- A fixed-width random EOF `PIL-RCPT-*` receipt is appended to **INLINE and FILE** artifacts and must be the reply's first nonblank line.
- `N = clamp(ceil(raw payload bytes / 32,768) + 1, 2, 32)` fixed-width, index-distinct random `PIL-INGEST-*` canaries are inserted at exact byte positions spanning offset zero through EOF. Offsets that land inside UTF-8 continuation bytes snap forward to a valid character boundary. This preserves head-to-tail geometry even for minified or otherwise long single-line files; corrupt/non-monotonic maps fail closed. The reply must contain every token in encounter order; wrapping, bullets, and whitespace are tolerated, while a missing/reordered middle or tail token is `FAILED_DELIVERY`, never a verdict. The 32-probe cap keeps gaps at or below 32 KiB through roughly 1 MiB and below roughly 99 KiB at the 3 MB gate ceiling.
- A separate random `PIL-DONE-*` token supplied in the instruction must be the reply's final nonblank line after the substantive verdict. This rejects output truncated after the receipt/canary handshake.

Delivery proof is necessary but not a review verdict. Before the completion token, the reply must also give an
explicit `GO` or `NO-GO` verdict and a nonempty inspected-scope line. The verifier accepts harmless casing,
Markdown, punctuation, and the two natural scope-label orders, but requires one unambiguous enum and scope;
receipt-only output is `FAILED_VERDICT` (exit 3). A mechanically valid `NO-GO` is still a delivered review
for PM disposition, never a clearance.

Secure-entropy failure is fail-closed; there is no variable-width fallback. The boundary tokens prove input reach/coverage and output completion, not the semantic quality of the review, which remains a reviewer/PM judgment.

These are random-token checks, not a natural-language truncation regex. Do not add a prose drop regex; legitimate reviews can discuss a “missing diff” or “not provided” value.

### Transport tiers

The legacy INLINE and FILE runner paths never use stdin. The frozen subscription transport uses exactly
one NDJSON standard-input user event in its disposable workspace; it does not inherit legacy routing.

### INLINE

INLINE sends `prompt + instrumented payload + EOF receipt` as the `--print` argument. Selection uses the smallest of:

- OS argv budget: `ARG_MAX` less conservative environment/argument headroom;
- optional legacy operator cap: `GEMINI_INLINE_MAX`;
- Gemini inline ingestion ceiling: `GEMINI_INLINE_INGEST_MAX`, default **81,920 bytes (80 KiB)**.

The combined-byte measurement includes the receipt instruction, canary handshake, instrumented payload, and EOF trailer. The 80 KiB default is deliberately below the observed approximately 83 KB good run; change it only with empirical evidence. `GEMINI_OS_ARG_MAX` exists for deterministic routing tests.

### FILE

Larger payloads are written to a mode-`0600` temp file and exposed only through `--add-dir <temp> --mode plan --sandbox`. The file contains the instrumented payload and EOF receipt. Actual written bytes are measured with `wc -c`; write or measurement errors fail closed.

- At or below 3,000,000 bytes (`VERIFIED_MAX`): gate-valid if `agy` exits zero, reply is non-empty, EOF receipt is first, the exact ordered canary line is present, and the response-completion token is last.
- Above 3,000,000 bytes but at or below an explicitly raised `GEMINI_FILE_MAX`: `ADVISORY_ONLY`, exit nonzero, durably labeled, never a verdict.
- Above `GEMINI_FILE_MAX`: `FAILED_DELIVERY`; `agy` is not called.

Do not raise the 3 MB gate-valid envelope without a new contiguous-read experiment. EOF plus distributed canaries detects sampled skipped regions but is not permission to claim an untested arbitrarily large context.

### Finite runtime and process ownership

`GEMINI_TIMEOUT_SECONDS` defaults to **600 seconds** and applies to INLINE and FILE. `GEMINI_TERMINATE_GRACE_SECONDS` defaults to 2 seconds.

`scripts/gemini-gate-supervisor.mjs` publishes its PID, process-start stamp, and exact command into the owned lock **before** it can spawn `agy`, then starts `agy` in a dedicated process group. Before every success or failure exit, including timeout, `INT`, `TERM`, loss of the runner parent, output overflow, and normal CLI exit with lingering descendants, it sends targeted TERM then KILL as needed and observes group closure. On abrupt parent loss it writes only a bounded non-verdict diagnostic and removes only the temp directory and lock whose owner PID matches that parent after closure. It never uses `pkill` or a process-name pattern.

> **⚠ GEMINI IS NOT CONCURRENT-SAFE, AND THAT IS ENFORCED, NOT ADVISED.** The 2026-07-18 ruling that
> permits concurrent **Codex** gates does **not** apply here: the runner takes a per-repo single-flight
> lock and a second live invocation **exits 4** — including from a sibling worktree of the same repo.
> Two lanes cannot both hold a Gemini gate; the second must wait. This is a mechanism, not a norm.

The runner owns one per-repository lock under the canonical Git common directory, shared by legacy `agy` and frozen subscription/direct dispatches, so sibling worktrees cannot run duplicate reviews against one repository. The legacy owner record binds the runner and its supervisor by PID, process start stamp, exact command, and common-directory identity; the public Bash wrapper publishes automated frozen work as `subscription` before its Node `exec`, and refuses that subscription only when PID, nonempty start stamp, and common-directory identity match. Direct ownership remains PID/common-bound until its records carry a start stamp. A live supervisor retains ownership throughout parent-loss TERM→KILL teardown and observed process-group closure, so a dead Bash parent cannot admit a duplicate `agy`. If closure cannot be established inside the supervisor bound, it writes `supervisor_state=UNRESOLVED_PROCESS_GROUP`; public stale recovery refuses that distinguishable owner rather than silently reclaiming it. A second matching live owner exits immediately with code 4. A freshly dead runner without a published supervisor is held for a bounded startup grace instead of being stolen; this closes the scheduler window between launching the supervisor and its atomic publication. Older dead, malformed, or PID-reused legacy ownership is recovered by atomic rename; stale recovery never signals the recorded PID. An owner file still being initialized is not stolen.

### Durable attempt records

Unless `--no-log` is set, every owned real attempt has exactly one typed record:

- `PASS_VERDICT`
- `FAILED_DELIVERY`
- `FAILED_TIMEOUT`
- `FAILED_TOOL`
- `FAILED_VERDICT`
- `ADVISORY_ONLY`

Each record includes attempt ID, record kind, release-gate eligibility, transport, raw/instrumented/combined/file byte counts, ingestion proof count, model, context/design path, base SHA, frozen artifact SHA, start/end times, and normalized slice manifest when applicable. A valid review also records its enum and inspected scope. A full pass uses `Verified review verdict`; an individual slice uses `Verified slice verdict — NOT A COMPLETE GATE`; only the aggregate uses `Verified bounded-slice-set verdict`. Failed/rejected model output is emitted only with an adjacent `NOT A VERDICT` label and is indented under `Diagnostic output — NOT A VERDICT` in the log.

A documented release gate requires all three machine fields: `Status: PASS_VERDICT`, `Release-Gate: YES`, and `Record-Kind: FULL_REVIEW` or `SLICE_SET`. A `SLICE_RESULT` is never a release receipt even though it is a valid verdict on that slice. Abrupt frozen-subscription parent loss creates instead one bounded `.gemini-gate/diagnostics/` `ABRUPT_PARENT_LOSS_UNVERIFIED` artifact with exact attempt/tuple/plan/slice/transport identity and `NOT_COMPLETED` endpoint/workspace verification; it is not a durable attempt record, verdict, or release receipt. `--no-log` is retained for diagnostics and live interruption tests only.

### Bounded slicing

This is the legacy working-tree `agy` workflow. Its `scripts/gemini-gate-slices.mjs` fingerprints
and snapshots legacy slices only; do not use it to fingerprint or execute an exact committed frozen
candidate, including a fragmented one. The frozen direct workflow below has its own tuple-bound plan
identity and commands.

Slicing is a coverage strategy, not an automatic remediation loop. The active workhorse PM approves the plan before model calls.

The JSON manifest must contain:

```json
{
  "version": 2,
  "approval": { "status": "DRAFT", "by": "frontier-pm", "expected_plan_id": "" },
  "scope": { "base_commit": "0123456789abcdef0123456789abcdef01234567", "files": ["exact/changed/file"] },
  "uncovered": [],
  "slices": [
    {
      "name": "named-coverage",
      "kind": "coverage",
      "files": ["exact/changed/file"],
      "contract_context": ["docs/contract.md"]
    },
    {
      "name": "cross-boundary",
      "kind": "cross_boundary",
      "files": ["exact/changed/file"],
      "contract_context": ["docs/contract.md"],
      "boundaries": {
        "public_contract": { "status": "covered", "scope_files": ["exact/changed/file"], "contract_context": ["docs/contract.md"], "rationale": "public contract seam" },
        "storage_migration": { "status": "not_applicable", "scope_files": [], "contract_context": ["docs/contract.md"], "rationale": "contract proves no storage or migration surface" },
        "write_path": { "status": "covered", "scope_files": ["exact/changed/file"], "contract_context": ["docs/contract.md"], "rationale": "write seam" },
        "read_path": { "status": "covered", "scope_files": ["exact/changed/file"], "contract_context": ["docs/contract.md"], "rationale": "read seam" },
        "doctor_parity": { "status": "not_applicable", "scope_files": [], "contract_context": ["docs/contract.md"], "rationale": "contract proves no doctor surface" }
      }
    }
  ]
}
```

The PM approves the slice plan. `frontier-pm` is a legacy mechanical manifest token, not a model
identity; the dated exact PM binding and runtime verification live in `core/BINDINGS.md`.

Replace the example commit with the exact 40-hex output of `git rev-parse HEAD`; symbolic refs such as `HEAD` are rejected. First run `node scripts/gemini-gate-slices.mjs fingerprint --repo "$PWD" --manifest plan.json --out-dir /tmp/gemini-plan`. `--out-dir` **must resolve OUTSIDE the repository** (or under the one canonical `.gemini-gate/` prefix); an in-repo `--out-dir` is rejected before any evidence is written, and an omitted `--out-dir` defaults to a fresh system-temp dir (printed as `Artifacts written under:`). This is load-bearing: an in-repo `--out-dir` writes untracked files that `freeze_artifact`'s `git add -A` would bake into the review snapshot as a false changed surface. The workhorse PM reviews that exact base/scope/slice/context plan, then changes `status` to `APPROVED` and copies the emitted `plan-id.txt` value into `expected_plan_id`. `validate` and `finalize` reject any later base, diff, context-byte, HEAD, or plan-shape change until the PM approves the new fingerprint.

The validator compares `scope.files` with the exact tracked/untracked surface (excluding, by RECOGNIZED EXACT PATH, the durable log, the manifest, and the one canonical `.gemini-gate/` artifact dir — never by "is this file untracked", which would fail open: an unknown untracked sibling still fails closed and is journaled to the durable log), requires the coverage union to equal scope, rejects overlapping-only slices, requires `uncovered: []`, and makes the final entry the single cross-boundary slice. A `covered` boundary requires selected scope-file evidence; a `not_applicable` boundary requires contract evidence and rationale. PM approval remains the semantic truth check.

Every slice record contains the entire normalized plan, exact diff ranges plus diff hashes, full-file hashes, canonical context paths plus byte hashes, current HEAD, pinned base commit, and the PM-approved SHA-256 plan ID. During one validator run, each selected full file and contract context is read once into a byte buffer; that same buffer is hashed and written to a private snapshot, while each computed diff is likewise cached and snapshotted. The runner consumes only those approved full-file, diff, and context snapshots—never a later live reread—so mutation after validation cannot alter the reviewed bytes under an old plan ID. An individual successful slice is `Record-Kind: SLICE_RESULT`, `Release-Gate: NO`. After every named coverage slice and a later final cross-boundary slice has a durable pass under the same plan ID, `--finalize-slices` emits the sole `SLICE_SET` release receipt with all contributing attempt IDs. Missing, failed, out-of-order, stale-HEAD, mutated-context, or differently hashed slices make finalization fail before any release verdict.

### Frozen Gemini exact-candidate gate

> **2026-09-12 current procedure — automated subscription with strict manual fallback.** The normal
> frozen exact-candidate route is subscription-only `agy`; `--run-slices`, `--agy-bin`, and
> `--timeout-seconds` are supported only for that route. REST/API transport is unavailable. Generate
> and inspect the local DRAFT, fingerprint and approve the exact manifest, then run the frozen
> subscription command below. The runner buffers every response until its owned group closes and the
> disposable workspace plus frozen checkout endpoint/base/candidate/tree rechecks pass; only then does
> it append a durable result, and it aggregates only after all accepted results and a final endpoint
> check. Strict `--handoff-export`/`--handoff-import` remains the explicit high-sensitivity fallback.
> Export/import recheck exact tuple, plan, fragments, packets, scopes, replies, and endpoint. Manual
> UI/model identity is operator-attested, not cryptographically verified by the runner.

For an exact committed candidate, the ordinary non-API path is the explicit subscription transport.

```sh
bash scripts/cold-review-gemini.sh \
  --base <40-lowercase-hex> --candidate <40-lowercase-hex> --tree <40-lowercase-hex> \
  --rig-id <nonsecret-provider-configuration-id> --context docs/contract.md
```

The subscription runner resolves `agy` from an explicit absolute `--agy-bin` or `PATH`; it resolves
and fingerprints only `$HOME/.gemini/antigravity-cli/settings.json` under the same sanitized `HOME`
passed to its version probe and provider. Receipts bind the stable subscription transport name, its
exact supported `1.2.2` version, model, effort, settings fingerprint, and nonsecret rig ID, never an
operator home path. The runner rechecks that exact settings fingerprint after each provider response
and before any receipt or aggregate. It requires
`gemini-4-neon-high` at `high` effort, an empty disposable system-temp workspace, and exactly one
NDJSON standard-input user event containing the complete prompt, so private review material is never
an `agy` command-line argument. It passes `--input-format stream-json`, `--sandbox`,
`--disable-slash-commands`, `--output-format stream-json`, and `--print-timeout <N>s`; it never passes
a repository cwd, `--add-dir`, `--new-project`, `--mode plan`, permission bypass, or a broad permission
configuration. `--new-project` is forbidden because it creates durable global project records.
`--timeout-seconds` may lower the bounded 600-second default but cannot raise it. Subscription child
stdout/stderr use pipe-based byte counting and persist at most their configured caps; overflow fails
closed, tears down the owned process group, and drains/discards remaining bytes. Subscription execution
fails closed on Windows until the runner has an owned process-group teardown there.

Before launch it parses and fingerprints the current `agy` settings and refuses a malformed file,
present `toolPermission` other than `request-review`, `allowNonWorkspaceAccess` other than absent or
false, or a nonempty/malformed `permissions.allow`. Pinned `agy` 1.2.2 may omit `toolPermission`
after normalizing the file; that absence is accepted only at the pinned version, never as a relaxed
runtime permission claim. The NDJSON stream must contain exactly one initial `init` and final `result`,
identify that real disposable cwd, model, and `request-review` mode on every invocation. Setup proves
that runtime fact with a harmless canary rather than promising that the settings-file field persists, and uses
only documented user-input, agent-response, or checkpoint step events. The runner always pins
`--effort high`; supported `agy` 1.2.2 may omit effort from `init`, which is therefore invocation
evidence rather than a provider echo, but a present effort must equal `high`. Any tool event, tool output,
subagent information, denied action, stderr diagnostic, workspace mutation, signal, nonzero exit,
timeout, malformed/unknown event, non-success result, empty response, or receipt mismatch is a
non-verdict failure. The runner accepts only allowlisted fields in those event shapes (except that a
nonempty advertised `init.tools` list is expected) and rejects unknown or execution-like output fields.
When present, each step and terminal `usage` object has exactly the closed 1.2.2 token schema
`input_tokens`, `output_tokens`, `thinking_tokens`, `cache_read_tokens`, and `total_tokens`, all
nonnegative numbers. It owns the detached `agy` process group and observes closure before every
success or failure exit, escalating TERM to KILL on timeout, bounded-output overflow, or runner
interrupt; it releases the single-flight lock only after closure or durable unresolved ownership. It
does not infer no tool activity from an omitted
`denied_actions` field: the event stream is the authoritative local execution record.

The deterministic fake-`agy` suite proves this runner behavior only. No fake test establishes live
subscription eligibility or review quality; do not widen permissions to obtain a receipt. No direct
REST command exists.

The runner disables Git replacement-object processing for every read, verifies that the base is an
ancestor, the checked-out HEAD and tree equal the supplied candidate tuple, and rechecks that clean
endpoint before every provider call and final release record. The checkout is clean apart from the
durable journal/sanctioned artifacts. It accepts only regular-blob additions, modifications, and
deletions; symlinks, gitlinks, type changes, renames, copies, escaping/nonregular manifests, and
malformed slice boundaries refuse before any provider request. It assembles full text from
Git blobs only: current changed files, old deleted files, the diff, the candidate's invariants, and
candidate-relative contract context. Binary, non-UTF-8, renamed/type-changed, escaping, dirty, or
secret-looking input refuses before any provider request. The `agy` harness advertises tools, so the
runner does not claim they are absent: it rejects any tool, subagent, denied-action, or execution-like
stream event before accepting a response.

Each complete frozen subscription packet is strictly below **81,920 bytes**; no setting can raise that cap. A
larger complete candidate requires a v2 manifest augmented with `scope.candidate_commit` and
`scope.candidate_tree`. A changed source, deleted source, or per-file diff that cannot fit whole is
represented by ordered `fragments` on its coverage slices. Every fragment binds the same tuple and
has this shape:

```json
{
  "base_commit": "<base>", "candidate_commit": "<candidate>", "candidate_tree": "<tree>",
  "path": "exact/changed/file", "component_kind": "frozen_source",
  "component_byte_length": 123, "component_sha256": "<64-lowercase-hex>",
  "byte_start": 0, "byte_end": 123, "fragment_sha256": "<64-lowercase-hex>"
}
```

`component_kind` is `frozen_source`, `deleted_source`, or `per_file_diff`. Starts and ends are
UTF-8 boundaries. Across coverage slices, fragments for every required source and diff component
must be ordered, gap-free, non-overlapping, and reconstruct the component hash exactly. The final
cross-boundary slice may select only raw ranges already covered by that complete set. This direct
manifest is preflighted only with the frozen command below; `gemini-gate-slices.mjs` does not create
or validate frozen fragment plans. Every fragment packet explicitly labels its verified whole/partial
half-open range and repeats its descriptors in the exact copied inspected scope; that scope identifies
the packet as a `base..candidate_change` gate and, for fragments, binds whether exact
`per_file_diff` transition evidence is present. Range cuts alone are not a NO-GO basis. A valid NO-GO
names concrete reachable harm introduced or worsened by changed diff evidence, newly exposed or relied
upon by the candidate, or a false candidate mitigation/public claim. An unchanged inherited limitation
is `PREEXISTING/NONBLOCKING`, not a NO-GO by itself; age never excuses harm the candidate exposes,
worsens, relies upon, or falsely claims to fix. A source-only fragment without exact transition
evidence may report the limitation but cannot establish that attribution alone; later diff or final
slices can still block. After exact scope and receipt verification, a source-only provider `NO-GO`
is a durable `UNRESOLVED_ATTRIBUTION` non-release slice receipt carrying its exact reply and provider
verdict; it fsyncs and collection continues. A full or diff-bearing valid `NO-GO` remains durable
`NO_GO` and stops immediately. If the remaining slices are GO, the runner emits one
`ATTRIBUTION_HOLD` aggregate with `Release-Gate: NO`, ordered contributors, and unresolved attempt
references; it never emits aggregate GO. PM adjudicates the exact finding against the collected
source and transition evidence, then follows the current parent-linked successor procedure; the
runner never discharges the observation automatically.

For a local mechanical DRAFT, use the native runner (no credential lookup, provider call, journal
append, or approval action):

```sh
bash scripts/cold-review-gemini.sh --base <base> --candidate <candidate> --tree <tree> \
  --rig-id <rig> --context docs/contract.md \
  --generate-slice-plan .gemini-gate/GEMINI_SLICE_PLAN.json
```

It uses actual serialized-envelope measurements: whole components and fitting diff hunks start a
fresh slice instead of being cut for residual space; oversized sources/hunks split at newlines, with
UTF-8 forced splits explicitly surfaced. It writes complete mechanical coverage plus an unrunnable
`cross-boundary-DRAFT`. A human must select that final fragment evidence, write all five semantic
boundary rationales, and remove its draft marker. Then fingerprint every envelope and copy the emitted
plan ID into the PM approval; execute the resulting approved set:

```sh
bash scripts/cold-review-gemini.sh --base <base> --candidate <candidate> --tree <tree> \
  --rig-id <rig> --slice-manifest .gemini-gate/GEMINI_SLICE_PLAN.json --fingerprint
```

```sh
bash scripts/cold-review-gemini.sh \
  --base <base> --candidate <candidate> --tree <tree> --rig-id <rig> \
  --slice-manifest .gemini-gate/GEMINI_SLICE_PLAN.json --run-slices
```

Every coverage slice and the final cross-boundary slice is preflighted against the same byte bound,
then run in manifest order. A slice is non-release; the sole aggregate is eligible only when every
tuple/plan-bound receipt is valid and GO. Each request carries stable, independently derived ordered
material markers, including an EOF-only receipt, plus a distinct final `PIL-DONE` completion token.
The reply must print the markers in their exact order, copy the exact normalized scope (tuple, files,
contexts, invariants, material identity, and slice), and end with that completion token. A valid
`NO-GO` is delivered evidence but exits nonzero, stops before any later provider call or incomplete
aggregate, and cannot create a release receipt. A verified reply
is printed and stored as a checksummed complete fsynced record with its reply SHA and attempt ID;
aggregate records retain ordered contributors and a deterministic aggregate result identity. The
journal stores nonsecret rig/transport, tuple, envelope and verdict metadata plus the verified reply
as UTF-8 base64 with its SHA (and never request headers or credentials). Auth/provider/transport/
timeout failures are cached by effective rig identity only from complete records; change the
nonsecret rig ID only after an actual provider configuration or availability recovery.

`--dry-run` and `--fingerprint` validate and print stable material/request identities without reading
credentials, resolving `agy`, or contacting a provider. Frozen handoff import always retains durable
receipts. `--selftest` is a shipped
no-network response-firewall smoke; it does not prove live API credentials, subscription eligibility,
model availability, or review quality. The legacy `--design` and
working-tree `agy` modes remain available for their documented routing roles; they do not inherit
this no-tools guarantee, and this explicit tuple invocation does not silently reroute them.

The direct runner rejects ambient `GIT_DIR`, `GIT_COMMON_DIR`, `GIT_WORK_TREE`, and `GIT_INDEX_FILE`; each invariant
and selected context must be a committed regular blob. It also rejects a journal file or parent that is a symlink before
the provider call. Its bounded final-material scan refuses credential-like API-key, password, passphrase, authorization,
and bearer values, including deleted diff lines, while allowing explicit placeholders such as `${NAME}`; it is not a
universal secret detector. Gemini text
parts may carry an opaque `thoughtSignature`, but no other non-text part field is accepted.

### Exit codes and traps

- `0`: a full/aggregate release receipt, an explicitly non-release slice result, dry-run, or confirmed no code changes. A frozen subscription or strict-manual aggregate returns `0` only for a verified `GO`; Git discovery failure is never “no changes.”
- `2`: bad arguments or invalid environment value.
- `3`: a frozen subscription/manual terminal `NO-GO`, `UNRESOLVED_ATTRIBUTION`/`ATTRIBUTION_HOLD`, or refusal is non-release. The durable record distinguishes terminal evidence from a refusal. For legacy modes, this remains artifact-freeze, delivery/ingestion, timeout, tool, empty-response, malformed-verdict, advisory, or refusal failure.
- `4`: single-flight refusal.
- `127`: `agy` unavailable.
- `130` / `143`: legacy runner handled `INT` / `TERM` exits; always non-verdict.

Never re-add stdin to legacy INLINE or FILE routing; preserve the frozen subscription transport's one
NDJSON standard-input user event. Never treat OS argv acceptance as ingestion; never omit EOF, ordered
distributed tokens, or response completion; never broaden process cleanup beyond the owned group/verified
lock; never let rejected output appear unqualified; never present `--no-log` or individual/incomplete
slices as the release gate.

History: `docs/journal/gemini_gate_inline_only_fix.md`, `docs/journal/gemini_gate_filemode.md`, and `docs/journal/gemini_gate_reliability_remediation_design.md` (which records the held upstream ingestion-canary evidence reconciled here).
