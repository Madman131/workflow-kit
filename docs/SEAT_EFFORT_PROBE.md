# Claude seat effort — probe receipt (v2.51.0)

**Question.** Is a Claude review seat's effort honoured, whether set in its agent file (`effort:`) or by the Agent tool's `effort` parameter?
**Why not ask the seat.** A seat cannot read its own effort. LPB gate records show seats passed `opus`/`high` that called themselves "low (15)" or "not shown", so a self-report is not evidence.
**Evidence.** The harness's own API request, read from outside the seat: `claude -p` pointed at a local mock of the Messages API (`ANTHROPIC_BASE_URL`, a dummy key, the Messages API is redirected to loopback with a dummy key; the script does not block other outgoing connections) logs the seat's request body. The effort is `output_config.effort`. Kit-only (it reads the kit's `agents/`). Rerun: `node scripts/probe-seat-effort.mjs` (no tokens, about 20 s).

**Measured 2026-12-02, Claude Code 2.1.312; the spawning session's `--effort` is `medium` in the first three rows and as stated in the last two:**

| case | seat model | requested effort |
|---|---|---|
| `agents/cold-reviewer.md` as shipped (`effort: high`) | `claude-opus-5-5` | high |
| `agents/frontier-consult.md` as shipped (`effort: xhigh`) | `claude-fable-5-2` | xhigh |
| cold-reviewer file + Agent tool `effort: low` | `claude-opus-5-5` | low (the parameter wins) |
| a seat file with no `effort:`, spawned by `claude -p --effort low`, then `--effort high` | `claude-sonnet-5-5` | low, then high (INHERITED from the spawning session) |

Also measured in the build run: `effort: low`, `high` and `xhigh` in frontmatter each reached the request unchanged on `sonnet`, `opus` and `claude-fable-5-2`; the Agent parameter overrode a file's `low` with `high` and a file's `high` with `low`.

**The CLI flag.** The probe records only the SEAT's request, not the spawning session's. What it proves about `--effort`: an unpinned seat spawned by a `claude -p --effort low` / `--effort high` session requests low / high, so `--effort` sets the session's effort (proven through inheritance, CLI only). A gate that launches a Claude reviewer with `--effort` records `via CLI --effort flag`.

**Reads as:** the harness honours both settings, the parameter beats the file, and a seat with neither runs at the spawning session's effort, never at a model default. So an unpinned seat's effort depends on who spawned it.

**Not proven / follow-up (banked):** the probe matches a seat's request by a text marker and does not check the seat's model against the file's `model:`.

**Does not prove:** that the API serves the requested effort (only the request is observable from outside); or that a host other than the CLI (the desktop app, the Agent SDK, `-p` flags other than these) sends the same request. For those, log "requested, host not probed". `thinking` is `adaptive` in every case and carries no level of its own.
