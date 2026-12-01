---
name: lane-declare
description: Declare the task lane for both readers before code writes, at each task boundary, in fresh worktrees, or when blocked.
---

# /lane-declare — one declaration, two readers

Word budget: 350. Doctrine: `core/MULTI_AGENT.md` § Task-lane declaration (boot-read): reader behavior and limits. Both fail CLOSED on absent, malformed or stale declarations.

## The two readers
1. **The PreToolUse guard** (Write/Edit; Codex `apply_patch` once trusted; never shell writes):
   reads `.claude/task-lane.json` of the checkout that **OWNS** each target. From any project dir,
   a write into a `git worktree` of this repo needs THAT worktree's and is ledgered there. Under
   a declared `worktreeRoots` entry, gated writes outside such worktrees block
   (`worktree-unverified`). The **only** reader binding the SESSION; exempts `docs/` and `memory/`.
2. **`.githooks/pre-commit`** (every lane): reads the copy in the checkout being committed.
   Every staged non-`.md`-class path is code-bearing. Binds **no** session and writes
   **no ledger row**.

## Format — exactly one of
```json
{"mode":"in-thread","sessionId":"<session>","taskId":"<kebab-task>","tier":"T2"}
{"mode":"exempt","sessionId":"<session>","taskId":"<kebab-task>","reason":"codex-down","tier":"T1"}
```
`tier` (both modes, REQUIRED): new work uses `T0`, `T1`, or `T2`. `T3` is accepted mechanically; proving its lineage is doctrine. A missing or invalid tier blocks: `malformed` for `in-thread`, `exempt-tier-missing` for `exempt`.
`reason` (exempt only, REQUIRED): `codex-down` | `codex-quota` | `trivial-edit`. `exempt` is an
**escape**: it names an unavailable review SEAT, says nothing about risk, never skips a gate.
The retired `lane` route is REFUSED (`lane-retired`). Optional `maxAgeHours` (default 24): a
non-number or a value outside (0, 168] reads as `malformed`, and the deny message does not say
so. **mtime** sets staleness.

## Rules
- **Re-declare at EVERY task boundary** — NEW values for YOUR session and task, **not** a
  re-touch: that clears `stale` but keeps a wrong `sessionId`/`taskId`, and neither reader binds
  the task id.
- **Session id:** use the guard's deny message; never guess or copy another lane's file value (no
  control catches that). Without a guard, use your own run identifier.
- **`ledger-error` is NOT a declaration problem:** a symlinked ledger, corrupt row or missing
  trailing newline blocks every gated write until you fix that file.
- Never clobber a fresh declaration naming another lane's task — use a worktree.
