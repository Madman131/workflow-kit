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
| resumes after 60+ idle minutes with 200k+ of prior context | 1,457, of which 332 (23%) had a `compact_boundary` of either trigger before the next assistant record (a different cohort and counter from the 334 above) |
| the same, by month (resumes, compacted) | Jun 10, 0 · Jul 150, 1 · Aug 142, 2 · Sep 138, 1 · Oct 420, 44 · Nov 396, 209 · Dec 201, 75 |
| the same, by idle length 60-90 min / 90-120 / 2-4 h / 4-12 h / 12 h+ | 22% / 27% / 19% / 26% / 20% |
| the same, by prior size 200-250k / 250-300k / 300-400k / 400-600k / 600k+ | 38% / 29% / 23% / 19% / 10% |
| resumes after 60+ idle minutes with under 200k prior | 527, of which 3 compacted (all just under 200k) |
| the sensor's measure vs the app's `preTokens`, SIGNED (shortfall = (preTokens - sensor) / preTokens; positive means the sensor read LOWER; the sensor measures input + cache_creation + cache_read of the newest main assistant record that is not a zero-usage `<synthetic>` one) | all 353 boundaries: median 0.27%, p90 0.75%, p99 4.66%, max 89.49%. Auto compactions below 400k (the cohort the 150k line must beat): 230, median 0.30%, p90 0.79%, max 4.66%, and the sensor was never higher than the app. None of the 230 reads under 180k when the app compacted at 200k or more |
| a SessionStart hook-output attachment record within 60 lines after a compaction | 94 of 94 compactions in transcripts that carry such a hook (printed by the script, which parses the record) |
| the window-edge class: compactions at 900k or more | 17; the sensor reads LOWER by a median 0.44% and by up to 89.49% (NOTE: the largest gaps are all at 938k or more; the records between the last assistant record and the boundary were user records, so a large user or tool-result block is the INFERRED cause, not measured; they are not near 200k and do not move the 180k line) |

**Reads as.**
- Of the 352 auto compactions, 334 followed 60 or more idle minutes, and none was seen below 200,493 tokens on a 1M-window model; of 1,457 resumes after such a gap with 200k or more of prior context, 23% compacted, so the pair is not sufficient, and the rate is not stable over time: the rate was about 1% in Jul-Sep and 40-50% in Nov-Dec. Within the band, idle length does not predict it, and a larger prior context compacted LESS often (38% at 200-250k down to 10% at 600k+), so more fill does not raise the odds.
- Fill alone compacts only near the window's edge (938k or more).
- The old percent lines (500k / 700k of a 1M window) sit far above the real compaction point, so by their thresholds they could rarely speak first (inferred from the thresholds, not measured from the old alarm's output). The old once-per-session state then silenced them for every later regrowth.
- So the sensor now has an absolute line at 150k, 25% under the lowest measured compaction, and resets its levels at each compaction.
- v2.54.0: the 180k hard stop is gone. It told busy threads to stop at 18% of a 1M window, and 334 of 352 compactions followed an idle hour, so stopping a busy thread makes the risk. The 150k line now only tells a thread to save or refresh its digest and keep working.

**How far the probe reaches.** The probe replays the measure over the WHOLE transcript and carries the previous assistant record across boundaries; the hook reads a 4 MiB tail and ignores records before the newest boundary. So the probe supports the threshold choice (the worst shortfall below 400k, 4.66%, still leaves about 191k measured when the app counts 200,493, above the 150k line) but is an approximation of the hook's own measure, not a replay of it; consecutive boundaries or a large amount of trailing output can give the probe a sample where the hook would see none. That is why the banner says the app CAN auto-compact large threads after an hour idle: the rate is not stable.
**Definitions.** A "resume" is a gap between two consecutive main-session (non-sidechain) assistant records, so an idle gap is assistant-to-assistant and a manual `/compact` boundary counts like an auto one in the month, idle and size tables (2 of the 354 boundaries are manual). The sensor's measure skips zero-usage `<synthetic>` records; 1 of the 353 boundaries has one before it.
**Not proven.** At Stop the sensor measures the transcript, but whether the desktop has written the final assistant record when Stop runs is unproven, so the Stop measure is best effort (the next event catches up). Whether a UserPromptSubmit hook runs before or after an idle-triggered compaction on resume (so no resume-time notice is built). `PreCompact` has no receipt (no transcript carries one). That a SessionStart hook fires only after a compaction (it was seen after every compaction, not isolated from other resumes). Why the rate moved between months (an app change is the likely cause, not observed).
**Does not prove.** That the app's rule is stable: a later app version may move the trigger, which is why the absolute lines carry env overrides.
