// v2.48.0 (b): scripts/check-temp-paths.mjs. Every hardcoded form is caught, every TMPDIR-honouring
// form passes, an exemption needs a reason and an exact count, and a scan of nothing is never green.
// The searched-for words are assembled here, so this file holds none of them and needs no exemption.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EXEMPTIONS_FILE, scanText, scopeOf } from "../scripts/check-temp-paths.mjs";

const KIT = fileURLToPath(new URL("..", import.meta.url));
const SCANNER = path.join(KIT, "scripts", "check-temp-paths.mjs");
const T = ["", "tmp"].join("/");
const VF = ["", "var", "folders"].join("/");
const DARWIN = ["DARWIN", "USER", "TEMP", "DIR"].join("_");
const M = ["mk", "temp"].join("");
const rules = (line) => scanText(line).map((h) => h.rule);

test("a literal temp path is caught in every spelling that names the real directory", () => {
  for (const line of [`const d = "${T}/x";`, `p="/private${T}/y"`, `cd ${T} && ls`, `LOG=${T}/log`, `new URL("file://${T}/a")`,
    `join('${T}', "a")`, `echo hi >${T}/out`, `PATH=/bin:${T}/bin`, `rm -rf ${T}/*`, `const t = \`${T}/\${name}\`;`, `x = "\${OTHER:-${T}}/a"`, `see ${T}.`]) {
    assert.deepEqual(rules(line), ["tmp-literal"], line);
  }
});

test("a relative segment, a longer name and the unset-TMPDIR fallback are not temp paths", () => {
  for (const line of [`out="build${T}/a"`, `"$X${T}/a"`, `"\${ROOT}${T}"`, `"$(pwd)${T}"`, `import "./tmp/x"`.replace("./tmp", `.${T}`),
    `"..${T}/a"`, `"~${T}"`, `"dist/*${T}"`, `"https://example.com/a${T}"`, `"${T}fs/a"`, `"${T}-dir/a"`, `"${T}.bak"`, `"my.tmp"`,
    `d="\${TMPDIR:-${T}}/a"`, `d="\${TMPDIR-${T}}/a"`, `const s = "\\\${TMPDIR:-${T}}";`]) {
    assert.deepEqual(rules(line), [], line);
  }
});

test("the per-user temp tree and its variable name are caught", () => {
  assert.deepEqual(rules(`x="${VF}/ab/cd/T/"`), ["var-folders"]);
  assert.deepEqual(rules(`root="$(getconf ${DARWIN})"`), ["darwin-temp"]);
  assert.deepEqual(rules(`os.confstr("CS_${DARWIN}")`), ["darwin-temp"]);
});

test("every TMPDIR-ignoring mktemp form is caught, in shell, in a command string and as a spawned argv", () => {
  for (const line of [`x=$(${M})`, `x="$(${M} -d)"`, `${M} -t name`, `${M} -d -t name.XXXXXX`, `${M} -dt name`, `${M} -qd`, `${M} -u`,
    `d=$(${M} -d 2>/dev/null)`, `d=$(${M} -d) || exit 1`, `${M} -d && cd x`, `${M} -d; echo`, `x=$(/usr/bin/${M} -d)`, `/bin/${M}`,
    `x=\`${M} -d\``, `(umask 077; ${M} -t a.XXXXXX)`, `${M} -d # a note`, `bash -c '${M} -d'`, `execSync("${M} -d")`,
    `execSync("${M} -d", { encoding: "utf8" })`, `spawnSync("${M}", ["-d"])`, `execFileSync('${M}', ['-t', 'name'])`,
    `subprocess.run(["${M}", "-d"])`, `subprocess.check_output(("${M}",))`, `spawnSync("${M}")`, `spawnSync("${M}", ["-t", name])`,
    `${M} -t "$NAME"`, `${M} -d \\`]) {
    assert.deepEqual(rules(line), ["mktemp-ignores"], line);
  }
});

test("a spawn whose arguments are not a literal list is judged as having none: reported", () => {
  for (const line of [`execSync("${M}", { encoding: "utf8" })`, `execFileSync("${M}", { encoding: "utf8" })`, `spawnSync("${M}", { cwd })`,
    `execSync('${M}', opts)`, `execFileSync('${M}', opts)`, `spawnSync("${M}", args)`, `spawn("${M}", options.args, { cwd: "/some/dir" })`,
    `spawnSync("${M}", ...rest)`, `spawnSync("${M}", buildArgs("-p"))`, `spawnSync("${M}", (opts))`, `spawnSync("${M}",`,
    `execFileSync("${M}", args, { env: { TMPDIR: "/a/b" } })`]) {
    assert.deepEqual(rules(line), ["mktemp-ignores"], line);
  }
  // …and a LITERAL list with -p or a path template still passes, options after it included.
  for (const line of [`spawnSync("${M}", ["-p", dir])`, `execFileSync("${M}", ["-d", "/some/where.XXXXXX"], { encoding: "utf8" })`,
    `execFileSync('${M}', ['-p', dir], opts)`, `execFileSync("${M}", ["--tmpdir=x", "y.XXXXXX"], options)`, `subprocess.run(["${M}", "-p", base])`,
    `subprocess.run(("${M}", "-d", "/a/b.XXXXXX"), check=True)`]) {
    assert.deepEqual(rules(line), [], line);
  }
});

test("TMPDIR-honouring forms, function calls and comments are not reported", () => {
  for (const line of [`${M} -p "$D"`, `${M} -d -p dir`, `${M} -p dir -t name`, `${M} -dp dir`, `${M} --tmpdir`, `${M} -d --tmpdir=dir x.XXXXXX`,
    `${M} "\${TMPDIR:-${T}}/x.XXXXXX"`, `d="$(${M} -d "\${TMPDIR:-${T}}/x.XXXXXX")" || exit 1`, `${M} -d "$D/x.XXXXXX"`, `${M} rel.XXXXXX`,
    `${M} -d "$TEMPLATE"`, `spawnSync("${M}", ["-d", template])`, `spawnSync("${M}", ["-p", dir])`, `execFileSync("${M}", ["-d", "/some/where.XXXXXX"])`,
    `const d = fs.mkdtempSync(prefix);`, `path = tempfile.${M}()`, `from tempfile import ${M}; ${M}()`, `my_${M} -d`, `x.${M} -d`,
    `# ${M} -d`, `  // writes to ${T}/x`, ` * uses ${M} -t`, `/* ${VF} */`]) {
    assert.deepEqual(rules(line), [], line);
  }
  assert.deepEqual(rules(`x=1  # a trailing comment is read: ${T}/a`), ["tmp-literal"], "only whole-line comments are skipped");
});

test("which files are in scope", () => {
  for (const rel of ["test/a.js", "tests/deep/a.txt", "src/__tests__/a.ts", "scripts/a.sh", "pkg/acceptance/x.json", "src/a.test.ts", "a.spec.js", "py/test_a.py", "py/a_test.py", "bin/run-selftest.sh"]) {
    assert.ok(scopeOf(rel), rel);
  }
  for (const rel of ["src/a.ts", "hooks/g.mjs", "docs/testing.md", "scripts", "tests", "src/latest.py", "a_tests.js"]) assert.equal(scopeOf(rel), null, rel);
  assert.equal(scopeOf("hooks/g.mjs", ["hooks"]), "hooks");
  assert.equal(scopeOf("hooks-two/g.mjs", ["hooks"]), null);
});

function repo({ git = true, files = {}, exemptions } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ctp-"));
  const put = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
  for (const [rel, text] of Object.entries(files)) put(rel, text);
  if (exemptions !== undefined) put(EXEMPTIONS_FILE, typeof exemptions === "string" ? exemptions : JSON.stringify(exemptions));
  if (git) execFileSync("git", ["init", "-q", dir]);
  const run = (env = process.env) => spawnSync(process.execPath, [SCANNER, "--root", dir], { encoding: "utf8", env });
  return { dir, put, run, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
const BAD = `const d = "${T}/x";\n`;

test("the CLI reports path:line rule text, declares what it scanned, and reads tracked AND untracked-not-ignored files", () => {
  const R = repo({ files: { "tests/a.test.mjs": `// fine\n${BAD}`, "scripts/ok.sh": "echo ok\n", "src/app.js": BAD, "tests/ignored.js": BAD, "tests/blob.bin": `a\u0000${T}/x`, ".gitignore": "tests/ignored.js\n" } });
  try {
    symlinkSync("../src/app.js", path.join(R.dir, "tests", "link.js"));
    const r = R.run();
    assert.equal(r.status, 1);
    assert.match(r.stdout, /scanned 2 files \(git\): scripts 1, tests 1; not read: 1 binary, 1 symlink; 0 hit\(s\) exempted/);
    assert.deepEqual(r.stderr.split("\n").filter((l) => /^\S+:\d+ /.test(l)), [`tests/a.test.mjs:2 tmp-literal const d = "${T}/x";`]);
    // A GIT_DIR in the environment cannot point the scan at another tree.
    assert.equal(R.run({ ...process.env, GIT_DIR: path.join(KIT, ".git"), GIT_WORK_TREE: KIT }).stdout, r.stdout);
    writeFileSync(path.join(R.dir, "tests", "a.test.mjs"), "ok\n");
    const clean = R.run();
    assert.equal(clean.status, 0, clean.stderr);
    assert.match(clean.stdout, /check-temp-paths: OK/);
  } finally { R.cleanup(); }
});

test("without git the disk is walked, node_modules skipped; ZERO files scanned is a FAIL either way", () => {
  const R = repo({ git: false, files: { "tests/a.js": BAD, "tests/node_modules/x/a.js": BAD, "node_modules/y/tests/b.js": BAD } });
  try {
    const r = R.run({ ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(R.dir) });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /scanned 1 files \(disk walk\)/);
  } finally { R.cleanup(); }
  for (const git of [true, false]) {
    const empty = repo({ git, files: { "src/a.js": "x\n" } });
    try {
      const r = empty.run({ ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(empty.dir) });
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.stderr, /zero files scanned/);
    } finally { empty.cleanup(); }
  }
});

test("an exemption with a reason and an exact count is honoured; extraDirs widens the scan", () => {
  const R = repo({ files: { "tests/a.js": BAD + BAD, "hooks/h.js": BAD }, exemptions: { exempt: [{ path: "tests/a.js", count: 2, reason: "payload data" }] } });
  try {
    const r = R.run();
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /2 hit\(s\) exempted/);
    R.put(EXEMPTIONS_FILE, JSON.stringify({ exempt: [{ path: "tests/a.js", count: 2, reason: "payload data" }], extraDirs: ["hooks/"] }));
    const wider = R.run();
    assert.equal(wider.status, 1);
    assert.match(wider.stderr, /^hooks\/h\.js:1 tmp-literal /m);
  } finally { R.cleanup(); }
});

test("the exemption file FAILS CLOSED", () => {
  const entry = (extra = {}) => ({ path: "tests/a.js", count: 1, reason: "why", ...extra });
  const cases = [
    ["not JSON", "{", /not readable JSON/], ["an array", "[]", /not a JSON object/], ["a typo key", { exempts: [] }, /unknown keys: exempts/],
    ["no reason", { exempt: [entry({ reason: undefined })] }, /has no reason/], ["a blank reason", { exempt: [entry({ reason: "  " })] }, /has no reason/],
    ["no count", { exempt: [entry({ count: undefined })] }, /positive integer count/], ["count zero", { exempt: [entry({ count: 0 })] }, /positive integer count/],
    ["an extra entry key", { exempt: [entry({ lines: [1] })] }, /unknown key/], ["an absolute path", { exempt: [entry({ path: "/etc/x" })] }, /repo-relative path/],
    ["a climbing path", { exempt: [entry({ path: "../a.js" })] }, /repo-relative path/], ["twice", { exempt: [entry(), entry()] }, /twice/],
    ["MORE hits than covered", { exempt: [entry()] }, /covers 1 hit\(s\) but the file has 2/],
    ["FEWER hits than covered", { exempt: [entry({ count: 3 })] }, /covers 3 hit\(s\) but the file has 2/],
    ["a file that is not there", { exempt: [entry({ count: 2 }), entry({ path: "tests/gone.js" })] }, /tests\/gone\.js matches no scanned file/],
    ["a file out of scope", { exempt: [entry({ count: 2 }), entry({ path: "src/app.js" })] }, /src\/app\.js matches no scanned file/],
    ["a clean file", { exempt: [entry({ count: 2 }), entry({ path: "tests/clean.js" })] }, /covers 1 hit\(s\) but the file has 0/],
    ["extraDirs matching nothing", { exempt: [entry({ count: 2 })], extraDirs: ["hokos"] }, /extraDirs hokos adds no file/],
    ["extraDirs climbing", { extraDirs: ["../x"] }, /repo-relative directory/],
  ];
  const R = repo({ files: { "tests/a.js": BAD + BAD, "tests/clean.js": "ok\n", "src/app.js": BAD } });
  try {
    for (const [label, value, why] of cases) {
      R.put(EXEMPTIONS_FILE, typeof value === "string" ? value : JSON.stringify(value));
      const r = R.run();
      assert.equal(r.status, 1, label);
      assert.match(r.stderr, why, label);
    }
    rmSync(path.join(R.dir, EXEMPTIONS_FILE));
    R.put("real.json", JSON.stringify({ exempt: [entry({ count: 2 })] }));
    symlinkSync("real.json", path.join(R.dir, EXEMPTIONS_FILE));
    const linked = R.run();
    assert.equal(linked.status, 1);
    assert.match(linked.stderr, /is a symlink or not a regular file/);
  } finally { R.cleanup(); }
});

test("usage errors exit 2; the kit's own tree passes with only reasoned exemptions", () => {
  for (const argv of [["--bogus"], ["--root"], ["--root", KIT, "x"]]) assert.equal(spawnSync(process.execPath, [SCANNER, ...argv], { encoding: "utf8" }).status, 2);
  const r = spawnSync(process.execPath, [path.join(KIT, "scripts", "check-temp-paths.mjs")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const { exempt } = JSON.parse(readFileSync(path.join(KIT, EXEMPTIONS_FILE), "utf8"));
  for (const entry of exempt) assert.ok(entry.reason.length > 60, `${entry.path} carries a real reason`);
});

test("init installs both scripts and the model file, every kit-installed file passes the scan, and an adopter's test script is untouched", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ctp-adopter-")), prompts = mkdtempSync(path.join(os.tmpdir(), "ctp-prompts-"));
  try {
    execFileSync("git", ["init", "-q", dir]);
    const manifest = JSON.stringify({ name: "adopter", scripts: { test: "node --test && echo done" } }, null, 2) + "\n";
    writeFileSync(path.join(dir, "package.json"), manifest);
    const hermetic = [path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter);
    // kit-guard: a hermetic PATH holds no codex, so the arming probe cannot reach a real one.
    const r = spawnSync(process.execPath, [path.join(KIT, "bin", "init.mjs"), "--target", dir, "--repo-name", "adopter", "--with-gate-runners", "--codex-prompts-dir", prompts], { encoding: "utf8", env: { ...process.env, PATH: hermetic } });
    assert.equal(r.status, 0, r.stderr);
    for (const f of ["scripts/kit-test-tmp.mjs", "scripts/check-temp-paths.mjs", "scripts/kit-models.json", "scripts/codex-gate.sh"]) {
      assert.equal(readFileSync(path.join(dir, f), "utf8"), readFileSync(path.join(KIT, f), "utf8"), `${f} byte-identical`);
    }
    assert.equal(readFileSync(path.join(dir, "package.json"), "utf8"), manifest, "init never rewrites the test script");
    // kit-guard:no-install — --print-package-scripts prints and exits before any install path runs.
    const printed = spawnSync(process.execPath, [path.join(KIT, "bin", "init.mjs"), "--print-package-scripts"], { encoding: "utf8" });
    const scripts = JSON.parse(printed.stdout);
    assert.equal(scripts["check:temp-paths"], "node scripts/check-temp-paths.mjs");
    assert.ok(!("test" in scripts), "no test script is proposed over the adopter's");
    const scan = spawnSync(process.execPath, [path.join(dir, "scripts", "check-temp-paths.mjs")], { encoding: "utf8" });
    assert.equal(scan.status, 0, `an adopter must not have to exempt a kit file: ${scan.stderr}`);
    assert.ok(!existsSync(path.join(dir, EXEMPTIONS_FILE)));
    assert.equal(spawnSync(process.execPath, [path.join(dir, "scripts", "kit-test-tmp.mjs"), "--", process.execPath, "-e", "process.exit(3)"], { encoding: "utf8" }).status, 3);
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(prompts, { recursive: true, force: true }); }
});
