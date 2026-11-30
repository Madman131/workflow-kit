// v2.48.0 (a): scripts/kit-test-tmp.mjs. The worst failure is a RED run read as GREEN, so the status
// is pinned for every way a child can end; the second worst is deleting something it did not make,
// so the one deletion guard is pinned check by check. Every wrapper run here gets its OWN fixture
// temp root, so nothing outside that root can be touched.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MARKER, RUN_DIR_RE, groupLeftovers, removeRunDir, resolveTempRoot, sweepStale } from "../scripts/kit-test-tmp.mjs";

const KIT = fileURLToPath(new URL("..", import.meta.url));
const WRAPPER = path.join(KIT, "scripts", "kit-test-tmp.mjs");
const NODE = process.execPath;
const isRoot = typeof process.getuid === "function" && process.getuid() === 0;

function fixture() {
  const base = mkdtempSync(path.join(os.tmpdir(), "ktt-"));
  const root = path.join(base, "root");
  mkdirSync(root);
  return { base, root, cleanup: () => rmSync(base, { recursive: true, force: true }) };
}
const envWith = (tmpdir) => {
  const env = { ...process.env, TMPDIR: tmpdir, TMP: "was-tmp", TEMP: "was-temp" };
  if (tmpdir === undefined) delete env.TMPDIR;
  return env;
};
const wrap = (tmpdir, command, opts = {}) => spawnSync(NODE, [WRAPPER, "--", ...command], { encoding: "utf8", env: envWith(tmpdir), cwd: opts.cwd, timeout: 60_000 });
const nodeChild = (code) => [NODE, "-e", code];
const sh = (script) => ["/bin/sh", "-c", script];
const runDirs = (root) => readdirSync(root).filter((n) => RUN_DIR_RE.test(n));

async function until(predicate, label, ms = 20_000) {
  const end = Date.now() + ms;
  while (!predicate()) {
    assert.ok(Date.now() < end, `timed out waiting for ${label}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}
function start(tmpdir, command) {
  const child = spawn(NODE, [WRAPPER, "--", ...command], { env: envWith(tmpdir), stdio: ["ignore", "pipe", "pipe"] });
  let out = "", err = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { err += d; });
  const ended = new Promise((resolve) => child.on("close", (code, signal) => resolve({ code, signal, out, err })));
  return { child, ended, out: () => out };
}

test("the child's exit code is the wrapper's exit code: green stays green, every red stays red", () => {
  const F = fixture();
  try {
    for (const code of [0, 1, 2, 3, 97, 126, 127, 130, 255]) {
      const r = wrap(F.root, nodeChild(`process.exit(${code})`));
      assert.deepEqual([r.status, r.signal], [code, null], `exit ${code}: ${r.stderr}`);
      assert.deepEqual(readdirSync(F.root), [], `cleaned up after exit ${code}`);
    }
    const thrown = wrap(F.root, nodeChild("throw new Error('boom')"));
    assert.equal(thrown.status, 1);
    assert.match(thrown.stderr, /boom/, "the child's output is inherited");
  } finally { F.cleanup(); }
});

test("a child killed by a signal ends the wrapper by that signal; where node survives it, 128+signal, never 0", () => {
  const F = fixture();
  try {
    for (const name of ["TERM", "INT", "HUP", "KILL", "ABRT", "USR2", "ALRM", "QUIT"]) {
      const r = wrap(F.root, sh(`kill -${name} $$; sleep 5`));
      assert.deepEqual([r.status, r.signal], [null, `SIG${name}`], `SIG${name}: ${r.stderr}`);
      assert.deepEqual(readdirSync(F.root), [], `cleaned up after SIG${name}`);
    }
    // node ignores these (or, for USR1, would open its inspector), so the wrapper cannot die by them.
    for (const name of ["PIPE", "XFSZ", "USR1"]) {
      const r = wrap(F.root, sh(`kill -${name} $$; sleep 5`));
      assert.deepEqual([r.status, r.signal], [128 + os.constants.signals[`SIG${name}`], null], `SIG${name}: ${r.stderr}`);
      assert.doesNotMatch(r.stderr, /Debugger listening/);
      assert.deepEqual(readdirSync(F.root), []);
    }
  } finally { F.cleanup(); }
});

test("a command that cannot start: not found is 127, not executable is 126, bad usage is 2", () => {
  const F = fixture();
  try {
    const missing = wrap(F.root, [path.join(F.base, "no-such-command")]);
    assert.equal(missing.status, 127, missing.stderr);
    const plain = path.join(F.base, "not-executable");
    writeFileSync(plain, "#!/bin/sh\n", { mode: 0o644 });
    assert.equal(wrap(F.root, [plain]).status, 126);
    assert.deepEqual(readdirSync(F.root), []);
    for (const argv of [[], ["--"], ["true"], ["-x", "--", "true"]]) {
      const r = spawnSync(NODE, [WRAPPER, ...argv], { encoding: "utf8", env: envWith(F.root) });
      assert.equal(r.status, 2, JSON.stringify(argv));
      assert.match(r.stderr, /usage:/);
    }
    assert.deepEqual(readdirSync(F.root), [], "a usage error creates nothing");
  } finally { F.cleanup(); }
});

test("run through a symlinked path the wrapper still runs: it can never silently exit 0", () => {
  const F = fixture();
  try {
    const alias = path.join(F.base, "alias.mjs");
    symlinkSync(WRAPPER, alias);
    assert.equal(spawnSync(NODE, [alias, "--", ...nodeChild("process.exit(5)")], { env: envWith(F.root) }).status, 5);
  } finally { F.cleanup(); }
});

test("the child gets ONE fresh kt- directory as TMPDIR, TMP and TEMP, in the inherited spelling", () => {
  const F = fixture();
  try {
    const probe = nodeChild("const fs=require('fs'),os=require('os');console.log(JSON.stringify({d:process.env.TMPDIR,t:process.env.TMP,e:process.env.TEMP,os:os.tmpdir(),m:JSON.parse(fs.readFileSync(process.env.TMPDIR.replace(/\\/$/,'')+'/.kit-test-tmp.json','utf8')),me:process.pid}))");
    for (const slash of ["", "/"]) {
      // An unresolved spelling: through a link, which realpath would rewrite (and lengthen).
      const alias = path.join(F.base, `via${slash ? "s" : "n"}`);
      symlinkSync(F.root, alias);
      const r = wrap(alias + slash, probe, { cwd: KIT });
      assert.equal(r.status, 0, r.stderr);
      const seen = JSON.parse(r.stdout);
      assert.ok(seen.d.startsWith(`${alias}/kt-`), seen.d);
      assert.equal(seen.d.endsWith("/"), slash === "/", "a trailing slash is kept, and not invented");
      assert.deepEqual([seen.t, seen.e], [seen.d, seen.d]);
      assert.equal(seen.os, seen.d.replace(/\/$/, ""));
      const name = path.basename(seen.d);
      assert.match(name, RUN_DIR_RE);
      assert.equal(name.length, 9, "short, for the 104-byte unix socket cap");
      assert.deepEqual([seen.m.tool, seen.m.dir, seen.m.childPid], ["kit-test-tmp", name, seen.me]);
      assert.ok(seen.m.wrapperPid > 0 && seen.m.wrapperPid !== seen.me && seen.m.token.length >= 16);
      assert.equal(realpathSync(seen.m.repo), realpathSync(KIT));
      assert.ok(Date.parse(seen.m.startedAt));
    }
    assert.deepEqual(readdirSync(F.root), []);
  } finally { F.cleanup(); }
});

test("everything the run leaves is removed, on pass and on fail, read-only directories included; links out are never followed", () => {
  const F = fixture();
  try {
    const keep = path.join(F.base, "keep"), keepFile = path.join(keep, "precious");
    mkdirSync(keep);
    writeFileSync(keepFile, "precious\n");
    chmodSync(keep, 0o500);
    try {
      for (const status of [0, 1]) {
        const r = wrap(F.root, sh(`cd "$TMPDIR" && mkdir -p fix-aB3dE9/ro/inner && echo x > fix-aB3dE9/ro/inner/f && ln -s '${keep}' out-dir && ln -s '${keepFile}' out-file && ln -s '${keep}' fix-aB3dE9/ro/inner/deep && chmod 500 fix-aB3dE9/ro/inner fix-aB3dE9/ro && mkdir locked && echo y > locked/f && chmod 000 locked; exit ${status}`));
        assert.equal(r.status, status, r.stderr);
        assert.deepEqual(readdirSync(F.root), [], `nothing left after exit ${status}: ${r.stderr}`);
        assert.doesNotMatch(r.stderr, /WARNING/);
      }
      assert.equal(readFileSync(keepFile, "utf8"), "precious\n", "a link's target survives");
      assert.equal(lstatSync(keep).mode & 0o777, 0o500, "and the permission restore never touched it");
    } finally { chmodSync(keep, 0o700); }
    const whole = wrap(F.root, sh(`mkdir "$TMPDIR/sub" && chmod 500 "$TMPDIR/sub" && chmod 000 "$TMPDIR"; exit 4`));
    assert.equal(whole.status, 4, whole.stderr);
    if (!isRoot) assert.deepEqual(readdirSync(F.root), [], `a run dir the child made unreadable is still removed: ${whole.stderr}`);
  } finally { F.cleanup(); }
});

test("the leftover report counts top-level entries by prefix, as information", () => {
  const F = fixture();
  try {
    const r = wrap(F.root, sh(`cd "$TMPDIR" && mkdir kit-sweep-aB3dE9 kit-sweep-Zz81qQ tmp.rgIYivMxvq && : > plain`));
    assert.equal(r.status, 0);
    assert.match(r.stderr, /kit-test-tmp: 4 leftover entries in this run's temp directory \(kit-sweep x2, plain x1, tmp x1\); 0 stale run directories swept/);
    assert.deepEqual(groupLeftovers(["a-b-AbC123", "a-b-xyz789", "c"]), [["a-b", 2], ["c", 1]]);
    const many = wrap(F.root, sh(`cd "$TMPDIR" && for n in a b c d e f g h i j k l; do : > "p$n"; done`));
    assert.match(many.stderr, /12 leftover entries .*, and 2 more prefixes\)/);
  } finally { F.cleanup(); }
});

test("SIGINT, SIGTERM and SIGHUP sent to the wrapper reach the child; the directory is removed", async () => {
  const F = fixture();
  try {
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
      const run = start(F.root, nodeChild("console.log('ready'); setInterval(() => {}, 1000)"));
      await until(() => run.out().includes("ready"), "the child");
      run.child.kill(signal);
      const end = await run.ended;
      assert.deepEqual([end.code, end.signal], [null, signal], end.err);
      assert.deepEqual(readdirSync(F.root), [], signal);
    }
    // A child that turns the signal into its own exit code decides the status.
    for (const code of [0, 6]) {
      const run = start(F.root, nodeChild(`process.on('SIGTERM', () => process.exit(${code})); console.log('ready'); setInterval(() => {}, 1000)`));
      await until(() => run.out().includes("ready"), "the child");
      run.child.kill("SIGTERM");
      assert.deepEqual(await run.ended.then((e) => [e.code, e.signal]), [code, null]);
      assert.deepEqual(readdirSync(F.root), []);
    }
  } finally { F.cleanup(); }
});

test("a child that ignores the signal keeps the wrapper alive: no SIGKILL, no early exit, no early delete", async () => {
  const F = fixture();
  const release = path.join(F.base, "release");
  try {
    const run = start(F.root, nodeChild(`const fs=require('fs'); process.on('SIGTERM', () => console.log('ignored')); console.log('ready'); const t=setInterval(() => { if (fs.existsSync(${JSON.stringify(release)})) { clearInterval(t); process.exit(0); } }, 20)`));
    await until(() => run.out().includes("ready"), "the child");
    run.child.kill("SIGTERM");
    await until(() => run.out().includes("ignored"), "the forwarded signal");
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(run.child.exitCode, null, "the wrapper is still waiting");
    assert.equal(runDirs(F.root).length, 1, "and the live child still has its directory");
    writeFileSync(release, "");
    assert.deepEqual(await run.ended.then((e) => [e.code, e.signal]), [0, null]);
    assert.deepEqual(readdirSync(F.root), []);
  } finally { writeFileSync(release, ""); F.cleanup(); }
});

test("a nested run makes its directory INSIDE the outer one and removes only that", () => {
  const F = fixture();
  try {
    const inner = `node '${WRAPPER}' -- /bin/sh -c 'echo "inner=$TMPDIR"'`;
    const r = wrap(F.root, sh(`echo "outer=$TMPDIR"; echo keep > "\${TMPDIR%/}/outer-file"; ${inner}; test -f "\${TMPDIR%/}/outer-file" && test -f "\${TMPDIR%/}/${MARKER}" && echo outer-intact; ls "$TMPDIR"`));
    assert.equal(r.status, 0, r.stderr);
    const outer = /outer=(.*)/.exec(r.stdout)[1], nested = /inner=(.*)/.exec(r.stdout)[1];
    assert.equal(path.dirname(nested), outer.replace(/\/$/, ""));
    assert.match(r.stdout, /outer-intact/);
    assert.doesNotMatch(r.stdout, /^kt-/m, "the inner directory is gone while the outer one still stands");
    assert.deepEqual(readdirSync(F.root), []);
  } finally { F.cleanup(); }
});

test("no usable TMPDIR: the command runs UNWRAPPED with its environment untouched, and nothing is created or deleted", () => {
  const F = fixture();
  const noAccess = path.join(F.base, "no-access");
  try {
    writeFileSync(path.join(F.base, "a-file"), "x");
    mkdirSync(noAccess, { mode: 0o000 });
    // A stale-looking directory beside each odd value must survive: no sweep runs.
    const cases = [["unset", undefined, /is unset or empty/], ["empty", "", /is unset or empty/], ["relative", "root", /is relative/],
      ["missing", path.join(F.base, "gone"), /cannot be read/], ["a file", path.join(F.base, "a-file"), /not a directory/],
      ...(isRoot ? [] : [["unwritable", noAccess, /not readable and writable/]])];
    for (const [label, value, why] of cases) {
      const before = readdirSync(F.base, { recursive: false }).sort();
      const r = wrap(value, nodeChild("console.log(JSON.stringify([process.env.TMPDIR ?? null, process.env.TMP, process.env.TEMP])); process.exit(3)"), { cwd: F.base });
      assert.equal(r.status, 3, `${label}: ${r.stderr}`);
      assert.deepEqual(JSON.parse(r.stdout), [value ?? null, "was-tmp", "was-temp"], label);
      assert.match(r.stderr, /running UNWRAPPED/);
      assert.match(r.stderr, why, label);
      assert.deepEqual(readdirSync(F.base).sort(), before, `${label}: nothing created or deleted`);
      assert.deepEqual(readdirSync(F.root), [], label);
      assert.equal(resolveTempRoot(value === undefined ? {} : { TMPDIR: value }).ok, false);
    }
    assert.deepEqual(resolveTempRoot({ TMPDIR: F.root }), { ok: true, root: F.root });
  } finally { chmodSync(noAccess, 0o700); F.cleanup(); }
});

test("a cleanup that cannot finish leaves the directory, warns, and never changes the child's status", () => {
  const F = fixture();
  try {
    for (const status of [0, 9]) {
      const r = wrap(F.root, sh(`rm "\${TMPDIR%/}/${MARKER}"; exit ${status}`));
      assert.equal(r.status, status, r.stderr);
      assert.match(r.stderr, /WARNING .* was left in place: its marker is missing/);
    }
    assert.equal(runDirs(F.root).length, 2, "without its marker a directory is nobody's to delete");
    // A child that REPLACES its run directory (same path, someone else's content) keeps it.
    const swapped = wrap(F.root, sh('d="${TMPDIR%/}"; mv "$d" "$d.moved"; mkdir "$d"; echo mine > "$d/other"'));
    assert.equal(swapped.status, 0);
    assert.match(swapped.stderr, /not the directory that was recorded/);
    assert.ok(readdirSync(F.root).some((n) => RUN_DIR_RE.test(n) && existsSync(path.join(F.root, n, "other"))));
  } finally { F.cleanup(); }
});

// A hand-built run directory with a chosen marker.
function planted(root, name, marker) {
  const dir = path.join(root, name);
  mkdirSync(dir);
  writeFileSync(path.join(dir, "payload"), "x");
  if (marker !== null) writeFileSync(path.join(dir, MARKER), typeof marker === "string" ? marker : JSON.stringify(marker));
  return dir;
}
const marker = (dir, extra = {}) => ({ tool: "kit-test-tmp", dir, wrapperPid: 999999, childPid: null, token: "token-1", ...extra });
const recorded = (dir, token = "token-1") => { const s = lstatSync(dir); return { dev: s.dev, ino: s.ino, token }; };

test("THE DELETION GUARD refuses everything that is not its own run directory", () => {
  const F = fixture();
  try {
    const good = planted(F.root, "kt-GoOd01", marker("kt-GoOd01"));
    const expect = recorded(good);
    const refuses = (why, target, opts, match) => {
      const r = removeRunDir(target, opts);
      assert.equal(r.removed, false, why);
      assert.match(r.why, match, why);
      assert.ok(existsSync(path.join(good, "payload")), `${why}: the real directory is intact`);
    };
    refuses("no root (unset TMPDIR)", good, { root: undefined, expect }, /no usable temp root/);
    refuses("empty root", good, { root: "", expect }, /no usable temp root/);
    refuses("relative root", good, { root: "root", expect }, /no usable temp root/);
    refuses("relative target", "kt-GoOd01", { root: F.root, expect }, /no usable target/);
    refuses("nothing recorded", good, { root: F.root }, /nothing was recorded/);
    refuses("the temp root itself", F.root, { root: F.root, expect: recorded(F.root) }, /temp root itself/);
    refuses("another root", good, { root: F.base, expect }, /not a direct child/);
    const deeper = planted(good, "kt-DeEp01", marker("kt-DeEp01"));
    refuses("not a DIRECT child", deeper, { root: F.root, expect: recorded(deeper) }, /not a direct child/);
    const alias = path.join(F.root, "kt-LiNk01");
    symlinkSync(good, alias);
    refuses("a symlink", alias, { root: F.root, expect }, /symlink/);
    refuses("a symlink with a trailing slash", `${alias}/`, { root: F.root, expect }, /symlink/);
    writeFileSync(path.join(F.root, "kt-FiLe01"), "x");
    refuses("a file", path.join(F.root, "kt-FiLe01"), { root: F.root, expect }, /not a directory/);
    const twin = planted(F.root, "kt-TwIn01", marker("kt-TwIn01"));
    refuses("not the recorded directory", twin, { root: F.root, expect }, /device or inode/);
    for (const name of ["other-dir", "kt-short", "kt-toolong1", "kt-bad_01", "xkt-GoOd01"]) {
      const odd = planted(F.root, name, marker(name));
      refuses(`name ${name}`, odd, { root: F.root, expect: recorded(odd) }, /name is not kt-XXXXXX/);
      assert.ok(existsSync(odd));
    }
    const bare = planted(F.root, "kt-BaRe01", null);
    refuses("no marker", bare, { root: F.root, expect: recorded(bare) }, /marker is missing/);
    const linkedMarker = planted(F.root, "kt-LmAr01", null);
    writeFileSync(path.join(F.base, "marker-target"), JSON.stringify(marker("kt-LmAr01")));
    symlinkSync(path.join(F.base, "marker-target"), path.join(linkedMarker, MARKER));
    refuses("a symlinked marker", linkedMarker, { root: F.root, expect: recorded(linkedMarker) }, /marker is missing or not a regular/);
    refuses("another token", good, { root: F.root, expect: recorded(good, "token-2") }, /does not match/);
    const renamed = planted(F.root, "kt-ReNa01", marker("kt-OtHeR1"));
    refuses("a marker naming another directory", renamed, { root: F.root, expect: recorded(renamed) }, /does not match/);
    for (const dir of [twin, bare, linkedMarker, renamed, deeper]) assert.ok(existsSync(path.join(dir, "payload")), dir);
    // …and the one that passes every check is removed, a trailing slash on the root included.
    assert.deepEqual(removeRunDir(good, { root: `${F.root}/`, expect }), { removed: true });
    assert.ok(!existsSync(good) && existsSync(F.root));
  } finally { F.cleanup(); }
});

test("the stale sweep removes ONLY this tool's run directories whose wrapper and child are both gone", () => {
  const F = fixture();
  try {
    const dead = spawnSync(NODE, ["-e", ""]).pid, dead2 = spawnSync(NODE, ["-e", ""]).pid, live = process.pid;
    const make = (name, extra) => planted(F.root, name, extra === null ? null : typeof extra === "string" ? extra : marker(name, extra));
    const gone = [make("kt-DeAd01", { wrapperPid: dead, childPid: dead2 }), make("kt-DeAd02", { wrapperPid: dead2, childPid: dead })];
    const kept = [
      make("kt-NoCh01", { wrapperPid: dead, childPid: null }),
      make("kt-LiVe01", { wrapperPid: live, childPid: dead }), make("kt-LiVe02", { wrapperPid: dead, childPid: live }),
      make("kt-LiVe03", { wrapperPid: live, childPid: null }), make("kt-FoRg01", { wrapperPid: 1, childPid: null }),
      make("kt-NoMa01", null), make("kt-BaDj01", "{"), make("kt-ToOl01", { wrapperPid: dead, tool: "another-tool" }),
      make("kt-DiRx01", { wrapperPid: dead, dir: "kt-ElSe01" }), make("kt-NoTk01", { wrapperPid: dead, token: "" }),
      make("kt-PiD001", { wrapperPid: 0 }), make("kt-PiD002", { wrapperPid: -1 }), make("kt-PiD003", { wrapperPid: String(dead) }),
      make("kt-PiD004", { wrapperPid: dead, childPid: 0 }), make("kt-PiD005", { wrapperPid: dead, childPid: undefined }),
      planted(F.root, "unrelated-AbC123", marker("unrelated-AbC123", { wrapperPid: dead })),
    ];
    const elsewhere = path.join(F.base, "kt-SyMl01");
    mkdirSync(elsewhere);
    writeFileSync(path.join(elsewhere, MARKER), JSON.stringify(marker("kt-SyMl01", { wrapperPid: dead })));
    symlinkSync(elsewhere, path.join(F.root, "kt-SyMl01"));
    const r = sweepStale(F.root);
    assert.deepEqual(r.swept.sort(), ["kt-DeAd01", "kt-DeAd02"], JSON.stringify(r));
    for (const dir of gone) assert.ok(!existsSync(dir));
    for (const dir of kept) assert.ok(existsSync(path.join(dir, "payload")), `kept: ${dir}`);
    assert.ok(existsSync(path.join(elsewhere, MARKER)) && lstatSync(path.join(F.root, "kt-SyMl01")).isSymbolicLink());
    // A pid we may not signal is alive.
    const foreign = make("kt-EpRm01", { wrapperPid: dead, childPid: dead2 });
    assert.deepEqual(sweepStale(F.root, { alive: () => true }).swept, []);
    assert.ok(existsSync(foreign));
    const run = wrap(F.root, nodeChild(""));
    assert.match(run.stderr, /1 stale run directories swept/, "the next wrapper run sweeps on start");
  } finally { F.cleanup(); }
});

test("a SIGKILLed wrapper's directory survives while its child lives, and the next run removes it afterwards", async () => {
  const F = fixture();
  let childPid = 0;
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  try {
    const run = start(F.root, nodeChild("console.log('ready'); setTimeout(() => {}, 60000)"));
    await until(() => run.out().includes("ready"), "the child");
    const [name] = runDirs(F.root);
    await until(() => { childPid = JSON.parse(readFileSync(path.join(F.root, name, MARKER), "utf8")).childPid ?? 0; return childPid > 0; }, "the recorded child pid");
    run.child.kill("SIGKILL");
    await until(() => run.child.exitCode !== null || run.child.signalCode !== null, "the wrapper to die");
    assert.equal(wrap(F.root, nodeChild("")).status, 0);
    assert.deepEqual(runDirs(F.root), [name], "the orphaned child still owns it");
    process.kill(childPid, "SIGKILL");   // a process this test started
    await until(() => !alive(childPid), "the child to die");
    await run.ended;
    assert.equal(wrap(F.root, nodeChild("")).status, 0);
    assert.deepEqual(readdirSync(F.root), []);
  } finally {
    if (childPid > 0 && alive(childPid)) process.kill(childPid, "SIGKILL");
    F.cleanup();
  }
});

test("a marker with NO recorded child is never swept: a live orphan keeps its directory, and so does the same directory after the orphan ends", async () => {
  const F = fixture();
  let orphan = null;
  try {
    const wrapperPid = spawnSync(NODE, ["-e", ""]).pid;   // a wrapper that is gone
    const dir = planted(F.root, "kt-OrPh01", marker("kt-OrPh01", { wrapperPid, childPid: null }));
    // The state a wrapper leaves when it dies between spawning its child and recording the pid: the
    // child is alive, uses the directory as its TMPDIR, and the marker does not know it.
    orphan = spawn(NODE, ["-e", "const fs=require('fs'),p=require('path'); setInterval(() => fs.writeFileSync(p.join(process.env.TMPDIR, 'alive'), String(Date.now())), 20)"], { env: envWith(dir), stdio: "ignore" });
    await until(() => existsSync(path.join(dir, "alive")), "the orphan to write into its directory");
    for (const label of ["while the orphan lives", "after the orphan ends"]) {
      assert.deepEqual(sweepStale(F.root).swept, [], label);
      const run = wrap(F.root, nodeChild(""));
      assert.equal(run.status, 0, run.stderr);
      assert.match(run.stderr, /0 stale run directories swept/, label);
      assert.ok(existsSync(path.join(dir, "payload")), `${label}: the directory stands`);
      if (orphan.exitCode === null && orphan.signalCode === null) {
        const ended = new Promise((resolve) => orphan.on("exit", resolve));
        orphan.kill();   // a process this test started
        await ended;
      }
    }
  } finally {
    if (orphan && orphan.exitCode === null && orphan.signalCode === null) orphan.kill();
    F.cleanup();
  }
});

test("importing the module runs nothing, and it never sends SIGKILL or a process-group signal", () => {
  const r = spawnSync(NODE, ["--input-type=module", "-e", `await import(${JSON.stringify(new URL("../scripts/kit-test-tmp.mjs", import.meta.url).href)}); console.log(process.exitCode ?? 0)`], { encoding: "utf8" });
  assert.deepEqual([r.status, r.stdout.trim(), r.stderr], [0, "0", ""]);
  const code = readFileSync(WRAPPER, "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  assert.doesNotMatch(code, /SIGKILL|detached\s*:\s*true|process\.kill\(\s*-/);
});
