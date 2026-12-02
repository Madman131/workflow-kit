# Claude seat effort — probe receipt (v2.51.0)

**Question.** Is a Claude review seat's effort honoured, whether set in its agent file (`effort:`) or by the Agent tool's `effort` parameter?
**Why not ask the seat.** A seat cannot read its own effort. LPB gate records show seats passed `opus`/`high` that called themselves "low (15)" or "not shown", so a self-report is not evidence.
**Evidence.** The harness's own API request, read from outside the seat: `claude -p` pointed at a local mock of the Messages API (`ANTHROPIC_BASE_URL`, a dummy key, the Messages API is redirected to loopback with a dummy key; the script does not block other outgoing connections) logs the seat's request body. The effort is `output_config.effort`. Kit-only (it reads the kit's `agents/`). Rerun: `node scripts/probe-seat-effort.mjs` (no tokens, about 20 s).

**Measured 2026-12-02, Claude Code 2.1.312, main session `--effort medium`:**

| case | seat model | requested effort |
|---|---|---|
| `agents/cold-reviewer.md` as shipped (`effort: high`) | `claude-opus-5-5` | high |
| `agents/frontier-consult.md` as shipped (`effort: xhigh`) | `claude-fable-5-2` | xhigh |
| cold-reviewer file + Agent tool `effort: low` | `claude-opus-5-5` | low (the parameter wins) |
| a seat file with no `effort:`, spawned at `low` and again at `high` | `claude-sonnet-5-5` | low and high (INHERITED from the spawning session) |

Also measured in the build run: `effort: low`, `high` and `xhigh` in frontmatter each reached the request unchanged on `sonnet`, `opus` and `claude-fable-5-2`; the Agent parameter overrode a file's `low` with `high` and a file's `high` with `low`.

**Reads as:** the harness honours both settings, the parameter beats the file, and a seat with neither runs at the spawning session's effort, never at a model default. So an unpinned seat's effort depends on who spawned it.

**Does not prove:** that the API serves the requested effort (only the request is observable from outside); or that a host other than the CLI (the desktop app, the Agent SDK, `-p` flags other than these) sends the same request. For those, log "requested, host not probed". `thinking` is `adaptive` in every case and carries no level of its own.
