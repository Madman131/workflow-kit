// v2.53.0 KIT-RULE-1: the version, the release note, and the sentences the Owner approved. The doctrine pins live in gating-doctrine.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(KIT, p), "utf8");
const flat = (p) => read(p).replace(/\s+/g, " ");

test("version is 2.53.0 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.53.0");
  assert.equal(JSON.parse(read("package.json")).version, "2.53.0");
  assert.match(read("README.md"), /^# workflow-kit — v2\.53\.0$/m);
});

test("the release note states the rule, the stakes, the two-review stop and the adopter step", () => {
  const r = flat("README.md");
  assert.ok(r.indexOf("## What's new in v2.53.0") < r.indexOf("## What's new in v2.52.0"));
  const n = r.slice(r.indexOf("## What's new in v2.53.0"), r.indexOf("## What's new in v2.52.0"));
  assert.match(n, /ordinary month/);
  assert.match(n, /strict list/);
  assert.match(n, /fine to lose once in a while, and what is never fine/);
  assert.match(n, /Two failed reviews stop the work/);
  assert.match(n, /"leave it" first/);
  assert.match(n, /No `settings\.json` change/);
  assert.match(n, /`core\/ARTIFACT_CLASS\.md`/);
  assert.match(n, /keeping the repo's model binding/);
});

test("the kit's stakes line ships in the BINDINGS template and the leave-it-first sentence in OWNER_COMMS", () => {
  const b = flat("templates/BINDINGS.md.tmpl");
  assert.match(b, /\*\*Fine once in a while:\*\* \{\{FINE_TO_LOSE\}\}/);
  assert.match(b, /\*\*Never fine:\*\* money or trades, someone else getting in, a wrong message sent or thing deleted for the Owner, saved memories and files\./);
  assert.match(flat("templates/OWNER_COMMS.md.tmpl"), /A proposal to fix something offers "leave it" first, with how often it would happen; the push ask lists what was left\./);
});
