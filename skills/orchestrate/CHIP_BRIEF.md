# CHIP_BRIEF — what a worker is handed, and what it may not be left to infer

Word budget: 1000 (**Owner-ratified 2026-08-11**, raised from an author-set 600 when § 2 and § 7
gained the routing completion; its own number, never summed with the body's).

Reference layer for `.agents/skills/orchestrate/SKILL.md`. A brief goes to a session with **no
memory of the program**. Everything it needs is in the brief or the referenced record.

## The nine sections
1. **Identity and order** — which chip this is, which chips must have landed first, and the
   VERSION this one ships. State the version as a rule ("bump the minor from the repo's real head"),
   not only a number: a printed number goes stale when another chip lands.
2. **The program record** — the one file holding the program's state and rulings. **NAME THE ENTRIES
   this chip needs; never say "read it whole."** **The binding lessons are not there** — they live
   in `.agents/skills/orchestrate/PROTOCOLS.md` and `RUNG_ZERO.md`.
3. **Startup gate** — the sole-writer CHECK, never called a proof (lane declarations, main checkout
   and every worktree; it finds only writers who DECLARED, and the body states what it misses),
   and a startup confirmation back to the orchestrator naming the base SHA, the version, and the
   scope as the worker understood it. **An unacknowledged brief is unconfirmed, not undelivered** —
   messages cross and long turns delay them, so chase it rather than re-send blind or record a
   failed delivery.
4. **Scope** — what ships, user-visible done, its proof, and what does NOT. Name artifacts.
5. **Process** — ordered rungs and pre-decided skips. **Every brief names the Builder's model and
   effort; every same-family seat runs at or above that model** (`core/REVIEW.md` peer tier), **reporting expected and observed
   model+effort and any mismatch rather than silently substituting.** (Claude: requested, never self-reported.) **Gating budget:** the brief precommits seats, maximum rounds and the STAKES
   (what the Owner can lose; live or irreversible state touched); stakes size the budget above the tier floor, never below. Past 2× the planned rounds or seat-runs, whichever first, the PM stops
   and the Principal decides, never another repair round, answering in order, recording each: (1) RULE #1: an accepted finding the Owner would meet?
   No ⇒ finish. (2) Root cause: one design cause ⇒ reset that part. (3) KISS: cause deletable or simpler ⇒ simplify. (4) Zoom Out: failing piece
   separable ⇒ split; whole not worth its cost ⇒ an Owner ask. **No scheduled check-ins;** speak when something changes. Repair-controller text below applies only where the controller is on (`repairController`). Aggregate repair briefs declare
   `aggregate_controller:"aggregate_v2"`, task, changeset, the exact PM disposition and panel-close
   event IDs, next round, repeated-mechanism boolean, root-exit ID for a root-kind dispatch, and any required
   frontier process-review ID. **Review logs never ride in the changeset under review.** **A Builder the
   Owner cannot address (a subagent) never holds a GO:** the PM pushes on the Owner's relayed GO and SHA. **The land recipe runs each push, PR-create and merge as one
   plain command per call — no pipe, shell function or chain — so host allow rules can match it.** Stored standard programs are
   replay/close-only and enter the aggregate ladder through `legacy_handoff`; never mint another
   standard round. The orchestrator confirms bytes (`confirm-repair-brief --confirm`), sending
   receipt/path. Ordinary workers include `session_id` in `--verify`; guard binds authorized
   paths. Completion-brief bytes bind at `child_continuation`, with no new `--confirm`: PM supplies
   event id; child worker uses it as `repair_dispatch_event_id` for `--verify` with child task/session.
6. **Standing rules** — binding every chip: surgical staging, the identity ritual,
   generalization rules, read-only sources.
7. **Consult protocol** — route questions to the orchestrator with stage, question, options with
   costs, and a recommendation. **Never end a turn on a consult:** name what you are doing while you
   wait, and state the addressee in visible output. **After ONE turn, a known ordinary PM-owned consult may proceed
   only on the worker's already-submitted recommendation: reversible local work within the current CHIP's approved
   paths and existing execution/review authority. Report it; a later PM ruling supersedes.**
   **⚠ The timeout requires that you KNOW the question was the orchestrator's. If you were UNSURE
   which bucket it fell in, the timeout does not apply — unsure is not a licence to proceed, it is
   the reason to wait.** Every other unsure in this method fails closed; this one does too.
   **It NEVER reaches a Principal-required ruling, Owner reservation, external/live/irreversible action, missing
   gate/admission, or stopped/revoked authority. The examples below are
   EXAMPLES, not a closed set** — a repo reserves what it reserves. A ratification that did not arrive did
   not happen: waiting on one, keep building everything it does not touch and seat nothing
   that depends on it.
   **For a delegated program, cite the Principal decision/record and its limits; it binds execution but
   never supplies Owner GO. Name target-repo Owner reservations, namely merge/push GO, irreversible or live acts,
   money, credentials/access and a change of direction or scope; all route THROUGH PM.**
   **Give the orchestrator-facing
   labels (`CONSULT:` / `RULING NEEDED:`).** The generated `core/OWNER_COMMS.md` rules 8 and 10 are the sole
   source for Owner-facing asks and layout; do not duplicate them in this portable brief.
8. **Accumulated corrections** — the rulings and lessons this chip inherits, especially any that
   CONTRADICT what the brief said when it was first written. A superseded instruction left standing
   in a brief will be executed.
9. **The banked traps** — `.agents/skills/orchestrate/PROTOCOLS.md`, or the subset this chip can
   actually hit.

## Three failures worth designing against
- **A re-presented brief carries stale facts.** Mark version numbers, chip ids and "the next chip is X"
  verify-on-arrival; the worker confirms them in its startup message.
- **Verbatim is not safe.** A clause TRUE in the source repo can be FALSE in the target: check every ported
  claim against the TARGET's doctrine, not merely for leaked names. When a provenance receipt is stripped,
  DOWNGRADE the claim with it.
- **Adapt the remedy to the target's defect surface.** Port the half that applies, and pin any accidental
  immunity so a future change reddens it.
