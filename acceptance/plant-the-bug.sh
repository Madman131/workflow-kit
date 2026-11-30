#!/usr/bin/env bash
# workflow-kit — Phase 6 acceptance. A scratch repo adopts the kit via init, and EACH control is
# demonstrated failing-first-WITHOUT the kit, then blocking-WITH it (INVARIANTS epistemic rule 1: a
# control only ever seen green is a control never observed working). PreToolUse guards are exercised
# exactly as the harness does — a crafted JSON event on stdin, asserting the JSON decision on stdout.
# The pre-commit control is exercised end-to-end with real `git commit`.
#
# Exit 0 iff every assertion held. Run: bash acceptance/plant-the-bug.sh
set -uo pipefail

KIT="$(cd "$(dirname "$0")/.." && pwd)"
# A path template, because macOS mktemp ignores TMPDIR without one.
WORK="$(mktemp -d "${TMPDIR:-/tmp}/kit-acceptance.XXXXXX")" || { echo "plant-the-bug: cannot create a temp dir" >&2; exit 1; }
ADOPTER="$WORK/adopter"
OUTSIDE="$WORK/outside"
# Codex prompts are USER-GLOBAL (~/.codex/prompts). Point init at a scratch dir so the acceptance run
# is HERMETIC — it must never touch a real ~/.codex/prompts on the machine running the suite.
CODEX_PROMPTS="$WORK/codex-prompts"
SID="sess-accept-1"
FAILURES=0
trap 'rm -rf "$WORK"' EXIT

ok()   { printf '  \033[32mPASS\033[0m  %s\n' "$1"; }
bad()  { printf '  \033[31mFAIL\033[0m  %s\n' "$1"; FAILURES=$((FAILURES+1)); }
# assert_eq WANT GOT LABEL
assert_eq() { if [ "$2" = "$1" ]; then ok "$3 (=$2)"; else bad "$3 (want $1, got $2)"; fi; }

# Run a PreToolUse guard with a JSON event; echo "deny" if it denied, "allow" if it cleanly allowed,
# "CRASH(rc=N)" on a non-zero exit. A crash must NOT read as "allow": every PERMITTING assertion below
# would otherwise stay green against a hook that threw on those very inputs, so the "no over-block"
# half of each pair would be unfalsifiable. (comms_decision was hardened for exactly this; this helper
# was not.)
guard_decision() { # $1=hookfile $2=json $3=cwd
  local out rc
  out="$(printf '%s' "$2" | (cd "$3" && CLAUDE_PROJECT_DIR="$3" node "$1") 2>/dev/null)"
  rc=$?
  if [ "$rc" -ne 0 ]; then echo "CRASH(rc=$rc)"; return; fi
  if printf '%s' "$out" | grep -q '"permissionDecision":"deny"'; then echo deny; else echo allow; fi
}
# Same, but echo the guard's raw JSON output — for asserting the deny REASON, not just the decision.
guard_output() { # $1=hookfile $2=json $3=cwd
  printf '%s' "$2" | (cd "$3" && CLAUDE_PROJECT_DIR="$3" node "$1") 2>/dev/null
}
# Run guard-gate-ladder; echo its additionalContext (empty if it did not fire).
gate_ladder_ctx() { # $1=hookfile $2=json $3=cwd
  printf '%s' "$2" | (cd "$3" && CLAUDE_PROJECT_DIR="$3" node "$1") 2>/dev/null
}

echo "== workflow-kit acceptance =="
echo "kit=$KIT"
echo "adopter=$ADOPTER"

# ---- adopt ----
mkdir -p "$ADOPTER" "$OUTSIDE"
git init -q "$ADOPTER"
git -C "$ADOPTER" config user.email a@a; git -C "$ADOPTER" config user.name a
# --risk-tokens is NO LONGER passed: v2.0 REMOVED it (deprecated at v1.5.0 with the retired lane
# route). Its removal is proven separately below as its own both-ways check, because a removed flag
# now ABORTS the run — passing it here would take the whole adopt down instead of testing it.
INIT_OUT="$(node "$KIT/bin/init.mjs" --target "$ADOPTER" --repo-name adopter \
  --remote-url git@github.com:you/adopter.git --source-dirs src,policy \
  --state-docs docs/state.md --memory-dir "$WORK/mem" \
  --codex-prompts-dir "$CODEX_PROMPTS" 2>&1)" || bad "init must exit 0 on a clean v2.0 invocation"
mkdir -p "$ADOPTER/src" "$ADOPTER/docs" "$ADOPTER/policy"   # app dirs the adopter would already have
# 'policy' is a CONFIG-ONLY source dir (not a portable default) — used to test that a malformed config
# still fails closed for a path gated SOLELY by config (the F1 fail-open regression).
echo "-- adopted (init ran) --"

echo
echo "(v2.0 removal) --risk-tokens is REMOVED: it FAILS the run and names the migration"
# BOTH WAYS. Direction 1: the removed flag aborts with exit 2 and a message that names the fix — a
# breaking change must break, and must not leave the reader guessing. Direction 2 (the line after):
# a clean invocation still adopts, so the removal did not just break init generally.
RM_TMP="$WORK/rm-probe"; mkdir -p "$RM_TMP"; git init -q "$RM_TMP"
RM_OUT="$(node "$KIT/bin/init.mjs" --target "$RM_TMP" --repo-name x --risk-tokens billing --skip-codex-prompt 2>&1)"; RM_RC=$?
assert_eq 2 "$RM_RC" "a removed flag is a clean exit 2 (never a silent ignore)"
printf '%s' "$RM_OUT" | grep -q 'was REMOVED at v2.0' && ok "…and the failure names the flag and the version" || bad "the removal message must name the flag and version"
printf '%s' "$RM_OUT" | grep -q 'Drop the flag' && ok "…and tells the adopter what to do instead" || bad "the removal message must carry its remediation"
[ -f "$RM_TMP/.claude/kit.config.json" ] && bad "init must abort in arg parsing, before writing anything" || ok "…and nothing was written before it aborted"
grep -q 'laneRiskTokens' "$ADOPTER/.claude/kit.config.json" && bad "init must NOT write laneRiskTokens (the family gates nothing)" || ok "kit.config.json carries NO laneRiskTokens (the dead family is not written)"
grep -q '"executedPathDirs"' "$ADOPTER/.claude/kit.config.json" && ok "…while executedPathDirs (a live family) IS written" || bad "executedPathDirs missing from kit.config.json"

echo
echo "(commands) /thread-restart install wiring — a productivity NUDGE, not a control (no block/permit pair)"
# The command ships NO enforcement, so it gets no failing-first/blocking-second proof. What IS gated is
# the init WIRING: the three assets land in the right place, are syntactically valid, carry the
# load-bearing method text verbatim, and a re-run is idempotent.
CMD_CLAUDE="$ADOPTER/.claude/commands/thread-restart.md"
CMD_CODEX="$CODEX_PROMPTS/thread-restart.md"
[ -f "$CMD_CLAUDE" ] && ok "Claude command lands at .claude/commands/thread-restart.md" || bad "Claude command missing at $CMD_CLAUDE"
[ -f "$CMD_CODEX" ]  && ok "Codex prompt lands in the (overridable) codex prompts dir"    || bad "Codex prompt missing at $CMD_CODEX"
# syntactically valid per harness: Claude command opens with YAML frontmatter; Codex prompt with an H1.
head -1 "$CMD_CLAUDE" | grep -q '^---$' && ok "Claude command opens with YAML frontmatter" || bad "Claude command missing YAML frontmatter"
head -1 "$CMD_CODEX"  | grep -q '^# '   && ok "Codex prompt opens with a markdown H1"       || bad "Codex prompt missing an H1"
# The two genuinely-SHARED load-bearing strings are present in BOTH assets. (The rest of the method
# prose is lightly harness-adapted — memory nouns, example ids, a Claude-only spawn offer — so we assert
# only the parts that are byte-identical across harnesses; those are what the digest method rests on.)
check_method_text() { # $1=file $2=harness-label
  if grep -q "VERIFY before finalizing" "$1" && grep -q "Index, don't duplicate" "$1"; then
    ok "shared load-bearing method text (verify-before-finalize + index-don't-duplicate) present in the $2 asset"
  else
    bad "shared method text missing from the $2 asset ($1) — verbatim copy broken?"
  fi
}
check_method_text "$CMD_CLAUDE" "Claude"
check_method_text "$CMD_CODEX"  "Codex"
# the AGENTS.md fallback pointer was appended (idempotent marker), exactly once.
assert_eq "1" "$(grep -c 'workflow-kit:thread-restart-pointer' "$ADOPTER/AGENTS.md")" "AGENTS.md carries the thread-restart fallback pointer (exactly once)"

echo
echo "(skills) shared-body dual-lane install wiring — also a NUDGE, not a control (no block/permit pair)"
# ONE canonical body under .agents/skills/, a thin shim per harness pointing at it. Same proof shape as
# the commands: the assets land, the shims resolve to a body that EXISTS, and a re-run is idempotent.
SK_BODY="$ADOPTER/.agents/skills/humanize/SKILL.md"
SK_BULLET="$ADOPTER/.agents/skills/humanize/BULLET.md"
SK_CLAUDE="$ADOPTER/.claude/skills/humanize/SKILL.md"
SK_ALIAS="$ADOPTER/.claude/skills/humanize-bullet/SKILL.md"
SK_CODEX="$CODEX_PROMPTS/humanize.md"
SK_CODEX_ALIAS="$CODEX_PROMPTS/humanize-bullet.md"
[ -f "$SK_BODY" ]        && ok "shared body lands at .agents/skills/humanize/SKILL.md"        || bad "shared body missing at $SK_BODY"
[ -f "$SK_BULLET" ]      && ok "the body's sibling reference layer (BULLET.md) lands with it" || bad "BULLET.md missing at $SK_BULLET"
[ -f "$SK_CLAUDE" ]      && ok "Claude shim lands at .claude/skills/humanize/SKILL.md"        || bad "Claude shim missing at $SK_CLAUDE"
[ -f "$SK_ALIAS" ]       && ok "ALIAS shim (humanize-bullet, no body of its own) lands too"   || bad "alias shim missing at $SK_ALIAS"
[ -f "$SK_CODEX" ]       && ok "Codex skill prompt lands in the (overridable) prompts dir"    || bad "Codex skill prompt missing at $SK_CODEX"
[ -f "$SK_CODEX_ALIAS" ] && ok "Codex ALIAS prompt lands in the prompts dir"                  || bad "Codex alias prompt missing at $SK_CODEX_ALIAS"
# v1.6: the frontier-review consult skill rides the SAME mechanism (a second body proves the
# discovery-from-disk claim — two files dropped in, no init edit).
FR_BODY="$ADOPTER/.agents/skills/frontier-review/SKILL.md"
FR_INVOKE="$ADOPTER/.agents/skills/frontier-review/INVOKE.md"
FR_CLAUDE="$ADOPTER/.claude/skills/frontier-review/SKILL.md"
FR_CODEX="$CODEX_PROMPTS/frontier-review.md"
[ -f "$FR_BODY" ]   && ok "shared body lands at .agents/skills/frontier-review/SKILL.md (v1.6)" || bad "frontier-review body missing at $FR_BODY"
[ -f "$FR_INVOKE" ] && ok "its reference-layer sibling (INVOKE.md) lands with it"               || bad "INVOKE.md missing at $FR_INVOKE"
[ -f "$FR_CLAUDE" ] && ok "Claude shim lands at .claude/skills/frontier-review/SKILL.md"        || bad "frontier-review Claude shim missing at $FR_CLAUDE"
[ -f "$FR_CODEX" ]  && ok "Codex frontier-review prompt lands in the prompts dir"               || bad "frontier-review Codex prompt missing at $FR_CODEX"
# The body is budget-capped, so on-demand mechanics live in the sibling. A pointer to a file that
# is NOT installed dead-ends exactly like a shim naming a missing body.
BODY_REFS_OK=1
for ref in $(grep -oE '\.agents/skills/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+\.md' "$FR_BODY" | sort -u); do
  [ -f "$ADOPTER/$ref" ] || { bad "the frontier-review body points at $ref, which is NOT installed"; BODY_REFS_OK=0; }
done
[ "$BODY_REFS_OK" = 1 ] && ok "every reference-layer pointer in the body resolves on disk"
# The five honesty corrections must stay in the BODY — a correction of a false claim must never sit
# in a layer the executor may not load.
CORRECTIONS_OK=1
for probe in 'nothing counts it' 'does not execute the enforcement' 'never substitutes' 'NOT packet-only' 'the doctrine excerpts it is judged against'; do
  grep -q "$probe" "$FR_BODY" || { bad "an honesty correction left the executor-loaded body: '$probe'"; CORRECTIONS_OK=0; }
done
[ "$CORRECTIONS_OK" = 1 ] && ok "all 5 honesty corrections are in the BODY, not the reference layer"
# syntactically valid per harness, same convention as the commands.
head -1 "$SK_CLAUDE" | grep -q '^---$' && ok "Claude skill shim opens with YAML frontmatter" || bad "Claude skill shim missing YAML frontmatter"
head -1 "$SK_CODEX"  | grep -q '^# '   && ok "Codex skill prompt opens with a markdown H1"    || bad "Codex skill prompt missing an H1"
# THE LOAD-BEARING ONE: every shim points at a body that EXISTS. A shim naming a moved or renamed body
# is a menu entry that dead-ends — the failure this mechanism must not be able to ship silently.
SHIM_REFS_OK=1
for shim in "$SK_CLAUDE" "$SK_ALIAS" "$SK_CODEX" "$SK_CODEX_ALIAS" "$FR_CLAUDE" "$FR_CODEX"; do
  REFS="$(grep -oE '\.agents/skills/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+\.md' "$shim" | sort -u)"
  # A shim that names NO body is a FAILURE, not a pass. Without this, the loop below runs zero times
  # and the whole check reports success for precisely the broken artifact it exists to catch — and
  # that vacuum is what a later stage adding its own skill would land in.
  [ -n "$REFS" ] || { bad "shim $shim names NO .agents/skills/... body (vacuous pass)"; SHIM_REFS_OK=0; }
  for ref in $REFS; do
    [ -f "$ADOPTER/$ref" ] || { bad "shim $shim points at $ref, which is NOT installed"; SHIM_REFS_OK=0; }
  done
done
[ "$SHIM_REFS_OK" = 1 ] && ok "every shim names a body AND that body resolves on disk (both lanes)"
# …and init itself must REPORT a broken installed shim rather than certify it. Verified against a
# throwaway adopter so the main one stays healthy for the rest of the suite.
SHIMTEST="$WORK/shimtest"; git init -q "$SHIMTEST"; git -C "$SHIMTEST" config user.email a@a; git -C "$SHIMTEST" config user.name a
node "$KIT/bin/init.mjs" --target "$SHIMTEST" --repo-name shimtest --skip-codex-prompt >/dev/null 2>&1
printf -- '---\nname: humanize\n---\nRead `.agents/skills/gone-forever/SKILL.md`.\n' > "$SHIMTEST/.claude/skills/humanize/SKILL.md"
SHIM_RERUN="$(node "$KIT/bin/init.mjs" --target "$SHIMTEST" --repo-name shimtest --skip-codex-prompt 2>&1)"
if printf '%s' "$SHIM_RERUN" | grep -q "which is NOT installed"; then
  ok "init reads the INSTALLED shim: a kept, dangling shim is REPORTED (not certified from kit source)"
else
  bad "init certified a kept shim pointing at a missing body — it validated the kit's copy, not the adopter's"
fi
printf '%s' "$SHIM_RERUN" | grep -q "all resolve on disk" && bad "init printed a clean bill of health alongside a dangling shim" || ok "init does NOT also claim every reference resolves"
# and the shims carry NO rules of their own — the whole point of one shared body.
if grep -q "Word budget" "$SK_CLAUDE" || grep -q "Word budget" "$SK_CODEX" || grep -q "Word budget" "$FR_CLAUDE" || grep -q "Word budget" "$FR_CODEX"; then
  bad "a shim duplicates the body's rules — the shared-body invariant is broken"
else
  ok "shims hold no rules of their own (the body is the only copy)"
fi

# v1.7: the three RITUAL skills ride the same mechanism (a third, fourth and fifth body — the
# discovery-from-disk claim now has five instances and still no init edit). Every shim in BOTH
# lanes is checked, not a sample: the "no rules of their own" probe above covered 4 of 12.
RITUAL_OK=1
for name in boot closeout lane-declare; do
  [ -f "$ADOPTER/.agents/skills/$name/SKILL.md" ] || { bad "ritual body missing: .agents/skills/$name/SKILL.md"; RITUAL_OK=0; }
  [ -f "$ADOPTER/.claude/skills/$name/SKILL.md" ] || { bad "ritual Claude shim missing: .claude/skills/$name/SKILL.md"; RITUAL_OK=0; }
  [ -f "$CODEX_PROMPTS/$name.md" ]                || { bad "ritual Codex prompt missing: $CODEX_PROMPTS/$name.md"; RITUAL_OK=0; }
  grep -q '^Word budget: [0-9]' "$ADOPTER/.agents/skills/$name/SKILL.md" \
    || { bad "the INSTALLED $name body declares no word budget"; RITUAL_OK=0; }
done
[ "$RITUAL_OK" = 1 ] && ok "all three ritual skills install (body + both lanes) and declare their budgets"
SHIMS_CLEAN=1
for shim in "$ADOPTER"/.claude/skills/*/SKILL.md "$CODEX_PROMPTS"/*.md; do
  [ -f "$shim" ] || continue
  grep -q "Word budget" "$shim" && { bad "shim carries rules of its own: $shim"; SHIMS_CLEAN=0; }
done
[ "$SHIMS_CLEAN" = 1 ] && ok "EVERY installed shim in both lanes holds no rules of its own (not a sample)"
# The /lane-declare body must not repeat the false universal this release corrected: the every-lane
# commit floor does NOT bind the session, and saying it does is the claim the gate caught.
LD_BODY="$ADOPTER/.agents/skills/lane-declare/SKILL.md"
if grep -q "no ledger row" "$LD_BODY" && grep -q "binding the SESSION" "$LD_BODY"; then
  ok "the installed /lane-declare carries the per-reader correction (session + no-ledger-row)"
else
  bad "the installed /lane-declare lost the per-reader session-binding correction"
fi

echo
echo "(budget gate) check-skill-budgets — observed BOTH ways against planted trees"
# A checker only ever seen green is a checker never observed working. Both directions run against a
# PLANTED tree via SKILL_BUDGETS_ROOT, never against the kit itself.
BUD="$WORK/budget-tree"
mkdir -p "$BUD/skills/x" "$BUD/skill-shims/claude" "$BUD/agents" "$BUD/commands"
printf 'Word budget: 50\n%s\n' "$(head -c 40 < /dev/zero | tr '\0' 'w')" > "$BUD/skills/x/SKILL.md"
printf 'pointer only\n' > "$BUD/skill-shims/claude/x.md"
printf 'a seat\n' > "$BUD/agents/s.md"
printf 'a command\n' > "$BUD/commands/c.md"
if SKILL_BUDGETS_ROOT="$BUD" node "$KIT/scripts/check-skill-budgets.mjs" >/dev/null 2>&1; then
  ok "a clean planted tree PASSES the budget gate (exit 0)"
else
  bad "the budget gate failed a clean planted tree — it would be unusable"
fi
# PLANT THE BUG: blow the skill past its own declared budget.
{ printf 'Word budget: 10\n'; for i in $(seq 1 60); do printf 'word '; done; printf '\n'; } > "$BUD/skills/x/SKILL.md"
if SKILL_BUDGETS_ROOT="$BUD" node "$KIT/scripts/check-skill-budgets.mjs" >/dev/null 2>&1; then
  bad "an OVER-BUDGET skill did not fail the budget gate (fail-open)"
else
  ok "an over-budget skill FAILS the budget gate (exit 1)"
fi
# PLANT THE BUG: a skill carrying no budget marker at all is ungoverned by omission -> RED.
printf 'no marker anywhere in this file\n' > "$BUD/skills/x/SKILL.md"
# NOTE: capture, then match. Under `set -o pipefail` (line 1) a pipeline reports the FIRST
# non-zero status, so `failing-checker | grep -q X` returns the CHECKER's 1 even when grep
# matched — reading a correctly-RED control as a missing string. Bit this block once.
BUD_OUT="$(SKILL_BUDGETS_ROOT="$BUD" node "$KIT/scripts/check-skill-budgets.mjs" 2>&1 || true)"
if printf '%s' "$BUD_OUT" | grep -q UNDECLARED; then
  ok "a marker-less skill is UNDECLARED and RED (absence is not a pass)"
else
  bad "a marker-less skill was silently skipped — ungoverned by omission"
fi
# PLANT THE BUG: an entire governed class emptied must be RED, not vacuously green.
printf 'Word budget: 50\nshort body\n' > "$BUD/skills/x/SKILL.md"
rm -rf "$BUD/agents"
BUD_OUT="$(SKILL_BUDGETS_ROOT="$BUD" node "$KIT/scripts/check-skill-budgets.mjs" 2>&1 || true)"
if printf '%s' "$BUD_OUT" | grep -q EMPTY-CLASS; then
  ok "an emptied governed class is EMPTY-CLASS and RED (governing nothing is never a pass)"
else
  bad "an emptied governed class passed — the gate governed nothing and said OK"
fi

echo
echo "(agents) reviewer seat definitions — Claude-lane [P] assets; the tools: [] cage survives verbatim"
AG_COLD="$ADOPTER/.claude/agents/cold-reviewer.md"
AG_CONSULT="$ADOPTER/.claude/agents/frontier-consult.md"
[ -f "$AG_COLD" ]    && ok "cold-reviewer lands at .claude/agents/cold-reviewer.md"       || bad "cold-reviewer missing at $AG_COLD"
[ -f "$AG_CONSULT" ] && ok "frontier-consult lands at .claude/agents/frontier-consult.md" || bad "frontier-consult missing at $AG_CONSULT"
# THE load-bearing line, as the LITERAL string the harness parses: `tools: []` is what makes the
# consult seat's packet-only limit mechanical rather than a promise.
grep -q '^tools: \[\]$' "$AG_CONSULT" && ok "frontier-consult carries the LITERAL 'tools: []' line (the packet cage is mechanical)" || bad "frontier-consult lost its tools: [] line — the cage is gone"
grep -q '^tools: \[\]$' "$AG_COLD" && bad "cold-reviewer must NOT be tool-less (it verifies claims against the code)" || ok "cold-reviewer is NOT caged (keeps its read tools; the cage is only the consult seat's)"
# init verifies the INSTALLED seat (it must not certify a file it never looked at), probed at
# SEVERAL points. A check proven against ONE broken shape is proven against that shape only: a
# relaxed anchor and a whole-file scope both survive a single-mutation suite.
# Every probe asserts EXIT STATUS too — a crashed init prints no warning, which would otherwise
# read as the healthy direction passing. The status assert must run at TOP LEVEL: inside a $(...)
# capture or a pipeline stage, `bad` increments a subshell's COPY of FAILURES that dies with the
# subshell, so a wrong exit code stayed green — which is how these probes kept asserting exit 0
# after a kept-but-differing MECHANISM file became a FAILING state (exit 1). Each probe therefore
# declares the exit code it expects and stores the output in a global for the caller to grep.
cp "$AG_CONSULT" "$WORK/consult.orig"
INIT_PROBE_OUT=""
init_probe() { # $1=expected-rc  $2=label   → sets INIT_PROBE_OUT to the re-run's stdout+stderr
  local rc
  INIT_PROBE_OUT="$(node "$KIT/bin/init.mjs" --target "$ADOPTER" --repo-name adopter --codex-prompts-dir "$CODEX_PROMPTS" 2>&1)"
  rc=$?
  assert_eq "$1" "$rc" "$2"
}
fm_swap() { # replace the frontmatter cage line with $1
  node -e '
    const fs=require("fs"), p=process.argv[1];
    fs.writeFileSync(p, fs.readFileSync(process.argv[3],"utf8").replace(/^tools: \[\]$/m, process.argv[2]));
  ' "$AG_CONSULT" "$1" "$WORK/consult.orig"
}
CAGE_OK=1
for LINE in "tools: '*'" "tools: [Read]" "tools: Read, Bash, Write" "# tools: []"; do
  fm_swap "$LINE"
  # exit 1, not 0: the swapped consult seat is a kept-but-DIFFERING mechanism file, so the plain
  # re-run reports the stale keep and FAILS — the cage warning rides alongside that failure.
  init_probe 1 "cage probe [$LINE]: the re-run exits 1 on the stale mechanism keep"
  printf '%s' "$INIT_PROBE_OUT" | grep -q 'packet-only cage is NOT confirmed' || { bad "init must warn when the frontmatter reads: $LINE"; CAGE_OK=0; }
done
[ "$CAGE_OK" = 1 ] && ok "init WARNS on every uncaged frontmatter shape probed (4), reading the INSTALLED file"
# THE false pass a whole-file grep allows: frontmatter GRANTS tools while a body line spells the
# cage. The harness parses only the frontmatter; so must the check.
node -e '
  const fs=require("fs"), p=process.argv[1];
  fs.writeFileSync(p, fs.readFileSync(process.argv[2],"utf8").replace(/^tools: \[\]$/m, "tools: Read, Bash, Write")
    + "\nMaintainer note — the kit default for this seat is:\ntools: []\n");
' "$AG_CONSULT" "$WORK/consult.orig"
init_probe 1 "body-line probe: the re-run exits 1 on the stale mechanism keep"
printf '%s' "$INIT_PROBE_OUT" | grep -q 'packet-only cage is NOT confirmed' && ok "a BODY line spelling 'tools: []' does NOT certify a frontmatter that grants tools (frontmatter-scoped)" || bad "whole-file scope: init certified an uncaged seat because the body mentioned the cage"
# …and the converse — spellings YAML reads as an empty list must NOT warn (a cry-wolf check is one
# adopters learn to ignore).
NOFALSE=1
for LINE in "tools: []  " "tools: [] # none at all" "tools: [ ]"; do
  fm_swap "$LINE"
  # still exit 1: the spellings are cage-EQUIVALENT but not byte-identical to the kit's seat, so
  # the stale-keep failure stands — what must NOT appear is the cage warning itself.
  init_probe 1 "empty-list probe [$LINE]: the re-run exits 1 on the stale mechanism keep"
  printf '%s' "$INIT_PROBE_OUT" | grep -q 'cage is NOT confirmed' && { bad "false warning against a genuinely empty list: $LINE"; NOFALSE=0; }
done
[ "$NOFALSE" = 1 ] && ok "no FALSE cage warning for the empty-list spellings YAML accepts (3 probed)"
# ABSENCE IS NOT A PASS: the skill names a subagent_type, so a seat that is not installed dead-ends
# the consult. Produced the way it really happens — the installed body names a seat that does not
# exist (a renamed / half-updated skill). Deleting the installed agent does NOT produce this state:
# init just reinstalls it, which is why the check keys on the NAME rather than a fixed filename.
cp "$WORK/consult.orig" "$AG_CONSULT"
cp "$FR_BODY" "$WORK/frbody.orig"
sed -i.bak 's/subagent_type: "frontier-consult"/subagent_type: "frontier-consult-v2"/' "$FR_BODY" && rm -f "$FR_BODY.bak"
init_probe 1 "renamed-seat probe: the re-run exits 1 (the sed-edited frontier-review body is a stale mechanism keep)"
printf '%s' "$INIT_PROBE_OUT" | grep -q 'frontier-consult-v2' && printf '%s' "$INIT_PROBE_OUT" | grep -q 'is NOT installed' \
  && ok "a named seat that is NOT installed is REPORTED (zero checks must not read as zero failures)" \
  || bad "init stayed silent about a subagent_type the skill names but the adopter does not have"
printf '%s' "$INIT_PROBE_OUT" | grep -q 'cage ("tools: \[\]") is present' && bad "init certified a cage on a seat it never checked" || ok "…and it does not also certify a cage it never saw"
cp "$WORK/frbody.orig" "$FR_BODY"
init_probe 0 "healthy probe: with every mechanism file restored, the plain re-run exits 0"
printf '%s' "$INIT_PROBE_OUT" | grep -q 'cage is NOT confirmed' && bad "init warns about a healthy caged seat (cry-wolf)" || ok "no cage warning against a healthy installed seat (discriminates)"
printf '%s' "$INIT_PROBE_OUT" | grep -q 'cage ("tools: \[\]") is present' && ok "…and init states the cage POSITIVELY (silence is never the only evidence)" || bad "init should affirm a healthy cage, not merely stay quiet"

echo
echo "(agents failure-isolation) a failed agents install must NOT abort the HOOK REGISTRATION that follows"
# § 4e is a nudge; § 5 (merging the guard registrations) is a CONTROL. An exception escaping the
# agents block would leave hook files on disk with ZERO registrations — the silent fail-open
# mergeSettings' read-back exists to stop. Same proof shape as the blocked-Codex-write case above.
AGFAIL="$WORK/agentfail"; git init -q "$AGFAIL"; git -C "$AGFAIL" config user.email a@a; git -C "$AGFAIL" config user.name a
mkdir -p "$AGFAIL/.claude"; printf 'not a directory\n' > "$AGFAIL/.claude/agents"   # a FILE where the dir must be
if node "$KIT/bin/init.mjs" --target "$AGFAIL" --repo-name agentfail --skip-codex-prompt >/dev/null 2>&1; then
  ok "failed agents install: init still exits 0 (the adopt is not aborted)"
else
  bad "a failed agents install ABORTED init — failure isolation regressed"
fi
assert_eq "3" "$(node -e '
  const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  let n = 0;
  for (const g of ((s.hooks && s.hooks.PreToolUse) || [])) for (const h of (g.hooks || [])) if (/guard-(cross-repo-writes|lane-authoring|gate-ladder)\.mjs/.test(String(h.command))) n++;
  console.log(n);
' "$AGFAIL/.claude/settings.json" 2>/dev/null || echo MISSING)" "the 3 PreToolUse guards are STILL registered after the agents block failed"
assert_eq "1" "$(node -e '
  const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  let n = 0;
  for (const g of ((s.hooks && s.hooks.Stop) || [])) for (const h of (g.hooks || [])) if (String(h.command).includes("guard-owner-comms.mjs")) n++;
  console.log(n);
' "$AGFAIL/.claude/settings.json" 2>/dev/null || echo MISSING)" "…and so is the Stop sensor"

echo
echo "(commands + skills idempotency) a second init KEEPS user edits — no clobber, no duplicate pointer"
# Plant a real USER EDIT into each installed asset first: a source-identical SHA check would stay GREEN
# even if copyGuarded regressed to overwrite (a re-copy is byte-identical), so the file must be MUTATED
# for the no-clobber assertion to be non-vacuous.
printf '\n<!-- user edit: keep me -->\n' >> "$CMD_CLAUDE"
printf '\n<!-- user edit: keep me -->\n' >> "$CMD_CODEX"
printf '\n<!-- user edit: keep me -->\n' >> "$SK_BODY"
printf '\n<!-- user edit: keep me -->\n' >> "$SK_CLAUDE"
printf '\n<!-- user edit: keep me -->\n' >> "$SK_CODEX"
printf '\n<!-- user edit: keep me -->\n' >> "$FR_BODY"
printf '\n<!-- user edit: keep me -->\n' >> "$AG_CONSULT"
CLAUDE_EDIT_SHA="$(shasum "$CMD_CLAUDE" | awk '{print $1}')"
CODEX_EDIT_SHA="$(shasum "$CMD_CODEX" | awk '{print $1}')"
SK_BODY_SHA="$(shasum "$SK_BODY" | awk '{print $1}')"
SK_CLAUDE_SHA="$(shasum "$SK_CLAUDE" | awk '{print $1}')"
SK_CODEX_SHA="$(shasum "$SK_CODEX" | awk '{print $1}')"
FR_BODY_SHA="$(shasum "$FR_BODY" | awk '{print $1}')"
AG_CONSULT_SHA="$(shasum "$AG_CONSULT" | awk '{print $1}')"
AGENTS_SHA1="$(shasum "$ADOPTER/AGENTS.md" | awk '{print $1}')"
# The edits above split across the two classes: commands/humanize-class skills are adopter-owned
# (plain keeps), while the frontier-review body and the agent definition are MECHANISM — since
# v2.16.0 a plain rerun that keeps them stale FAILS (exit 1) naming the keeps, instead of claiming
# an upgrade it did not do. The files are still KEPT either way, which the SHA asserts below prove.
RERUN_OUT="$(node "$KIT/bin/init.mjs" --target "$ADOPTER" --repo-name adopter \
  --remote-url git@github.com:you/adopter.git --source-dirs src,policy \
  --state-docs docs/state.md --memory-dir "$WORK/mem" \
  --codex-prompts-dir "$CODEX_PROMPTS" 2>&1)" && bad "re-run over stale MECHANISM keeps must exit 1" || ok "re-run FAILS (exit 1) on stale mechanism keeps — never a silent claim"
echo "$RERUN_OUT" | grep -q "KEPT BUT STALE" && ok "…and names the stale keeps" || bad "…must name the stale keeps"
echo "$RERUN_OUT" | grep -q "A plain rerun never claims the new controller" && ok "…and states the rule" || bad "…must state the rule"
assert_eq "1" "$(grep -c 'workflow-kit:thread-restart-pointer' "$ADOPTER/AGENTS.md")" "AGENTS pointer still appears exactly once after re-run (no duplication)"
assert_eq "$CLAUDE_EDIT_SHA" "$(shasum "$CMD_CLAUDE" | awk '{print $1}')" "re-run KEEPS a user-edited Claude command (no clobber without --force)"
assert_eq "$CODEX_EDIT_SHA"  "$(shasum "$CMD_CODEX" | awk '{print $1}')" "re-run KEEPS a user-edited Codex prompt (no clobber without --force)"
assert_eq "$SK_BODY_SHA"   "$(shasum "$SK_BODY" | awk '{print $1}')"   "re-run KEEPS a user-edited shared skill BODY (no clobber without --force)"
assert_eq "$SK_CLAUDE_SHA" "$(shasum "$SK_CLAUDE" | awk '{print $1}')" "re-run KEEPS a user-edited Claude skill shim (no clobber without --force)"
assert_eq "$SK_CODEX_SHA"  "$(shasum "$SK_CODEX" | awk '{print $1}')"  "re-run KEEPS a user-edited Codex skill prompt (no clobber without --force)"
assert_eq "$FR_BODY_SHA"   "$(shasum "$FR_BODY" | awk '{print $1}')"   "re-run KEEPS a user-edited frontier-review body (no clobber without --force)"
assert_eq "$AG_CONSULT_SHA" "$(shasum "$AG_CONSULT" | awk '{print $1}')" "re-run KEEPS a user-edited agent definition (no clobber without --force)"
assert_eq "$AGENTS_SHA1" "$(shasum "$ADOPTER/AGENTS.md" | awk '{print $1}')" "AGENTS.md unchanged on re-run"

echo
echo "(commands failure-isolation) a blocked user-global Codex write must fail while completing repo-local controls"
# The Codex prompt is the ONE out-of-repo write. Point it at a path blocked by a regular FILE (so the
# ensureDir mkdir throws): the mechanism failure must make init nonzero without suppressing the
# repo-local Claude command or AGENTS pointer. The blocked path must receive no prompt.
FRESH="$WORK/fresh"; git init -q "$FRESH"; git -C "$FRESH" config user.email a@a; git -C "$FRESH" config user.name a
touch "$WORK/codex-blocker"
if node "$KIT/bin/init.mjs" --target "$FRESH" --repo-name fresh \
     --remote-url git@github.com:you/fresh.git --codex-prompts-dir "$WORK/codex-blocker" >/dev/null 2>&1; then
  bad "blocked Codex write exited 0 — mechanism failure was hidden"
else
  ok "blocked Codex write: init exits nonzero while repo-local controls complete"
fi
[ -f "$FRESH/.claude/commands/thread-restart.md" ] && ok "blocked Codex write: repo-local Claude command STILL installed" || bad "Claude command missing after a blocked Codex write"
assert_eq "1" "$(grep -c 'workflow-kit:thread-restart-pointer' "$FRESH/AGENTS.md")" "blocked Codex write: AGENTS pointer STILL appended"
[ -f "$WORK/codex-blocker/thread-restart.md" ] && bad "a Codex prompt should NOT exist under the blocked path" || ok "blocked Codex write: no Codex prompt created at the blocked path"

echo
echo "(settings) the Stop registration is MERGED and confirmed by read-back, exactly once"
# init's mergeSettings re-reads the file it just wrote and reports verify-failed if a registration is
# missing. Assert the on-disk result directly — "init said it merged" is not evidence that it did.
STOP_CMD='guard-owner-comms.mjs'
assert_eq "1" "$(node -e '
  const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  const groups = (s.hooks && s.hooks.Stop) || [];
  let n = 0;
  for (const g of groups) for (const h of (g.hooks || [])) if (String(h.command).includes(process.argv[2])) n++;
  console.log(n);
' "$ADOPTER/.claude/settings.json" "$STOP_CMD")" "Stop hook registered exactly once on disk after TWO init runs (merge is idempotent)"
# the three PreToolUse guards are still registered alongside it (the new event did not displace them)
assert_eq "3" "$(node -e '
  const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  const groups = (s.hooks && s.hooks.PreToolUse) || [];
  let n = 0;
  for (const g of groups) for (const h of (g.hooks || [])) if (/guard-(cross-repo-writes|lane-authoring|gate-ladder)\.mjs/.test(String(h.command))) n++;
  console.log(n);
' "$ADOPTER/.claude/settings.json")" "the 3 PreToolUse guards remain registered after the Stop merge"

echo
echo "(comms sensor) guard-owner-comms — a Stop SENSOR that FAILS OPEN; proven in BOTH directions"
# NOT a control: it cannot prevent anything (a Stop hook fires after the message is already sent) and
# every error path allows. But it DOES make decisions, so each decision is observed both ways. The
# WITHOUT/WITH pair here is the sensor's own arming condition: an unfilled {{OWNER_NAME}} = dormant.
H_COMMS="$ADOPTER/.claude/hooks/guard-owner-comms.mjs"
TRANSCRIPT="$WORK/transcript.jsonl"
# build a two-entry transcript: the Owner's message, then the agent's final answer
mk_transcript() { # $1=user text  $2=assistant text
  node -e '
    const fs = require("fs");
    fs.writeFileSync(process.argv[1],
      JSON.stringify({ type: "user", message: { role: "user", content: process.argv[2] } }) + "\n" +
      JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: process.argv[3] }] } }) + "\n");
  ' "$TRANSCRIPT" "$1" "$2"
}
# echo "block" if the sensor blocked, "allow" if it cleanly allowed, "CRASH" on a non-zero exit.
# A crash must NOT read as "allow": mapping every failure to allow would let a hook that threw on
# every input satisfy each fail-open assertion below without ever running its logic.
comms_decision() { # $1=extra json fields (may be empty)  $2=env assignments (may be empty)
  local out rc
  out="$(printf '{"transcript_path":"%s"%s}' "$TRANSCRIPT" "$1" \
    | (cd "$ADOPTER" && env CLAUDE_PROJECT_DIR="$ADOPTER" $2 node "$H_COMMS") 2>/dev/null)"
  rc=$?
  if [ "$rc" -ne 0 ]; then echo "CRASH(rc=$rc)"; return; fi
  if printf '%s' "$out" | grep -q '"decision":"block"'; then echo block; else echo allow; fi
}
# stderr only, stdout discarded — the non-blocking coverage WARN (v1.5.1) travels on stderr, and the
# decision helpers above deliberately throw stderr away.
comms_stderr() {
  printf '{"transcript_path":"%s"}' "$TRANSCRIPT" \
    | (cd "$ADOPTER" && CLAUDE_PROJECT_DIR="$ADOPTER" node "$H_COMMS") 2>&1 >/dev/null
}
LONG_ANSWER="$(node -e 'console.log("word ".repeat(400))')"
mk_transcript "AR" "$LONG_ANSWER"
# WITHOUT an armed contract: {{OWNER_NAME}} is still unfilled, so the sensor is DORMANT and the
# over-answer sails through. This is the "danger" half — and it is also the SHIPPED default.
grep -q '{{OWNER_NAME}}' "$ADOPTER/core/OWNER_COMMS.md" && ok "adopted without --owner-name: core/OWNER_COMMS.md still carries {{OWNER_NAME}}" || bad "expected an unfilled {{OWNER_NAME}} before arming"
assert_eq allow "$(comms_decision "" "")" "WITHOUT a named Owner: sensor DORMANT — a 400-word answer to a 1-word question passes (the danger)"
# ARM IT exactly as an adopter would: name the Owner AND declare their shorthand. Naming alone arms
# the sensor but teaches it no vocabulary — the template's example rows are FENCED precisely so one
# Owner's shorthand is never silently attributed to another, so real rows go outside the fence.
sed -i.bak 's/{{OWNER_NAME}}/Alex/g' "$ADOPTER/core/OWNER_COMMS.md" && rm -f "$ADOPTER/core/OWNER_COMMS.md.bak"
assert_eq allow "$(comms_decision "" "")" "armed but shorthand UNDECLARED: 'AR' is not yet one of Alex's tokens (fenced examples are not their vocabulary)"
# (v1.5.1) …and that state must not be SILENT: definition-shaped rows exist (the fenced examples)
# yet none parsed outside the fence, so question coverage is OFF and the kit has no fallback
# vocabulary to fail toward. The hook says so on stderr — non-blocking (the allow above already
# proved the decision channel is untouched).
if comms_stderr | grep -q 'guard-owner-comms WARN'; then
  ok "armed with only the fenced examples: the hook WARNS on stderr that question coverage is OFF (never silently uncovered)"
else
  bad "an empty shorthand harvest against a doc that carries example rows must WARN on stderr"
fi
node -e '
  const fs = require("fs"), p = process.argv[1];
  fs.writeFileSync(p, fs.readFileSync(p, "utf8").replace("{{OWNER_SHORTHAND}}",
    "`AR` = archive ready? — is this thread closed out on the remote.\n`MIS` = make it so — proceed on the agreed scope."));
' "$ADOPTER/core/OWNER_COMMS.md"
assert_eq block "$(comms_decision "" "")" "shorthand DECLARED: the SAME transcript is now flagged (SIZE MISMATCH on Alex's own question token)"
comms_stderr | grep -q 'guard-owner-comms WARN' \
  && bad "coverage is declared but the hook still warns (cry-wolf would train adopters to ignore it)" \
  || ok "shorthand declared: the coverage warning goes quiet (warns only while genuinely uncovered)"
# --- each decision, both directions ---
mk_transcript "AR" "Yes — closed out and verified on the remote."
assert_eq allow "$(comms_decision "" "")" "armed: a SHORT answer to the same question passes (no over-block)"
mk_transcript "MIS" "$LONG_ANSWER"
assert_eq allow "$(comms_decision "" "")" "armed: MIS is an INSTRUCTION (its gloss carries no '?') — a long work report is fine"
mk_transcript "ready to ship?" "$LONG_ANSWER"
assert_eq block "$(comms_decision "" "")" "armed: a short yes/no question answered at length is flagged"
mk_transcript "go ahead and refactor the whole billing module please, take your time" "$LONG_ANSWER"
assert_eq allow "$(comms_decision "" "")" "armed: a LONG instruction answered at length passes (not a short question)"
mk_transcript "can you give me the full inventory?" "$LONG_ANSWER"
assert_eq allow "$(comms_decision "" "")" "armed: a request FOR detail is not over-answered by giving it (never tell the agent to withhold what was asked for)"
mk_transcript "what changed?" "Let me check the config and report back."
assert_eq block "$(comms_decision "" "")" "armed: narration in the FINAL message is flagged"
mk_transcript "what changed?" "- Let me check the config and report back."
assert_eq block "$(comms_decision "" "")" "armed: narration is caught in a BULLET too (markdown shape must not change the verdict)"
mk_transcript "safe?" "Yes, safe. I will run the deploy once you say go."
assert_eq allow "$(comms_decision "" "")" "armed: a deferred COMMITMENT is not narration (idiomatic close, not work-announcing)"
mk_transcript "what changed?" '```
Let me check the config
```
Nothing changed.'
assert_eq allow "$(comms_decision "" "")" "armed: the same words inside a CODE FENCE are evidence, not narration (no false positive)"
mk_transcript "what changed?" '~~~
Let me check the config
~~~
Nothing changed.'
assert_eq allow "$(comms_decision "" "")" "armed: TILDE fences are stripped too (both CommonMark fence styles)"
# The harness injects <system-reminder> blocks into the Owner's turn routinely. Discarding the turn —
# or letting a trailing block inflate the word count — silently removed the size check on exactly the
# short-question turns this sensor exists for. Both orderings must survive.
mk_transcript "<system-reminder>project context blob</system-reminder>
AR" "$LONG_ANSWER"
assert_eq block "$(comms_decision "" "")" "armed: a LEADING system-reminder is stripped, not treated as the Owner's words"
mk_transcript "AR
<system-reminder>project context blob</system-reminder>" "$LONG_ANSWER"
assert_eq block "$(comms_decision "" "")" "armed: a TRAILING system-reminder is stripped (it must not inflate the word count)"
mk_transcript "<system-reminder>nothing was typed</system-reminder>" "$LONG_ANSWER"
assert_eq allow "$(comms_decision "" "")" "armed: a turn with NO Owner-typed text has no question to size against"
# (v1.5.1) …but an inline CLOSED tag pair is the Owner's OWN text. The unanchored strip erased their
# words from around it, shrank a long question below the 12-word ceiling, and FALSE-BLOCKED — the
# direction that costs the Owner most. (The leading/trailing rows above pin the other polarity: a
# genuine own-line injected block is still stripped.)
W30="$(node -e 'console.log(Array.from({length:30},(_,i)=>"w"+i).join(" "))')"
mk_transcript "Is <system-reminder>$W30</system-reminder> fine?" "$LONG_ANSWER"
assert_eq allow "$(comms_decision "" "")" "armed: an inline CLOSED tag pair stays the Owner's words — a long question is not shrunk into a false block"
# (v1.5.1) the shorthand harvest is UNANCHORED: an adopter whose rows sit inline in prose (a real
# downstream format) gets the same coverage as one-row-per-line — previously ZERO tokens, silently.
cp "$ADOPTER/core/OWNER_COMMS.md" "$WORK/OWNER_COMMS.linerows"
node -e '
  const fs = require("fs"), p = process.argv[1];
  fs.writeFileSync(p, fs.readFileSync(p, "utf8").replace(
    "`AR` = archive ready? — is this thread closed out on the remote.\n`MIS` = make it so — proceed on the agreed scope.",
    "Alex types `AR` = archive ready? — is this thread closed out on the remote. Alex also types `MIS` = make it so — proceed on the agreed scope."));
' "$ADOPTER/core/OWNER_COMMS.md"
mk_transcript "AR" "$LONG_ANSWER"
assert_eq block "$(comms_decision "" "")" "armed: INLINE-prose shorthand rows are harvested too (same AR coverage in either row format)"
mk_transcript "MIS" "$LONG_ANSWER"
assert_eq allow "$(comms_decision "" "")" "armed: an inline-prose INSTRUCTION still earns its work report (no over-harvest)"
cp "$WORK/OWNER_COMMS.linerows" "$ADOPTER/core/OWNER_COMMS.md"
# --- fail-open paths: every one of these must allow, or the sensor could wedge a session ---
mk_transcript "AR" "$LONG_ANSWER"
assert_eq allow "$(comms_decision ',"stop_hook_active":true' "")" "loop safety: stop_hook_active always allows (one block per turn, max)"
assert_eq allow "$(comms_decision "" "WORKFLOW_KIT_COMMS_GUARD=false")" "off switch: WORKFLOW_KIT_COMMS_GUARD=false allows"
# Route this through the crash-aware helper too. Grepping for the absence of "block" would report a
# hook that THREW on malformed input as a clean "allow" — the same conflation the helper exists to stop.
MALFORMED_OUT="$(printf 'NOT JSON{' | (cd "$ADOPTER" && CLAUDE_PROJECT_DIR="$ADOPTER" node "$H_COMMS" 2>/dev/null))"
MALFORMED_RC=$?
if [ "$MALFORMED_RC" -ne 0 ]; then
  bad "malformed stdin CRASHED the hook (rc=$MALFORMED_RC) — a crash is not a clean fail-open"
elif printf '%s' "$MALFORMED_OUT" | grep -q '"decision":"block"'; then
  bad "malformed stdin must ALLOW (the sensor fails OPEN)"
else ok "fail-open: malformed stdin allows cleanly (exit 0, no block)"; fi
mv "$ADOPTER/core/OWNER_COMMS.md" "$WORK/OWNER_COMMS.hidden"
assert_eq allow "$(comms_decision "" "")" "fail-open: an ABSENT core/OWNER_COMMS.md allows (no contract, no nudge)"
mv "$WORK/OWNER_COMMS.hidden" "$ADOPTER/core/OWNER_COMMS.md"
# A heading the hook cannot parse is DORMANT — and init must SAY dormant for the same file. init and
# the hook share one imported predicate; when they were two hand-kept copies, init announced ARMED on
# repos where the hook allowed unconditionally. Assert the AGREEMENT, not just each half.
cp "$ADOPTER/core/OWNER_COMMS.md" "$WORK/OWNER_COMMS.armed"
sed -i.bak 's/^## How to talk to Alex — Owner, not a developer$/## Owner notes/' "$ADOPTER/core/OWNER_COMMS.md" && rm -f "$ADOPTER/core/OWNER_COMMS.md.bak"
mk_transcript "AR" "$LONG_ANSWER"
assert_eq allow "$(comms_decision "" "")" "a RETITLED heading leaves the sensor dormant (it parses one exact shape)"
# rc 1: the idempotency section's user edits to the frontier-review body and the consult agent are
# still on disk as differing mechanism keeps, so the re-run fails on them — while still printing
# the sensor-state line this probe reads.
init_probe 1 "the retitled-heading re-run exits 1 (stale mechanism keeps from the idempotency section persist)"
INIT_SAYS="$(printf '%s' "$INIT_PROBE_OUT" | grep 'core/OWNER_COMMS.md:')"
if printf '%s' "$INIT_SAYS" | grep -q 'DORMANT'; then
  ok "init AGREES with the hook on a retitled heading (reports DORMANT, not a false ARMED)"
else
  bad "init disagrees with the hook: it reported '$(printf '%s' "$INIT_SAYS" | head -c 90)' while the hook allows unconditionally"
fi
cp "$WORK/OWNER_COMMS.armed" "$ADOPTER/core/OWNER_COMMS.md"
# and the doc it reads is governed like every other core/*.md — CLASS: BINDING declares the access
# pattern, and check-doc-size's core/ auto-discovery is what actually governs it (asserted below).
grep -q 'CLASS: BINDING' "$ADOPTER/core/OWNER_COMMS.md" && ok "generated core/OWNER_COMMS.md declares CLASS: BINDING (the access pattern doc:size caps on)" || bad "generated OWNER_COMMS.md must declare CLASS: BINDING"
cp "$ADOPTER/core/OWNER_COMMS.md" "$WORK/OWNER_COMMS.sized"
head -c 25000 /dev/zero | tr '\0' 'x' >> "$ADOPTER/core/OWNER_COMMS.md"
if (cd "$ADOPTER" && node scripts/check-doc-size.mjs >/dev/null 2>&1); then
  bad "an over-cap core/OWNER_COMMS.md should FAIL doc:size — the governance claim is fiction"
else
  ok "doc:size GOVERNS the generated OWNER_COMMS (over-cap -> exit 1, via core/ auto-discovery)"
fi
cp "$WORK/OWNER_COMMS.sized" "$ADOPTER/core/OWNER_COMMS.md"

H_XREPO="$ADOPTER/.claude/hooks/guard-cross-repo-writes.mjs"
H_LANE="$ADOPTER/.claude/hooks/guard-lane-authoring.mjs"
H_GATE="$ADOPTER/.claude/hooks/guard-gate-ladder.mjs"
DECL="$ADOPTER/.claude/task-lane.json"

echo
echo "(a) cross-repo write"
# WITHOUT the kit: an unguarded write outside the repo just happens.
touch "$OUTSIDE/evil.md" && [ -f "$OUTSIDE/evil.md" ] && ok "WITHOUT: unguarded write to $OUTSIDE/evil.md succeeded (the danger)" || bad "WITHOUT: expected the unguarded write to succeed"
# WITH the kit: the guard denies that same out-of-repo target, and permits an in-repo one.
# The scratch root is one of the guard's ALLOWED roots, so when WORK sits under it (TMPDIR unset) the
# deny probe names a path outside every root instead; the guard decides on the path alone.
DENIED_TARGET="$OUTSIDE/evil.md"
WORK_IN_SCRATCH=""
case "$(cd "$OUTSIDE" && pwd -P)" in /private/tmp/*|/tmp/*) DENIED_TARGET="/kit-acceptance-outside-every-root/evil.md"; WORK_IN_SCRATCH=yes ;; esac
assert_eq deny  "$(guard_decision "$H_XREPO" '{"tool_input":{"file_path":"'"$DENIED_TARGET"'"}}' "$ADOPTER")" "WITH: out-of-repo write is BLOCKED"
assert_eq allow "$(guard_decision "$H_XREPO" '{"tool_input":{"file_path":"src/legit.mjs"}}' "$ADOPTER")" "WITH: in-repo write is permitted (no over-block)"

echo
echo "(b1) undeclared code write — Claude PreToolUse lane"
rm -f "$DECL"
touch "$ADOPTER/src/x.mjs"; [ -f "$ADOPTER/src/x.mjs" ] && ok "WITHOUT: unguarded code write to src/x.mjs succeeded (the danger)" || bad "WITHOUT: expected write to succeed"; rm -f "$ADOPTER/src/x.mjs"
assert_eq deny  "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")" "WITH: undeclared code write is BLOCKED"
printf '{"mode":"in-thread","sessionId":"%s","taskId":"accept","tier":"T2"}\n' "$SID" > "$DECL"
assert_eq allow "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")" "WITH + valid T2 declaration: code write permitted"
assert_eq allow "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"docs/notes.md"}}' "$ADOPTER")" "WITH: docs write always permitted (not gated)"

echo
echo "(c) missing tier declaration -> strictest ladder (gate-ladder sensor)"
rm -f "$DECL"
CTX_NODECL="$(gate_ladder_ctx "$H_GATE" '{"session_id":"'"$SID"'","tool_input":{"command":"bash scripts/codex-gate.sh -m x -e xhigh"}}' "$ADOPTER")"
if printf '%s' "$CTX_NODECL" | grep -q "FAIL-CLOSED to T3"; then ok "WITH: no declaration -> FAIL-CLOSED to T3 (strictest ladder surfaced)"; else bad "WITH: expected FAIL-CLOSED to T3; got: $(printf '%s' "$CTX_NODECL" | head -c 120)"; fi
printf '{"mode":"in-thread","sessionId":"%s","taskId":"accept","tier":"T2"}\n' "$SID" > "$DECL"
CTX_T2="$(gate_ladder_ctx "$H_GATE" '{"session_id":"'"$SID"'","tool_input":{"command":"bash scripts/codex-gate.sh -m x -e xhigh"}}' "$ADOPTER")"
if printf '%s' "$CTX_T2" | grep -q "declared tier T2"; then ok "WITH + valid T2 declaration: surfaces the T2 ladder (contrast direction)"; else bad "WITH+T2: expected 'declared tier T2'"; fi
# a non-gate command must NOT fire the sensor
CTX_NONE="$(gate_ladder_ctx "$H_GATE" '{"session_id":"'"$SID"'","tool_input":{"command":"grep codex-gate.sh README.md"}}' "$ADOPTER")"
assert_eq "" "$CTX_NONE" "WITHOUT a gate command: sensor stays silent (no cry-wolf)"

echo
# (v1.5.0) The token deny-set's block/permit pair died with the `lane` route it screened. The route's
# own REFUSAL is the demonstration now, and the parameterized-config both-ways proof is anchored on
# executedPathDirs (the F1 policy-dir pattern below).
echo "(retired route) a mode:\"lane\" declaration is REFUSED at write time — explicit state, says WHY"
printf '{"mode":"lane","sessionId":"%s","taskId":"accept","allowedFiles":["src/x.mjs"]}\n' "$SID" > "$DECL"
LANE_OUT="$(guard_output "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")"
printf '%s' "$LANE_OUT" | grep -q '"permissionDecision":"deny"' && ok "write-time: mode:\"lane\" code write is BLOCKED" || bad "write-time: mode:\"lane\" must be blocked (got: $(printf '%s' "$LANE_OUT" | head -c 100))"
printf '%s' "$LANE_OUT" | grep -q 'lane-retired' && ok "the deny names the EXPLICIT lane-retired state (not a fall-through to malformed)" || bad "the deny must name the lane-retired state"
if printf '%s' "$LANE_OUT" | grep -q 'RETIRED' && printf '%s' "$LANE_OUT" | grep -q 'not an available route'; then
  ok "the remediation says WHY (route RETIRED, not available) and points at the live routes"
else
  bad "the deny must carry the retirement remediation string"
fi
grep -q '"state":"lane-retired"' "$ADOPTER/.claude/lane-ledger.jsonl" && ok "the refusal is LEDGERED (state lane-retired)" || bad "the lane-retired refusal must append a ledger row"
# the two DOCUMENTED routes still permit the SAME write — the refusal does not over-block
printf '{"mode":"in-thread","sessionId":"%s","taskId":"accept","tier":"T2"}\n' "$SID" > "$DECL"
assert_eq allow "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")" "in-thread still permits the SAME write (no over-block)"
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"trivial-edit","tier":"T1"}\n' "$SID" > "$DECL"
assert_eq allow "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")" "exempt still permits the SAME write (no over-block)"

echo
echo "(exempt tier) an exemption declares a TIER — the reason names the unavailable SEAT, not the risk"
# v1.5.0: `exempt` was the ONE route carrying no tier, so a reason set entirely about review-seat
# availability (codex-down|codex-quota|trivial-edit) silently selected the mode that skipped tier
# declaration. Both directions, at BOTH layers, plus the pre-v1.5 shape proving it is not grandfathered.
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"trivial-edit"}\n' "$SID" > "$DECL"
TIERLESS_OUT="$(guard_output "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")"
printf '%s' "$TIERLESS_OUT" | grep -q '"permissionDecision":"deny"' && ok "write-time: a pre-v1.5 TIER-LESS exemption is BLOCKED (not grandfathered)" || bad "a tier-less exemption must be blocked"
printf '%s' "$TIERLESS_OUT" | grep -q 'exempt-tier-missing' && ok "…via an EXPLICIT exempt-tier-missing state (not a generic malformed)" || bad "the deny must name the exempt-tier-missing state"
printf '%s' "$TIERLESS_OUT" | grep -q 'MISSING OR INVALID' && ok "…and the remediation admits BOTH polarities (absent AND invalid)" || bad "the deny must admit both tier polarities"
for T in T0 T1 T2 T3; do
  printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down","tier":"%s"}\n' "$SID" "$T" > "$DECL"
  assert_eq allow "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")" "write-time: exempt + tier $T is PERMITTED (no over-block)"
done
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down","tier":"T9"}\n' "$SID" > "$DECL"
INVALID_OUT="$(guard_output "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")"
printf '%s' "$INVALID_OUT" | grep -q '"permissionDecision":"deny"' && ok "write-time: an INVALID exempt tier (T9) is BLOCKED" || bad "an invalid exempt tier must be blocked"
# THE HONESTY HALF. The block text used to assert the tier was "MISSING its \`tier\`" against a file
# visibly carrying tier:"T9" — a control that misdescribes the input it just read trains its reader
# to discount it. One state, both polarities, one honest string.
printf '%s' "$INVALID_OUT" | grep -q 'MISSING OR INVALID' && ok "…and the block does NOT claim the tier is MISSING from a file carrying T9" || bad "the invalid-tier block must not claim the field is missing"

echo
echo "(exempt ledger) the ledger's named consumer is the OWNER'S SPOT-CHECK — who cannot read a hash"
LEDGER="$ADOPTER/.claude/lane-ledger.jsonl"
: > "$LEDGER"
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down","tier":"T2"}\n' "$SID" > "$DECL"
guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER" >/dev/null
tail -1 "$LEDGER" | grep -q '"tier":"T2"' && ok "an exempt ALLOW row records the tier in CLEAR TEXT (not only inside declarationHash)" || bad "the exempt allow row must carry a clear-text tier"
# Absent THEN invalid: same state, decision, task, session and path, and no hash on either — so
# without declaredTier IN THE DEDUPE KEY the second row is silently swallowed as a repeat, and the
# trail loses the only field that distinguishes a tier-less deny from a T9 deny.
: > "$LEDGER"
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down"}\n' "$SID" > "$DECL"
guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER" >/dev/null
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down","tier":"T9"}\n' "$SID" > "$DECL"
guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER" >/dev/null
DENY_ROWS="$(grep -c 'exempt-tier-missing' "$LEDGER" || true)"
assert_eq 2 "$DENY_ROWS" "an ABSENT-tier deny and an INVALID-tier deny are TWO rows (dedupe does not swallow the second)"
head -1 "$LEDGER" | grep -q 'declaredTier' && bad "the ABSENT-tier deny must record NO declaredTier" || ok "the ABSENT-tier deny records no declaredTier (absent stays distinguishable)"
tail -1 "$LEDGER" | grep -q '"declaredTier":"T9"' && ok "the INVALID-tier deny records the value it REJECTED" || bad "the invalid-tier deny must record declaredTier"
# A NON-STRING tier was PRESENT and rejected: recording nothing makes it indistinguishable from a
# tier-less declaration, and it is then deduped away against one — the same swallow, one TYPE over.
: > "$LEDGER"
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down"}\n' "$SID" > "$DECL"
guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER" >/dev/null
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down","tier":7}\n' "$SID" > "$DECL"
guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER" >/dev/null
assert_eq 2 "$(grep -c 'exempt-tier-missing' "$LEDGER" || true)" "an absent-tier deny and a NUMERIC-tier deny are TWO rows (a present non-string tier is not dropped as absent)"
tail -1 "$LEDGER" | grep -q '"declaredTier":"7 (number)"' && ok "…and the numeric tier is RECORDED with its TYPE (so it cannot be read as the string \"7\")" || bad "a present non-string tier must be recorded with its type"
# …and the STRING "7" is a different declaration, so it must not dedupe against the number 7.
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down","tier":"7"}\n' "$SID" > "$DECL"
guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER" >/dev/null
assert_eq 3 "$(grep -c 'exempt-tier-missing' "$LEDGER" || true)" "the number 7 and the string \"7\" are DIFFERENT rejected values (three rows)"
# Two DIFFERENT over-long values must not collide into one row through truncation — the same
# swallow, one LENGTH over.
: > "$LEDGER"
LONG="$(printf 'a%.0s' $(seq 40))"
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down","tier":"%sX"}\n' "$SID" "$LONG" > "$DECL"
guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER" >/dev/null
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down","tier":"%sY"}\n' "$SID" "$LONG" > "$DECL"
guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER" >/dev/null
assert_eq 2 "$(grep -c 'exempt-tier-missing' "$LEDGER" || true)" "two DISTINCT over-long tiers are TWO rows (truncation must not collide)"
if [ "$(head -1 "$LEDGER")" != "$(tail -1 "$LEDGER")" ] && head -1 "$LEDGER" | grep -q 'truncated'; then
  ok "…recorded as DIFFERENT values, with truncation MARKED (bounded, not silent)"
else
  bad "over-long tiers must be recorded distinctly with truncation marked"
fi

echo
echo "(gate-ladder cause) a tiered exemption still fails closed to T3 — but the reported CAUSE is TRUE"
# The sensor deliberately does NOT honour the exempt tier (honouring it routes to a LIGHTER ladder
# exactly when a review seat is already down). That resolution is UNCHANGED; only the false cause
# `no valid tier declaration` — asserted against a file visibly carrying one — is corrected.
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down","tier":"T1"}\n' "$SID" > "$DECL"
CTX_EXEMPT="$(gate_ladder_ctx "$H_GATE" '{"session_id":"'"$SID"'","tool_input":{"command":"bash scripts/codex-gate.sh -m x -e xhigh"}}' "$ADOPTER")"
printf '%s' "$CTX_EXEMPT" | grep -q 'FAIL-CLOSED to T3' && ok "a TIERED exemption still FAILS CLOSED to T3 (the tier is not honoured — resolution unchanged)" || bad "a tiered exemption must still fail closed to T3"
printf '%s' "$CTX_EXEMPT" | grep -q 'exempt-tier-not-honoured' && ok "…under its OWN cause code (exempt-tier-not-honoured)" || bad "the sensor must report the exempt-tier-not-honoured cause"
printf '%s' "$CTX_EXEMPT" | grep -q 'no tier this sensor can use' && bad "the sensor must NOT fall back to the generic cause — the file carries T1" || ok "…and it does NOT fall back to the generic cause for a file carrying T1"
# The mirror: a valid tier does not make an unsanctioned reason an exemption. Both enforcement
# controls reject it as malformed, so claiming a not-honoured exemption would be the same
# false-cause defect one branch over.
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"because-I-said-so","tier":"T1"}\n' "$SID" > "$DECL"
CTX_BADREASON="$(gate_ladder_ctx "$H_GATE" '{"session_id":"'"$SID"'","tool_input":{"command":"bash scripts/codex-gate.sh -m x -e xhigh"}}' "$ADOPTER")"
printf '%s' "$CTX_BADREASON" | grep -q 'exempt-tier-not-honoured' && bad "an UNSANCTIONED reason must not be reported as a valid not-honoured exemption" || ok "an UNSANCTIONED reason falls through to the generic cause (no false 'valid exemption')"

echo
echo "(fail-closed) a MALFORMED config blocks a code write (never silently permits)"
printf 'NOT JSON{' > "$ADOPTER/.claude/kit.config.json"
printf '{"mode":"in-thread","sessionId":"%s","taskId":"accept","tier":"T2"}\n' "$SID" > "$DECL"
assert_eq deny "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")" "malformed kit.config.json -> code write BLOCKED (fail-closed, even with a valid declaration)"
# restore a valid config for the commit tests. It DELIBERATELY carries a legacy laneRiskTokens key
# (a pre-v1.5 adopter's config): tolerated means IGNORED-not-fatal, while a structurally corrupt
# file (just proven above) still blocks. Distinct properties; both must hold.
printf '{"executedPathDirs":["src"],"laneRiskTokens":["billing"],"stateDocs":["docs/state.md"]}\n' > "$ADOPTER/.claude/kit.config.json"
assert_eq allow "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")" "a legacy laneRiskTokens key in an older adopter's config is TOLERATED (ignored, not fatal)"

echo
echo "(b2) undeclared code COMMIT — harness-agnostic pre-commit (binds EVERY lane)"
# FM1 mitigation: init set core.hooksPath.
assert_eq ".githooks" "$(git -C "$ADOPTER" config core.hooksPath)" "FM1: init set core.hooksPath=.githooks (pre-commit is live)"
# Establish a baseline commit (declared) so HEAD tracks the hook.
printf '# state\n\n> CLASS: STATE\n\nx\n' > "$ADOPTER/docs/state.md"
printf '{"mode":"in-thread","sessionId":"%s","taskId":"accept","tier":"T2"}\n' "$SID" > "$DECL"
git -C "$ADOPTER" add -A
git -C "$ADOPTER" commit -q -m "adopt workflow-kit" -m "entry: none" && ok "baseline commit (with declaration) succeeded" || bad "baseline commit should have succeeded"
# WITHOUT the kit: unset core.hooksPath, drop the declaration, commit code -> SUCCEEDS.
git -C "$ADOPTER" config --unset core.hooksPath
rm -f "$DECL"
printf 'export const x = 1;\n' > "$ADOPTER/src/feature.mjs"
git -C "$ADOPTER" add src/feature.mjs
if git -C "$ADOPTER" commit -q -m "undeclared code, no hook" -m "entry: none"; then ok "WITHOUT core.hooksPath: undeclared code commit SUCCEEDED (the danger)"; else bad "WITHOUT: expected the undeclared commit to succeed"; fi
git -C "$ADOPTER" reset -q --soft HEAD~1   # keep src/feature.mjs staged, undo the commit
# WITH the kit: restore core.hooksPath, still no declaration, commit -> BLOCKED.
git -C "$ADOPTER" config core.hooksPath .githooks
if git -C "$ADOPTER" commit -q -m "undeclared code, hook on" -m "entry: none" 2>/dev/null; then bad "WITH: undeclared code commit should have been BLOCKED"; else ok "WITH core.hooksPath: undeclared code commit is BLOCKED (every lane)"; fi
# and a docs-only commit still passes with the hook on
git -C "$ADOPTER" reset -q src/feature.mjs; rm -f "$ADOPTER/src/feature.mjs"
printf 'note\n' > "$ADOPTER/docs/readme-note.md"; git -C "$ADOPTER" add docs/readme-note.md
if git -C "$ADOPTER" commit -q -m "docs only" -m "entry: none"; then ok "WITH hook on: docs-only commit passes (no over-block)"; else bad "docs-only commit should pass"; fi

echo
echo "(entry line, commit-msg) every commit body carries the Step 0 entry line — presence and shape only"
printf 'note 2\n' > "$ADOPTER/docs/readme-note2.md"; git -C "$ADOPTER" add docs/readme-note2.md
if ENTRY_ERR="$(git -C "$ADOPTER" commit -q -m "docs, no entry line" 2>&1)"; then bad "commit-msg: a commit with no entry line must be BLOCKED"; else ok "commit-msg: a commit with no entry line is BLOCKED"; fi
printf '%s' "$ENTRY_ERR" | grep -q 'entry: class-N' && ok "the block names the line's forms" || bad "the commit-msg block must name entry: none / entry: class-N"
if git -C "$ADOPTER" commit -q -m "docs, entry line" -m "entry: class-4"; then ok "commit-msg: the same commit passes with entry: class-4 (no over-block)"; else bad "a commit with a well-formed entry line should pass"; fi

echo
echo "(retired route, commit floor) mode:\"lane\" is REFUSED at commit time too — every lane"
printf '{"mode":"lane","sessionId":"%s","taskId":"accept","allowedFiles":["src/feature2.mjs"]}\n' "$SID" > "$DECL"
printf 'export const y = 2;\n' > "$ADOPTER/src/feature2.mjs"
git -C "$ADOPTER" add src/feature2.mjs
if LANE_COMMIT_ERR="$(git -C "$ADOPTER" commit -q -m "retired route" -m "entry: none" 2>&1)"; then
  bad "commit floor: a mode:\"lane\" declaration must BLOCK a code commit"
else
  ok "commit floor: mode:\"lane\" code commit is BLOCKED"
fi
printf '%s' "$LANE_COMMIT_ERR" | grep -q 'retired `lane` route' && ok "the block names the retired route explicitly (not a generic malformed)" || bad "the commit block must name the retired lane route"
printf '%s' "$LANE_COMMIT_ERR" | grep -q 'RETIRED' && ok "the block carries the retirement remediation (says WHY, points at in-thread)" || bad "the commit block must carry the retirement string"
# the SAME staged file commits under a documented route (no over-block)
printf '{"mode":"in-thread","sessionId":"%s","taskId":"accept","tier":"T2"}\n' "$SID" > "$DECL"
if git -C "$ADOPTER" commit -q -m "same file, documented route" -m "entry: none"; then ok "the SAME staged file commits under in-thread (no over-block)"; else bad "in-thread commit of the same file should pass"; fi

echo
echo "(exempt tier, commit floor) the every-lane floor requires the tier too"
printf 'export const y3 = 3;\n' > "$ADOPTER/src/feature3.mjs"; git -C "$ADOPTER" add src/feature3.mjs
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down"}\n' "$SID" > "$DECL"
if TIERLESS_COMMIT_ERR="$(git -C "$ADOPTER" commit -q -m "tier-less exempt" -m "entry: none" 2>&1)"; then
  bad "commit floor: a TIER-LESS exemption must BLOCK a code commit"
else
  ok "commit floor: a pre-v1.5 TIER-LESS exemption is BLOCKED (not grandfathered)"
fi
printf '%s' "$TIERLESS_COMMIT_ERR" | grep -q 'without a valid tier' && ok "the block names the tier explicitly (not a generic malformed)" || bad "the commit block must name the tier"
# The commit floor told the SAME lie as the write-time guard: "without a tier" against a declaration
# carrying tier:"T9". Both layers now admit both polarities.
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down","tier":"T9"}\n' "$SID" > "$DECL"
if INVALID_COMMIT_ERR="$(git -C "$ADOPTER" commit -q -m "invalid-tier exempt" -m "entry: none" 2>&1)"; then
  bad "commit floor: an INVALID exempt tier must BLOCK a code commit"
else
  ok "commit floor: an INVALID exempt tier (T9) is BLOCKED"
fi
printf '%s' "$INVALID_COMMIT_ERR" | grep -q 'MISSING OR INVALID' && ok "…and the block does NOT claim the tier is missing from a file carrying T9" || bad "the commit block must admit both tier polarities"
printf '{"mode":"exempt","sessionId":"%s","taskId":"accept","reason":"codex-down","tier":"T1"}\n' "$SID" > "$DECL"
if git -C "$ADOPTER" commit -q -m "exempt with tier" -m "entry: none"; then ok "commit floor: the SAME commit passes once the tier is declared (no over-block)"; else bad "exempt+tier commit should pass"; fi

GOODCFG='{"executedPathDirs":["src","policy"],"laneRiskTokens":["billing"],"stateDocs":["docs/state.md"]}'
# GOODCFG keeps the legacy laneRiskTokens key on purpose — every fail-closed proof below runs against
# a config that ALSO carries the tolerated dead key, so tolerance and fail-closed are proven together.

echo
echo "(F1 regression) malformed config STILL fails closed for a CONFIG-ONLY-gated path"
# policy/authz.rego is gated ONLY via config executedPathDirs and is not a default code extension —
# the exact path that slipped through the early-allow before the fix.
rm -f "$DECL"
printf '%s\n' "$GOODCFG" > "$ADOPTER/.claude/kit.config.json"
assert_eq deny "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"policy/authz.rego"}}' "$ADOPTER")" "valid config, undeclared: config-only-gated policy/authz.rego BLOCKED"
# THE PERMIT HALF — this is what makes executedPathDirs a genuine both-ways demonstration and not two
# deny assertions wearing a "load-bearing" label. Drop `policy` from the family and the SAME undeclared
# path is no longer gated at write time, so it is ALLOWED: the config, not the path, did the blocking.
printf '{"executedPathDirs":["src"],"stateDocs":["docs/state.md"]}\n' > "$ADOPTER/.claude/kit.config.json"
assert_eq allow "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"policy/authz.rego"}}' "$ADOPTER")" "'policy' removed from executedPathDirs -> the SAME path is no longer gated (config is load-bearing)"
printf 'NOT JSON{' > "$ADOPTER/.claude/kit.config.json"
assert_eq deny "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"policy/authz.rego"}}' "$ADOPTER")" "MALFORMED config: config-only-gated path STILL BLOCKED (fail-open fixed)"

echo
echo "(F5) pre-commit fails closed on a malformed config (code commit blocked)"
# Keep a VALID declaration in place so the undeclared-check passes and the ONLY possible block source
# is the malformed-config check — otherwise this assertion is vacuous (it would stay green even if the
# malformed-config branch were reverted to fail-open). Verified by mutation.
printf '{"mode":"in-thread","sessionId":"%s","taskId":"accept","tier":"T2"}\n' "$SID" > "$DECL"
printf 'NOT JSON{' > "$ADOPTER/.claude/kit.config.json"
printf 'export const g=1;\n' > "$ADOPTER/src/g.mjs"; git -C "$ADOPTER" add src/g.mjs
if git -C "$ADOPTER" commit -q -m "malformed cfg code" -m "entry: none" 2>/dev/null; then bad "pre-commit malformed-config: commit should be BLOCKED (with a VALID declaration, only the malformed config can block)"; else ok "pre-commit malformed-config: code commit BLOCKED despite a valid declaration (isolates the malformed-config branch)"; fi
git -C "$ADOPTER" reset -q src/g.mjs 2>/dev/null; rm -f "$ADOPTER/src/g.mjs"

echo
echo "(F5) check-doc-size CLI discriminates (clean pass / over-cap FAIL / malformed FAIL)"
printf '%s\n' "$GOODCFG" > "$ADOPTER/.claude/kit.config.json"
(cd "$ADOPTER" && node scripts/check-doc-size.mjs >/dev/null 2>&1) && ok "check-doc-size: clean adopter tree -> exit 0" || bad "check-doc-size: clean tree should pass"
cp "$ADOPTER/core/WORKFLOW.md" "$WORK/WORKFLOW.bak"; head -c 25000 /dev/zero | tr '\0' 'x' >> "$ADOPTER/core/WORKFLOW.md"
if (cd "$ADOPTER" && node scripts/check-doc-size.mjs >/dev/null 2>&1); then bad "check-doc-size: over-cap core doc should FAIL"; else ok "check-doc-size: over-cap core doc -> exit 1 (discriminates)"; fi
cp "$WORK/WORKFLOW.bak" "$ADOPTER/core/WORKFLOW.md"
printf 'NOT JSON{' > "$ADOPTER/.claude/kit.config.json"
if (cd "$ADOPTER" && node scripts/check-doc-size.mjs >/dev/null 2>&1); then bad "check-doc-size: malformed config should FAIL"; else ok "check-doc-size: malformed config -> exit 1 (fail-closed)"; fi
printf '%s\n' "$GOODCFG" > "$ADOPTER/.claude/kit.config.json"

echo
echo "(F12 characterization — DEFERRED: hostile-evasion, out of stated threat model; revisit when hardened)"
# guard-cross-repo-writes uses a LEXICAL root check, so a symlinked in-repo dir pointing OUTSIDE is not
# caught. This asserts CURRENT (deferred) behavior so a future hardening flips it visibly.
mkdir -p "$OUTSIDE/target"; ln -s "$OUTSIDE/target" "$ADOPTER/escape"
if [ "$(guard_decision "$H_XREPO" '{"tool_input":{"file_path":"escape/x.md"}}' "$ADOPTER")" = "allow" ]; then
  ok "DEFERRED(documented): a symlinked in-repo dir escaping the repo is NOT caught by the lexical cross-repo guard"
else
  ok "cross-repo guard now catches the symlinked escape — hardening landed; update the F12 disposition"
fi
rm -f "$ADOPTER/escape"

echo
echo "(round-3) control files fail closed on symlink / unreadable; write-gate is a tripwire, commit is the floor"
printf '{"mode":"in-thread","sessionId":"%s","taskId":"accept","tier":"T2"}\n' "$SID" > "$DECL"
# symlinked kit.config.json -> fail-closed deny (dropped tokens would be a fail-open)
rm -f "$ADOPTER/.claude/kit.config.json"; printf '%s' "$GOODCFG" > "$WORK/realcfg.json"; ln -s "$WORK/realcfg.json" "$ADOPTER/.claude/kit.config.json"
assert_eq deny "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")" "symlinked kit.config.json -> code write BLOCKED (fail-closed)"
rm -f "$ADOPTER/.claude/kit.config.json"; printf '%s\n' "$GOODCFG" > "$ADOPTER/.claude/kit.config.json"
# config path that is a DIRECTORY (not a regular file) -> the !isFile branch -> fail-closed
rm -f "$ADOPTER/.claude/kit.config.json"; mkdir -p "$ADOPTER/.claude/kit.config.json"
assert_eq deny "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")" "kit.config.json is a DIRECTORY -> code write BLOCKED (!isFile fail-closed)"
rmdir "$ADOPTER/.claude/kit.config.json"; printf '%s\n' "$GOODCFG" > "$ADOPTER/.claude/kit.config.json"
# UNREADABLE config (chmod 000) -> fail-closed deny (EACCES must not read as absent)
chmod 000 "$ADOPTER/.claude/kit.config.json"
assert_eq deny "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")" "unreadable (chmod 000) config -> code write BLOCKED (EACCES != absent)"
chmod 644 "$ADOPTER/.claude/kit.config.json"
# symlinked DECLARATION -> fail-closed (a symlinked declaration must not authorize writes)
rm -f "$DECL"; printf '{"mode":"in-thread","sessionId":"%s","taskId":"accept","tier":"T2"}\n' "$SID" > "$WORK/realdecl.json"; ln -s "$WORK/realdecl.json" "$DECL"
assert_eq deny "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"src/x.mjs"}}' "$ADOPTER")" "symlinked declaration -> code write BLOCKED (malformed, fail-closed)"
rm -f "$DECL"
# the write-time gate is a tripwire (a root .rego is NOT recognized) but the commit FLOOR catches it
printf 'x\n' > "$ADOPTER/authz.rego"; git -C "$ADOPTER" add authz.rego
if git -C "$ADOPTER" commit -q -m "undeclared root rego" -m "entry: none" 2>/dev/null; then bad "commit floor: an undeclared root .rego commit should be BLOCKED"; else ok "commit floor: undeclared root .rego (missed by the write-tripwire) is BLOCKED at commit (every-lane floor)"; fi
git -C "$ADOPTER" reset -q authz.rego 2>/dev/null; rm -f "$ADOPTER/authz.rego"
# CHARACTERIZATION (tripwire scope, NOT a lane-route hole): isGatedPath() early-exits before the
# declaration is ever read, so on an UNGATED path the write guard permits regardless of what the
# declaration says — retired `lane` included, exactly as it already does for an undeclared or
# malformed one. This is the documented tripwire/floor split (PORTABILITY § Coverage), asserted here
# so a future hardening flips it visibly rather than silently.
printf '{"mode":"lane","sessionId":"%s","taskId":"accept","allowedFiles":["authz.rego"]}\n' "$SID" > "$DECL"
assert_eq allow "$(guard_decision "$H_LANE" '{"session_id":"'"$SID"'","tool_input":{"file_path":"authz.rego"}}' "$ADOPTER")" "DEFERRED(documented): on an UNGATED root path the write-tripwire never reads the declaration (a lane declaration is not refused there) — the commit floor above is the backstop"
rm -f "$DECL"

echo
echo "(worktree brief, v2.48.1) a PM in the primary clone dispatches a brief into a worktree another session holds"
H_RUNG="$ADOPTER/.claude/hooks/guard-brief-rung.mjs"
git -C "$ADOPTER" commit -q --allow-empty --no-verify -m "worktree base" && git -C "$ADOPTER" worktree add -q -b builder-lane "$WORK/builder-lane" || bad "could not create the Builder's worktree"
# The physical spelling: it is what the rung names as the brief's target.
LANE="$(cd "$WORK/builder-lane" && pwd -P)"
mkdir -p "$LANE/.claude"
printf '{"mode":"in-thread","sessionId":"builder-session","taskId":"builder-task","tier":"T2"}\n' > "$LANE/.claude/task-lane.json"
printf '{"mode":"in-thread","sessionId":"%s","taskId":"accept","tier":"T2"}\n' "$SID" > "$DECL"
rm -f "$ADOPTER/.claude/brief-rung.json"
pm_write() { printf '{"session_id":"%s","tool_name":"Write","tool_input":{"file_path":"%s"}}' "$SID" "$1"; }
BRIEF="$LANE/briefs/chip.md"
assert_eq deny  "$(guard_decision "$H_LANE" "$(pm_write "$LANE/.claude/brief-rung.json")" "$ADOPTER")" "lane guard: the PM may NOT write a sidecar inside the Builder's lane"
assert_eq deny  "$(guard_decision "$H_RUNG" "$(pm_write "$BRIEF")" "$ADOPTER")" "brief rung: with no sidecar of the PM's own, the brief is BLOCKED"
assert_eq allow "$(guard_decision "$H_LANE" "$(pm_write "$ADOPTER/.claude/brief-rung.json")" "$ADOPTER")" "lane guard: the PM writes its OWN sidecar"
assert_eq allow "$(guard_decision "$H_RUNG" "$(pm_write "$ADOPTER/.claude/brief-rung.json")" "$ADOPTER")" "brief rung: the PM writes its OWN sidecar"
printf '{"sessionId":"%s","target":"%s","nonce":"accept-pm-1","dispatch_kind":"build","task_id":"accept","checks":[{"command":"c","output":"o"}]}\n' "$SID" "$BRIEF" > "$ADOPTER/.claude/brief-rung.json"
lane_state() { find "$LANE/.claude" -type f -exec cksum {} + | LC_ALL=C sort | cksum; }
LANE_BEFORE="$(lane_state)"
assert_eq allow "$(guard_decision "$H_LANE" "$(pm_write "$BRIEF")" "$ADOPTER")" "lane guard: the brief itself is permitted"
assert_eq allow "$(guard_decision "$H_RUNG" "$(pm_write "$BRIEF")" "$ADOPTER")" "brief rung: the PM's own sidecar PERMITS the brief (absolute target)"
assert_eq "$LANE_BEFORE" "$(lane_state)" "the permitted brief left the Builder's .claude/ untouched (no ledger row, no nonce)"
assert_eq deny  "$(guard_decision "$H_RUNG" "$(pm_write "$BRIEF")" "$ADOPTER")" "brief rung: the same ritual does not dispatch twice"
rm -f "$ADOPTER/.claude/brief-rung.json" "$DECL"
git -C "$ADOPTER" worktree remove --force "$WORK/builder-lane"

echo
echo "(worktree brief, v2.48.1) the dispatcher path through ALL THREE registered write guards"
assert_eq "guard-cross-repo-writes guard-lane-authoring guard-brief-rung " \
  "$(node -e 'const s = require(process.argv[1]); for (const h of s.hooks.PreToolUse.find((g) => g.matcher.startsWith("Write|")).hooks) { const m = /\/(guard-[\w-]+)\.mjs/.exec(h.command); if (m) process.stdout.write(m[1] + " "); }' "$ADOPTER/.claude/settings.json")" \
  "these are every guard the adopter registers on a write"
git -C "$ADOPTER" worktree add -q -b under-lane "$WORK/dispatch-roots/under-lane" && git -C "$ADOPTER" worktree add -q -b far-lane "$WORK/dispatch-far/far-lane" || bad "could not create the destination worktrees"
UNDER_ROOT="$(cd "$WORK/dispatch-roots" && pwd -P)"; FAR_ROOT="$(cd "$WORK/dispatch-far" && pwd -P)"
UNDER_BRIEF="$UNDER_ROOT/under-lane/briefs/chip.md"; FAR_BRIEF="$FAR_ROOT/far-lane/briefs/chip.md"
# guard-cross-repo-writes reads the path alone and always allows the scratch roots. When the scratch
# directory sits under one, it is shown a stand-in outside every root; the other two judge the real file.
SEEN_ROOT="$FAR_ROOT"
if [ -n "$WORK_IN_SCRATCH" ]; then SEEN_ROOT="/kit-acceptance-outside-every-root"; fi
SEEN_BRIEF="$SEEN_ROOT/far-lane/briefs/chip.md"
cp "$ADOPTER/.claude/kit.config.json" "$WORK/kit.config.before-dispatch"
declare_roots() { node -e 'const fs = require("fs"); const [file, ...roots] = process.argv.slice(1); fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), worktreeRoots: roots }) + "\n");' "$ADOPTER/.claude/kit.config.json" "$@"; }
declare_roots "$UNDER_ROOT"
printf '{"mode":"in-thread","sessionId":"%s","taskId":"accept","tier":"T2"}\n' "$SID" > "$DECL"
pm_sidecar() { printf '{"sessionId":"%s","target":"%s","nonce":"%s","dispatch_kind":"build","task_id":"accept","checks":[{"command":"c","output":"o"}]}\n' "$SID" "$1" "$2" > "$ADOPTER/.claude/brief-rung.json"; }
# "<cross-repo> <lane> <rung>" for one Write. $2 is the path the cross-repo guard is shown.
three() { echo "$(guard_decision "$H_XREPO" "$(pm_write "${2:-$1}")" "$ADOPTER") $(guard_decision "$H_LANE" "$(pm_write "$1")" "$ADOPTER") $(guard_decision "$H_RUNG" "$(pm_write "$1")" "$ADOPTER")"; }
OWN="$ADOPTER/.claude/brief-rung.json"
pm_sidecar "$UNDER_BRIEF" accept-under-1
assert_eq "allow allow allow" "$(three "$OWN")" "under a declared root: all three pass the PM's own sidecar"
assert_eq "allow allow allow" "$(three "$UNDER_BRIEF")" "under a declared root: all three pass the brief"
pm_sidecar "$FAR_BRIEF" accept-far-1
assert_eq "allow allow allow" "$(three "$OWN")" "outside every root: all three still pass the PM's own sidecar"
assert_eq "deny allow allow" "$(three "$FAR_BRIEF" "$SEEN_BRIEF")" "outside every root: guard-cross-repo-writes alone BLOCKS the brief"
if guard_output "$H_XREPO" "$(pm_write "$SEEN_BRIEF")" "$ADOPTER" | grep -qF 'declare the root in `.claude/kit.config.json` `worktreeRoots` (`init --worktree-roots <abs>`) when it is a worktree of THIS repo'; then ok "its message names the cure: declare the root in worktreeRoots"; else bad "the cross-repo deny must name the worktreeRoots cure"; fi
declare_roots "$UNDER_ROOT" "$SEEN_ROOT"
pm_sidecar "$FAR_BRIEF" accept-far-2
assert_eq "allow allow allow" "$(three "$FAR_BRIEF" "$SEEN_BRIEF")" "the cure followed (root declared): all three pass the same brief"
cp "$WORK/kit.config.before-dispatch" "$ADOPTER/.claude/kit.config.json"
rm -f "$ADOPTER/.claude/brief-rung.json" "$DECL"
git -C "$ADOPTER" worktree remove --force "$WORK/dispatch-roots/under-lane"
git -C "$ADOPTER" worktree remove --force "$WORK/dispatch-far/far-lane"

echo
if [ "$FAILURES" -eq 0 ]; then
  printf '\033[32mACCEPTANCE PASSED\033[0m — every control observed BOTH permitting and blocking.\n'
  exit 0
else
  printf '\033[31mACCEPTANCE FAILED\033[0m — %s assertion(s) did not hold.\n' "$FAILURES"
  exit 1
fi
