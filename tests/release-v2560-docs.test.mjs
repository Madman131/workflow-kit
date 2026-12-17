// v2.56.0 KIT-ASK-ORDER: the version, the release note, and rule 8's ask order in templates/OWNER_COMMS.md.tmpl:
// open asks keep the order they were first asked in; a NEW ask goes at the end, never above an open one.
// Mutation proof: the last test restores the old sentence in a temp copy and runs this file's check against it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(KIT, p), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
const TMPL = "templates/OWNER_COMMS.md.tmpl";
// The Owner's approved sentence (global CLAUDE.md, 2026-12-17), with the owner's name as the template's placeholder.
const APPROVED = "- List every open ask once, in the order it was first asked: a NEW ask goes at the end, never above an open one. Tag each **NEW** or **open since <time>**. Number them 1, 2, 3 in every report, starting again at 1 each time; an answered ask drops out and the rest keep their order. {{OWNER_NAME}}'s reply uses the newest report's numbers. An open ask keeps its exact wording until {{OWNER_NAME}} answers it.";
const OLD = "- List every open ask once, NEW asks first, each tagged **NEW** or **open since <time>**. Number them 1, 2, 3 in every report, starting again at 1 each time; {{OWNER_NAME}}'s reply uses the newest report's numbers. An open ask keeps its exact wording until {{OWNER_NAME}} answers it.";

// The check, over template text: the approved sentence is present, whole, and no "NEW first" wording remains.
const check = (tmplText) => {
  const t = flat(tmplText);
  assert.ok(t.includes(APPROVED), "rule 8 carries the approved ask-order sentence word for word");
  assert.doesNotMatch(t, /NEW asks first|NEW first/, "no text puts a NEW ask above an open one");
  assert.equal(t.split("List every open ask once").length - 1, 1, "the ask-list sentence appears exactly once");
};

test("version is 2.56.0 everywhere", () => {
  assert.equal(read("VERSION").trim(), "2.56.0");
  assert.equal(JSON.parse(read("package.json")).version, "2.56.0");
  assert.match(read("README.md"), /^# workflow-kit — v2\.56\.0$/m);
});

test("the template carries the approved sentence and no NEW-first wording", () => {
  check(read(TMPL));
});

test("the release note states the order, and the older notes stay as history", () => {
  const r = flat(read("README.md"));
  const i = r.indexOf("## What's new in v2.56.0"), j = r.indexOf("## What's new in v2.55.0");
  assert.ok(i >= 0 && j > i);
  const n = r.slice(i, j);
  assert.match(n, /a NEW ask goes at the end, never above an open one/);
  assert.match(n, /an answered ask drops out and the rest keep their order/);
  assert.match(n, /No hook changes/);
  assert.ok(r.includes("NEW first, each tagged"), "the v2.50.0 note is kept as history");
});

test("phrase-mutation proof: the old sentence in a copy makes the check fail", () => {
  const good = read(TMPL);
  const flatGood = flat(good);
  assert.ok(flatGood.includes(APPROVED));
  // restore the old sentence (as the flattened text) and run the same check
  assert.throws(() => check(flatGood.replace(APPROVED, OLD)), /approved ask-order sentence|NEW ask above/);
  // a partial regression: keep the approved text but append an old-style clause elsewhere
  assert.throws(() => check(good + "\nList NEW first.\n"), /NEW ask above/);
  // an open ask allowed to move: drop the "keep their order" clause
  assert.throws(() => check(flatGood.replace("and the rest keep their order", "")), /approved ask-order sentence/);
  // a duplicate of the sentence
  assert.throws(() => check(good + "\n" + APPROVED.replace("- List", "- List") + "\n"), /exactly once/);
});
