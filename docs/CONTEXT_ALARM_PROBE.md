# Context alarm — probe receipt (v2.52.0)

**Question.** Why were Josh's desktop threads auto-compacted (one nine times) while the context-pressure sensor's 50% / 70% alarm never spoke?
**Evidence.** The `compact_boundary` records the desktop app writes into `~/.claude/projects/*/*.jsonl`. Numbers only; no transcript text is read into the kit. Rerun: `node scripts/probe-compactions.mjs` (read-only, a few seconds). Mutation proofs of the sensor: `node scripts/mutate-context-alarm.mjs`.

**Measured 2026-12-10, 1,042 transcripts, Claude Code 2.1.312 desktop app.**

| fact | number |
|---|---|
| `compact_boundary` records | 354: 352 auto, 2 manual |
| auto compactions after 60+ idle minutes since the previous main-session assistant record | 334 (95%) |
| auto compactions after under 30 idle minutes | 16: all at 938k tokens or more except three on `claude-opus-4-6` (a 200k-window model) at 168k-175k |
| lowest `preTokens` of an auto compaction, per model | `claude-opus-5-5` 200,493 · `claude-sonnet-5-5` 201,674 · `claude-fable-5-2` 208,202 |
| resumes after 60+ idle minutes with 200k+ of prior context | 1,457, of which 332 (23%) compacted |
| the same, by month (resumes, compacted) | Jun 10, 0 · Jul 150, 1 · Aug 142, 2 · Sep 138, 1 · Oct 420, 44 · Nov 396, 209 · Dec 201, 75 |
| the same, by idle length 60-90 min / 90-120 / 2-4 h / 4-12 h / 12 h+ | 22% / 27% / 19% / 26% / 20% |
| the same, by prior size 200-250k / 250-300k / 300-400k / 400-600k / 600k+ | 38% / 29% / 23% / 19% / 10% |
| resumes after 60+ idle minutes with under 200k prior | 527, of which 3 compacted (all just under 200k) |
| the sensor's measure vs the app's `preTokens` (input + cache_creation + cache_read of the last main assistant record before the boundary) | 353 boundaries: median 0.27% apart, p90 0.75%, p99 4.66% (the max, 89%, is one outlier, not examined) |
| a SessionStart hook output record after a compaction | 94 of 94 compactions in transcripts that carry such a hook |

**Reads as.**
- An idle gap of 60 minutes or more AND a context of about 200k tokens or more is NECESSARY for the app's early compaction (332 of 334 idle compactions), but NOT sufficient, and not stable over time: the rate was about 1% in Jul-Sep and 40-50% in Nov-Dec. Within the band, idle length does not predict it, and a larger prior context compacted LESS often (38% at 200-250k down to 10% at 600k+), so more fill does not raise the odds.
- Fill alone compacts only near the window's edge (938k or more).
- The old percent lines (500k / 700k of a 1M window) sit far above the real compaction point, so they almost never spoke first. The old once-per-session state then silenced them for every later regrowth.
- So the sensor now has absolute lines at 150k (warn) and 180k (hard stop), 10% under the lowest measured compaction, and resets its levels at each compaction.

**Not proven.** Whether a UserPromptSubmit hook runs before or after an idle-triggered compaction on resume (so no resume-time notice is built). `PreCompact` has no receipt (no transcript carries one). That a SessionStart hook fires only after a compaction (it was seen after every compaction, not isolated from other resumes). Why the rate moved between months (an app change is the likely cause, not observed).
**Does not prove.** That the app's rule is stable: a later app version may move the trigger, which is why the absolute lines carry env overrides.
