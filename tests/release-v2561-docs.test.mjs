// v2.56.1 KIT-BRIEF-RUNG-SEND: the version, the release note, and the BINDINGS sentence that says which
// `…send_message` calls owe the rung. The hook behaviour is tested in brief-rung.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(KIT, p), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
const SENTENCE = "brief writes and worker-dispatch sends (a `…send_message` tool addressed to a `session_id`) need a fresh verification sidecar naming this session and dispatch.";
const check = (text) => assert.ok(flat(text).includes(SENTENCE), "BINDINGS says which sends owe the rung");

test("version is 2.56.1 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.56.1");
  assert.equal(JSON.parse(read("package.json")).version, "2.56.1");
  assert.match(read("README.md"), /^# workflow-kit — v2\.56\.1$/m);
});

test("the release note states the rule", () => {
  const r = flat(read("README.md"));
  const i = r.indexOf("## What's new in v2.56.1"), j = r.indexOf("## What's new in v2.56.0");
  assert.ok(i >= 0 && j > i);
  const n = r.slice(i, j);
  assert.match(n, /a worker dispatch only when its input names a session/);
  assert.match(n, /a missing or non-object input, still deny/);
});

test("the BINDINGS template carries the sentence, and the old wording fails the check", () => {
  const good = read("templates/BINDINGS.md.tmpl");
  check(good);
  assert.throws(() => check(flat(good).replace("a `…send_message` tool addressed to a `session_id`", "a tool named `…send_message`")),
    /which sends owe the rung/);
});
