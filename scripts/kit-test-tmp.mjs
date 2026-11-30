#!/usr/bin/env node
// scripts/kit-test-tmp.mjs — run a command inside its own temp directory, then delete that directory.
//
//   node scripts/kit-test-tmp.mjs -- <command> [args…]
//
// WHY THIS EXISTS: test runs leave temp directories behind and the OS removes them days later. One
// wrapper line per repo covers every writer that honours TMPDIR (node, Python, Ruby, child
// processes, a crashed test) with no per-file helper. It does NOT cover a writer that ignores
// TMPDIR (macOS `mktemp` without a path template) — scripts/check-temp-paths.mjs reports those.
//
// WHAT IT DOES: makes ONE directory `kt-XXXXXX` under the INHERITED TMPDIR (short: macOS caps a unix
// socket path at 104 bytes), exports TMPDIR, TMP and TEMP to the child in the same spelling, runs
// the command, reports what was left in the directory, and deletes it.
//
// THE WORST FAILURE IS A RED RUN READ AS GREEN, so:
//   child exit code N      ⇒ exit N
//   child died by signal S ⇒ the wrapper dies by S too; where node survives S, it exits 128+S
//   command not found      ⇒ 127; any other spawn failure ⇒ 126; usage error ⇒ 2
//   anything else          ⇒ non-zero (the exit code starts at 1 and only the child's result clears it)
// A cleanup or report failure never changes the child's status: it prints a warning.
//
// SIGNALS: SIGINT, SIGTERM and SIGHUP are forwarded to the child. The wrapper never sends SIGKILL
// to the child and never exits before the child does, so a child that ignores a signal keeps the
// wrapper alive. After the child has died by a fatal signal (SIGKILL included) the wrapper raises
// that same signal on ITSELF, so its caller sees what happened.
//
// DELETION: every delete goes through removeRunDir(), which refuses unless the path is a real
// directory (not a link), named kt-XXXXXX, directly inside the temp root, and carrying the marker
// file whose token matches. It never deletes the temp root. If TMPDIR is unset, empty, relative,
// missing, not a directory or not readable and writable, the command runs UNWRAPPED and this tool
// creates and deletes NOTHING.
//
// A KILLED WRAPPER (SIGKILL, power loss) leaves its directory. The next run in the same temp root
// removes it only when its marker is this tool's, it is yours, it records BOTH pids, and both are
// dead. A marker with NO child pid is never swept: the wrapper may have died after spawning the child
// and before recording it, so the child is unknown, not dead. Such a directory stays until the OS
// removes it. Limit: a detached grandchild that outlives both recorded pids is not seen.

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  accessSync, chmodSync, constants, existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync, writeSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const TOOL = "kit-test-tmp";
export const MARKER = ".kit-test-tmp.json";
export const RUN_DIR_RE = /^kt-[A-Za-z0-9]{6}$/;
const MARKER_NEXT = `${MARKER}.next`;
const MARKER_MAX_BYTES = 64 * 1024;
const FORWARDED = ["SIGINT", "SIGTERM", "SIGHUP"];
const TOP_PREFIXES = 10;

function say(text) {
  try { writeSync(2, `${TOOL}: ${text}\n`); } catch { /* a closed stderr must not change the status */ }
}

// The temp root is the INHERITED TMPDIR and nothing else: no fallback to os.tmpdir() or a literal
// path, because the root decides what may later be deleted.
export function resolveTempRoot(env = process.env) {
  const root = env.TMPDIR;
  if (typeof root !== "string" || !root) return { ok: false, why: "TMPDIR is unset or empty" };
  if (!path.isAbsolute(root)) return { ok: false, why: `TMPDIR is relative (${root})` };
  let st;
  try { st = statSync(root); } catch (e) { return { ok: false, why: `TMPDIR cannot be read (${root}: ${e.code})` }; }
  if (!st.isDirectory()) return { ok: false, why: `TMPDIR is not a directory (${root})` };
  try { accessSync(root, constants.R_OK | constants.W_OK | constants.X_OK); }
  catch (e) { return { ok: false, why: `TMPDIR is not readable and writable (${root}: ${e.code})` }; }
  return { ok: true, root };
}

// A marker that is not a regular, parseable file of this tool is NO marker.
export function readMarker(dir) {
  try {
    const file = `${dir}/${MARKER}`;
    const st = lstatSync(file);
    if (!st.isFile() || st.size > MARKER_MAX_BYTES) return null;
    const value = JSON.parse(readFileSync(file, "utf8"));
    return value && typeof value === "object" && value.tool === TOOL ? value : null;
  } catch {
    return null;
  }
}

// Give the owner back rwx on DIRECTORIES under `dir`, so a test that left a read-only directory does
// not leave residue. lstat only: a symlink is never followed and never chmodded.
function restoreDirModes(dir) {
  let st;
  try { st = lstatSync(dir); } catch { return; }
  if (!st.isDirectory()) return;
  try { if ((st.mode & 0o700) !== 0o700) chmodSync(dir, (st.mode & 0o7777) | 0o700); } catch { /* the retry reports it */ }
  let names;
  try { names = readdirSync(dir); } catch { return; }
  for (const name of names) restoreDirModes(`${dir}/${name}`);
}

// THE ONE DELETION. `expect` is what was recorded earlier about this directory: dev and ino of the
// directory and the marker token. Every check must pass; any failure leaves the directory in place.
export function removeRunDir(target, { root, expect } = {}) {
  const keep = (why) => ({ removed: false, why });
  if (typeof root !== "string" || !root || !path.isAbsolute(root)) return keep("no usable temp root");
  if (typeof target !== "string" || !target || !path.isAbsolute(target)) return keep("no usable target path");
  if (!expect || typeof expect.token !== "string" || !expect.token) return keep("nothing was recorded about this directory");
  const bare = target.replace(/(?<=.)\/+$/, "");   // a trailing slash would make lstat follow a link
  let st;
  try { st = lstatSync(bare); } catch (e) { return keep(`cannot stat it (${e.code})`); }
  if (st.isSymbolicLink()) return keep("it is a symlink");
  if (!st.isDirectory()) return keep("it is not a directory");
  if (st.dev !== expect.dev || st.ino !== expect.ino) return keep("it is not the directory that was recorded (device or inode differs)");
  let real, realRoot;
  try { real = realpathSync(bare); realRoot = realpathSync(root); } catch (e) { return keep(`cannot resolve it (${e.code})`); }
  if (real === realRoot) return keep("it is the temp root itself");
  if (path.dirname(real) !== realRoot) return keep("it is not a direct child of the temp root");
  const name = path.basename(bare);
  if (!RUN_DIR_RE.test(name) || path.basename(real) !== name) return keep("its name is not kt-XXXXXX");
  // The identity above is proven, so restoring the run dir's own mode is safe, and without it a
  // child that made its TMPDIR unreadable would hide the marker.
  try { if ((st.mode & 0o700) !== 0o700) chmodSync(real, (st.mode & 0o7777) | 0o700); } catch { /* the marker read decides */ }
  const marker = readMarker(real);
  if (!marker) return keep("its marker is missing or not a regular marker file of this tool");
  if (marker.token !== expect.token || marker.dir !== name) return keep("its marker does not match what was recorded");
  const remove = () => rmSync(real, { recursive: true, force: true });
  try {
    remove();
  } catch (first) {
    // node reports a read-only directory below the target as ENOTEMPTY, not only EACCES or EPERM.
    if (!["EACCES", "EPERM", "ENOTEMPTY"].includes(first.code)) return keep(`delete failed (${first.code})`);
    restoreDirModes(real);
    try { remove(); } catch (second) { return keep(`delete failed after restoring directory modes (${second.code})`); }
  }
  return { removed: true };
}

// kill(pid, 0) sends nothing. Only ESRCH proves a pid is gone; EPERM means it is alive and foreign.
export function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code !== "ESRCH"; }
}
const isPid = (value) => Number.isSafeInteger(value) && value > 0;

// Remove run directories whose wrapper AND recorded child are both gone. Anything short of that
// proof, including a kt- directory with no marker or no recorded child, is left alone.
export function sweepStale(root, { alive = pidAlive } = {}) {
  const swept = [], warnings = [];
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  if (uid === null) return { swept, warnings };
  let names;
  try { names = readdirSync(root); } catch (e) { return { swept, warnings: [`stale sweep skipped (${e.code})`] }; }
  for (const name of names) {
    if (!RUN_DIR_RE.test(name)) continue;
    const dir = `${root.replace(/\/+$/, "")}/${name}`;
    let st;
    try { st = lstatSync(dir); } catch { continue; }
    if (!st.isDirectory() || st.uid !== uid) continue;
    const marker = readMarker(dir);
    if (!marker || marker.dir !== name || typeof marker.token !== "string" || !marker.token) continue;
    // No recorded child (null) is an UNKNOWN child, never a dead one.
    if (!isPid(marker.wrapperPid) || !isPid(marker.childPid)) continue;
    if (alive(marker.wrapperPid) || alive(marker.childPid)) continue;
    const result = removeRunDir(dir, { root, expect: { dev: st.dev, ino: st.ino, token: marker.token } });
    if (result.removed) swept.push(name);
    else warnings.push(`stale ${dir} left in place: ${result.why}`);
  }
  return { swept, warnings };
}

// Group leftover names by prefix, dropping a trailing random suffix. Information only.
export function groupLeftovers(names) {
  const counts = new Map();
  for (const name of names) {
    const prefix = name.replace(/[-._][A-Za-z0-9]{6,}$/, "") || name;
    counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function repoOf(start) {
  for (let dir = start; ; dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, ".git"))) return dir;
    if (path.dirname(dir) === dir) return start;
  }
}

function writeMarker(runDir, value) {
  // Write beside, then rename over: a rename replaces a link rather than writing through it, and a
  // concurrent sweep never reads half a marker.
  const next = `${runDir}/${MARKER_NEXT}`;
  writeFileSync(next, `${JSON.stringify(value)}\n`, { flag: "wx", mode: 0o600 });
  renameSync(next, `${runDir}/${MARKER}`);
}

// Create the run directory. Returns null (and has removed anything it made) when it cannot.
function createRunDir(root) {
  let dir = null;
  try {
    // String concatenation, not path.join: the child must get the inherited SPELLING (realpath would
    // add bytes toward the socket cap, and join would collapse a ".." that follows a link).
    dir = mkdtempSync(`${root.replace(/\/+$/, "")}/kt-`);
    const st = lstatSync(dir);
    const marker = {
      tool: TOOL, dir: path.basename(dir), wrapperPid: process.pid, childPid: null,
      token: randomBytes(16).toString("hex"), repo: repoOf(process.cwd()), startedAt: new Date().toISOString(),
    };
    writeMarker(dir, marker);
    return { dir, root, marker, expect: { dev: st.dev, ino: st.ino, token: marker.token } };
  } catch (e) {
    say(`WARNING could not prepare a run directory (${e.code ?? e.message})`);
    if (dir) {
      // rmdir only removes an EMPTY directory, so nothing else can go with it.
      try { rmSync(`${dir}/${MARKER_NEXT}`, { force: true }); rmSync(`${dir}/${MARKER}`, { force: true }); rmdirSync(dir); }
      catch { say(`WARNING ${dir} was left in place`); }
    }
    return null;
  }
}

function cleanUp(run, sweptCount) {
  let names = null;
  try { names = readdirSync(run.dir).filter((n) => n !== MARKER && n !== MARKER_NEXT); } catch { /* removeRunDir reports why */ }
  if (names) {
    const groups = groupLeftovers(names);
    const shown = groups.slice(0, TOP_PREFIXES).map(([prefix, n]) => `${prefix} x${n}`).join(", ");
    const rest = groups.length > TOP_PREFIXES ? `, and ${groups.length - TOP_PREFIXES} more prefixes` : "";
    say(`${names.length} leftover entries in this run's temp directory${names.length ? ` (${shown}${rest})` : ""}; ${sweptCount} stale run directories swept`);
  }
  const result = removeRunDir(run.dir, { root: run.root, expect: run.expect });
  if (!result.removed && existsSync(run.dir)) say(`WARNING ${run.dir} was left in place: ${result.why}`);
}

export function main(argv = process.argv.slice(2)) {
  process.exitCode = 1;   // only the child's own result replaces this
  process.stderr.on("error", () => {});
  if (argv[0] !== "--" || argv.length < 2) {
    say("usage: node scripts/kit-test-tmp.mjs -- <command> [args…]");
    process.exitCode = 2;
    return;
  }
  const [command, ...args] = argv.slice(1);

  // Handlers go in BEFORE anything is created, so a signal can never end this process while its
  // directory and child have no owner. A signal arriving during the synchronous setup below is
  // delivered after the child exists, and is forwarded then.
  let child = null;
  const handlers = new Map(FORWARDED.map((signal) => [signal, () => { if (child) child.kill(signal); }]));
  for (const [signal, handler] of handlers) process.on(signal, handler);

  let run = null, sweptCount = 0;
  const temp = resolveTempRoot(process.env);
  if (temp.ok) {
    try {
      const sweep = sweepStale(temp.root);
      sweptCount = sweep.swept.length;
      for (const w of sweep.warnings) say(`WARNING ${w}`);
    } catch (e) {
      say(`WARNING stale sweep failed (${e.code ?? e.message})`);
    }
    run = createRunDir(temp.root);
  }
  if (!run) say(`running UNWRAPPED${temp.ok ? "" : `: ${temp.why}`}; this run creates and deletes nothing`);

  const env = { ...process.env };
  if (run) {
    const spelled = temp.root.endsWith("/") ? `${run.dir}/` : run.dir;
    env.TMPDIR = spelled; env.TMP = spelled; env.TEMP = spelled;
  }

  let done = false;
  const finish = (code, signal) => {
    if (done) return;
    done = true;
    if (run) {
      try { cleanUp(run, sweptCount); } catch (e) { say(`WARNING cleanup failed (${e.code ?? e.message}); ${run.dir} may be left`); }
    }
    if (!signal) { process.exitCode = Number.isInteger(code) ? code : 1; return; }
    const number = os.constants.signals[signal] ?? 0;
    process.exitCode = 128 + number;   // FIRST: whatever happens next, this can never end as 0
    for (const [name, handler] of handlers) process.removeListener(name, handler);
    // SIGUSR1 is node's "open the inspector" signal: raising it would open a debug port.
    if (signal !== "SIGUSR1") {
      try { process.kill(process.pid, signal); } catch { /* the exit code above stands */ }
    }
    // node survives some signals (SIGPIPE, SIGXFSZ). The timer keeps the loop alive long enough for
    // a fatal one to land, then ends with 128+S.
    setTimeout(() => process.exit(128 + number), 250);
  };
  const spawnFailed = (error) => {
    say(`cannot run ${command}: ${error.code ?? error.message}`);
    finish(error.code === "ENOENT" ? 127 : 126, null);
  };

  try {
    // Same process group (not detached): a terminal's Ctrl-C reaches the whole tree as before.
    child = spawn(command, args, { stdio: "inherit", env });
  } catch (error) {
    spawnFailed(error);
    return;
  }
  child.on("exit", (code, signal) => finish(code, signal));
  child.on("error", (error) => {
    if (child.pid === undefined) spawnFailed(error);
    else say(`WARNING child process error (${error.code ?? error.message})`);
  });
  if (run && isPid(child.pid)) {
    try { writeMarker(run.dir, { ...run.marker, childPid: child.pid }); }
    catch (e) { say(`WARNING could not record the child pid in the marker (${e.code ?? e.message})`); }
  }
}

// realpath on both sides: a symlinked invocation path must not silently skip main() and exit 0.
const isMain = () => {
  if (!process.argv[1]) return false;
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (isMain()) main();
