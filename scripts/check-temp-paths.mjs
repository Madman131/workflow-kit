#!/usr/bin/env node
// scripts/check-temp-paths.mjs — fail on test and script sources that write temp files where
// TMPDIR cannot move them. The partner of scripts/kit-test-tmp.mjs, which can only clean up what
// honours TMPDIR.
//
//   node scripts/check-temp-paths.mjs [--root <repo>]
//
// WHAT IS SCANNED: every tracked and untracked-not-ignored TEXT file of the repository whose path
// has a directory named test, tests, __tests__, scripts or acceptance, or whose file name looks
// like a test (*.test.*, *.spec.*, test_*.py, *_test.py, *selftest*), plus the exemption file's
// extraDirs. Without git the disk is walked, skipping node_modules and .git. A file containing a
// NUL byte and a symlink are not read (a link's target is read if it is itself in scope); both are
// counted in the output. ZERO FILES SCANNED IS A FAILURE.
//
// RULES:
//   tmp-literal     a literal absolute temp-directory path under the root's tmp or private/tmp. A
//                   relative segment (build/…, $X/…) is not one. The ONLY accepted spelling is the
//                   shell fallback for an unset TMPDIR: ${TMPDIR:-…} or ${TMPDIR-…} around it.
//   var-folders     the macOS per-user temp tree, spelled out
//   darwin-temp     the macOS user-temp-directory variable name (getconf, _CS_…)
//   mktemp-ignores  mktemp in a form that ignores TMPDIR on macOS (measured on macOS 27): no
//                   template, or -t without -p. Accepted: -p, --tmpdir, or a template operand
//                   (write it with its directory: "${TMPDIR:-…}/name.XXXXXX"). A relative
//                   template goes to the working directory, so it is not reported.
//                   A spawn call that names it in quotes is judged on a LITERAL argument list
//                   (("name", ["-d", x]) or ["name", "-d"]). When what follows the quoted name is
//                   anything else (an options object, a variable such as args or opts, a spread, a
//                   call, a list opened on a later line) it is judged as having NO arguments and is
//                   reported.
//
// NARROWING, ALL OF IT: a line whose first non-blank characters are //, #, * or /* is a comment and
// is skipped (this also skips a shell case arm that begins with *). Trailing comments are read. The
// word in a Python import list (from tempfile import …) is not an invocation. A shell variable used
// as an operand, or a non-literal element INSIDE a literal argument list, counts as a template
// operand, so a template held in a variable is not judged.
//
// LIMITS — this is a static, line-by-line scan, a tripwire and not proof: a child spawned with an
// environment built from scratch drops TMPDIR (node then uses the shared temp directory); a path
// assembled by concatenation is not seen; neither is code outside the scanned files. The proof is
// the measured before/after listing of the temp root around a real run.
//
// EXEMPTIONS: temp-path-exemptions.json at the repository root,
//   { "exempt": [ { "path": "<repo-relative>", "count": <exact hits>, "reason": "<why>" } ],
//     "extraDirs": [ "<repo-relative dir>" ] }
// FAIL CLOSED: malformed or symlinked file, missing reason, a count that differs in either
// direction, an entry that matches no scanned file, an extraDirs entry that adds nothing to scan.
//
// Exit 0 clean · 1 a hit, a bad exemption file or nothing scanned · 2 usage.

import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const EXEMPTIONS_FILE = "temp-path-exemptions.json";
const SCOPE_DIRS = new Set(["test", "tests", "__tests__", "scripts", "acceptance"]);
const TEST_NAME = /(?:\.test\.|\.spec\.|^test_.*\.py$|_test\.py$|selftest)/i;

// The searched-for words are assembled here so this file holds none of them.
const TMP = ["", "tmp"].join("/");
const VAR_FOLDERS = ["", "var", "folders"].join("/");
const DARWIN_VAR = ["DARWIN", "USER", "TEMP", "DIR"].join("_");
const MK = ["mk", "temp"].join("");

const TMP_RE = new RegExp(`(?:/private)?${TMP}(?![A-Za-z0-9_-]|\\.[A-Za-z0-9])`, "g");
const FALLBACK_RE = new RegExp(`\\$\\{TMPDIR:?-${TMP}\\}`, "g");
// What may precede an absolute path: not a character that makes what follows a relative segment.
const RELATIVE_PREFIX = /[A-Za-z0-9_.~*})\]-]/;

function hasTmpLiteral(line) {
  const text = line.replace(FALLBACK_RE, "${TMPDIR}");
  for (const match of text.matchAll(TMP_RE)) {
    let i = match.index - 1;
    while (i >= 0 && text[i] === "/") i--;
    // The "-" of another variable's default (\${OTHER:-…}) starts an absolute path.
    if (i < 0 || !RELATIVE_PREFIX.test(text[i]) || /\$\{[A-Za-z_]\w*:?-$/.test(text.slice(0, i + 1))) return true;
  }
  return false;
}

// Read shell words from `text` until the command ends. A quoted part joins its word.
function shellWords(text) {
  const words = [];
  let word = null;
  const end = () => { if (word !== null) words.push(word); word = null; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      const close = text.indexOf(ch, i + 1);
      if (close === -1) break;
      word = (word ?? "") + text.slice(i + 1, close);
      i = close;
    } else if (/\s/.test(ch)) end();
    else if (/[);|&`<>]/.test(ch)) {
      if (/[<>]/.test(ch) && /^\d+$/.test(word ?? "")) word = null;   // 2>file: the 2 is not an operand
      break;
    } else if (ch === "#" && word === null) break;
    else if (ch === "\\" && i === text.length - 1) break;
    else word = (word ?? "") + ch;
  }
  end();
  return words;
}

// Does this argument list make mktemp ignore TMPDIR?
export function ignoresTmpdir(args) {
  let template = false, prefixFlag = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--tmpdir" || arg.startsWith("--tmpdir=")) return false;
    if (arg.startsWith("--")) continue;
    if (/^-[A-Za-z]/.test(arg)) {
      for (let j = 1; j < arg.length; j++) {
        if (arg[j] === "p") return false;
        if (arg[j] === "t") {
          prefixFlag = true;
          if (j === arg.length - 1) i++;   // the next word is the prefix, not a template
          break;
        }
      }
      continue;
    }
    template = true;
  }
  return prefixFlag || !template;
}

// The arguments of a spawn call, given the text after the quoted command name. null when no comma
// follows (not an argv spelling). Arguments are read ONLY from a literal list — ("name", ["-d", x]) —
// or from the string elements after the name where the name is itself an element — ["name", "-d"].
// Anything else after the comma (an options object, a variable such as args or opts, a spread, a
// call) is no argument list this scan can read, so the call is judged as having NONE. Inside a
// literal list, a non-literal element is an operand, like a shell variable: it may be a template.
function argvAfter(text) {
  const comma = /^\s*,\s*/.exec(text);
  if (!comma) return null;
  const rest = text.slice(comma[0].length);
  const list = /^(?:\[|\((?=\s*["'`]))/.test(rest);
  if (!list && !/^["'`]/.test(rest)) return [];
  const elements = /^[^\]()]*/.exec(list ? rest.slice(1) : rest)[0];
  return [...elements.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`|([A-Za-z_$][\w$.]*)/g)]
    .map((m) => m[1] ?? m[2] ?? m[3] ?? m[4]);
}

function hasIgnoringMktemp(line) {
  for (let at = line.indexOf(MK); at !== -1; at = line.indexOf(MK, at + 1)) {
    let before = at === 0 ? "" : line[at - 1];
    if (before === "/") {
      const bin = /(?:^|[\s("'`;|&=])(\/(?:usr\/)?bin\/)$/.exec(line.slice(0, at));
      if (!bin) continue;
      const start = at - bin[1].length;
      before = start === 0 ? "" : line[start - 1];
    } else if (before && !/[\s("'`;|&]/.test(before)) continue;
    if (/^\s*(?:from\s+\S+\s+)?import\s[\w, ]*$/.test(line.slice(0, at))) continue;   // a Python import
    let rest = line.slice(at + MK.length);
    if (rest && !/^[\s)"'`;|&<>]/.test(rest)) continue;   // a function call, a longer word, prose
    if (/["'`]/.test(before)) {
      if (rest.startsWith(before)) {
        const after = rest.slice(1);
        const argv = argvAfter(after);
        if (argv) { if (ignoresTmpdir(argv)) return true; continue; }
        if (/^\s*(?:[)\]]|$)/.test(after)) return true;   // spawned with no arguments at all
        rest = after;
      } else {
        const close = rest.indexOf(before);
        if (close !== -1) rest = rest.slice(0, close);
      }
    }
    if (ignoresTmpdir(shellWords(rest))) return true;
  }
  return false;
}

export function scanText(text) {
  const hits = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (/^\s*(?:\/\/|#|\*|\/\*)/.test(line)) return;
    const add = (rule) => hits.push({ line: index + 1, rule, text: line.trim() });
    if (hasTmpLiteral(line)) add("tmp-literal");
    if (line.includes(VAR_FOLDERS)) add("var-folders");
    if (line.includes(DARWIN_VAR)) add("darwin-temp");
    if (hasIgnoringMktemp(line)) add("mktemp-ignores");
  });
  return hits;
}

const isRelativeEntry = (value) => typeof value === "string" && value.length > 0 && !path.isAbsolute(value) &&
  !value.split("/").some((part) => part === "" || part === "." || part === "..");

export function loadExemptions(root) {
  const file = path.join(root, EXEMPTIONS_FILE);
  const bad = (why) => ({ ok: false, why: `${EXEMPTIONS_FILE} ${why}` });
  let st;
  try { st = lstatSync(file); } catch (e) {
    return e.code === "ENOENT" ? { ok: true, exempt: [], extraDirs: [] } : bad(`cannot be read (${e.code})`);
  }
  if (!st.isFile()) return bad("is a symlink or not a regular file");
  let data;
  try { data = JSON.parse(readFileSync(file, "utf8")); } catch (e) { return bad(`is not readable JSON (${e.code ?? "parse error"})`); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return bad("is not a JSON object");
  const unknown = Object.keys(data).filter((k) => k !== "exempt" && k !== "extraDirs");
  if (unknown.length) return bad(`has unknown keys: ${unknown.join(", ")}`);
  const exempt = data.exempt ?? [], extraDirs = data.extraDirs ?? [];
  if (!Array.isArray(exempt) || !Array.isArray(extraDirs)) return bad("needs exempt and extraDirs to be arrays");
  const seen = new Set();
  for (const [i, entry] of exempt.entries()) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return bad(`entry ${i} is not an object`);
    if (Object.keys(entry).some((k) => !["path", "count", "reason"].includes(k))) return bad(`entry ${i} has an unknown key`);
    if (!isRelativeEntry(entry.path)) return bad(`entry ${i} needs a repo-relative path`);
    if (!Number.isSafeInteger(entry.count) || entry.count < 1) return bad(`entry ${i} (${entry.path}) needs a positive integer count`);
    if (typeof entry.reason !== "string" || !entry.reason.trim()) return bad(`entry ${i} (${entry.path}) has no reason`);
    if (seen.has(entry.path)) return bad(`names ${entry.path} twice`);
    seen.add(entry.path);
  }
  const dirs = extraDirs.map((d) => (typeof d === "string" ? d.replace(/\/+$/, "") : d));
  if (!dirs.every(isRelativeEntry)) return bad("extraDirs must hold repo-relative directory paths");
  return { ok: true, exempt, extraDirs: dirs };
}

function listFiles(root) {
  const env = { ...process.env };
  // These would point git at some other tree than --root.
  for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete env[name];
  const git = (args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", env, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024 });
  let inRepo = false;
  try { inRepo = git(["rev-parse", "--is-inside-work-tree"]).trim() === "true"; } catch { /* walk the disk */ }
  // A failing ls-files inside a repository throws: an unlisted tree is never a clean one.
  if (inRepo) return { source: "git", files: [...new Set(git(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]).split("\0").filter(Boolean))].sort() };
  const files = [];
  const walk = (rel) => {
    for (const entry of readdirSync(path.join(root, rel), { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const next = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(next); else files.push(next);
    }
  };
  walk("");
  return { source: "disk walk", files: files.sort() };
}

// Which scope rule takes this file: a directory label, "test-named", or null (out of scope).
export function scopeOf(rel, extraDirs = []) {
  const parts = rel.split("/");
  const dir = parts.slice(0, -1).find((part) => SCOPE_DIRS.has(part));
  if (dir) return dir;
  const extra = extraDirs.find((d) => rel.startsWith(`${d}/`));
  if (extra) return extra;
  return TEST_NAME.test(parts.at(-1)) ? "test-named" : null;
}

export function check(root) {
  const config = loadExemptions(root);
  if (!config.ok) return { ok: false, errors: [config.why], hits: [], scanned: 0 };
  const listing = listFiles(root);
  const byDir = new Map(), hitsByFile = new Map(), read = new Set(), errors = [], extraUsed = new Set();
  let binary = 0, links = 0;
  for (const rel of listing.files) {
    const scope = scopeOf(rel, config.extraDirs);
    if (!scope) continue;
    let st;
    try { st = lstatSync(path.join(root, rel)); } catch (e) {
      if (e.code !== "ENOENT") errors.push(`${rel} cannot be read (${e.code})`);
      continue;   // deleted in the working tree: no content to scan
    }
    if (st.isSymbolicLink()) { links++; continue; }
    if (!st.isFile()) continue;
    let bytes;
    try { bytes = readFileSync(path.join(root, rel)); } catch (e) { errors.push(`${rel} cannot be read (${e.code})`); continue; }
    if (bytes.includes(0)) { binary++; continue; }
    read.add(rel);
    byDir.set(scope, (byDir.get(scope) ?? 0) + 1);
    if (config.extraDirs.includes(scope)) extraUsed.add(scope);
    const hits = scanText(bytes.toString("utf8"));
    if (hits.length) hitsByFile.set(rel, hits);
  }
  const exempted = new Map(config.exempt.map((e) => [e.path, e]));
  for (const entry of config.exempt) {
    if (!read.has(entry.path)) { errors.push(`exemption ${entry.path} matches no scanned file`); continue; }
    const found = hitsByFile.get(entry.path)?.length ?? 0;
    if (found !== entry.count) errors.push(`exemption ${entry.path} covers ${entry.count} hit(s) but the file has ${found}`);
  }
  for (const dir of config.extraDirs) {
    if (!extraUsed.has(dir) && !SCOPE_DIRS.has(dir)) errors.push(`extraDirs ${dir} adds no file to the scan`);
  }
  const hits = [];
  let covered = 0;
  for (const [rel, found] of hitsByFile) {
    const entry = exempted.get(rel);
    if (entry && entry.count === found.length) covered += found.length;
    else for (const hit of found) hits.push({ path: rel, ...hit });
  }
  if (read.size === 0) errors.push("zero files scanned: a check governing nothing is never a pass");
  return { ok: !errors.length && !hits.length, errors, hits, scanned: read.size, byDir, binary, links, covered, source: listing.source };
}

export function main(argv = process.argv.slice(2)) {
  let root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  if (argv.length) {
    if (argv.length !== 2 || argv[0] !== "--root") { console.error("usage: node scripts/check-temp-paths.mjs [--root <repo>]"); return 2; }
    root = path.resolve(argv[1]);
  }
  let result;
  try { result = check(root); } catch (e) { console.error(`check-temp-paths: FAIL — ${e.message}`); return 1; }
  if (result.byDir) {
    const dirs = [...result.byDir].map(([name, n]) => `${name} ${n}`).join(", ");
    console.log(`check-temp-paths: scanned ${result.scanned} files (${result.source})${dirs ? `: ${dirs}` : ""}; not read: ${result.binary} binary, ${result.links} symlink; ${result.covered} hit(s) exempted`);
  }
  for (const hit of result.hits) console.error(`${hit.path}:${hit.line} ${hit.rule} ${hit.text}`);
  for (const error of result.errors) console.error(`check-temp-paths: ${error}`);
  if (!result.ok) {
    console.error(`check-temp-paths: FAIL — ${result.hits.length} unexempted hit(s), ${result.errors.length} other error(s). Fix the path so TMPDIR can move it, or add an entry with a reason to ${EXEMPTIONS_FILE}.`);
    return 1;
  }
  console.log("check-temp-paths: OK");
  return 0;
}

// realpath on both sides: a symlinked invocation path must not silently skip main() and exit 0.
const isMain = () => {
  if (!process.argv[1] || !existsSync(process.argv[1])) return false;
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (isMain()) process.exitCode = main();
