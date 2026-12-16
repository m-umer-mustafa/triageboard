import test from "node:test";
import assert from "node:assert/strict";
import { findDuplicates, pickLabels, priorityFor, rankBetween, suggestSubtasks } from "../src/lib/triage.js";

test("priority rules explain themselves", () => {
  assert.equal(priorityFor("Checkout fails for all users after deploy").priority, "urgent");
  assert.equal(priorityFor("App crashes when I open settings").priority, "high");
  assert.equal(priorityFor("Typo on the pricing page").priority, "low");
  assert.equal(priorityFor("Add an export button").priority, "medium");
  assert.equal(priorityFor("Add rate limiting", ["security"]).priority, "high");
  assert.match(priorityFor("Production is down").reason, /every user/);
});

test("labels combine similarity with lexical cues and allow a close second", () => {
  // Order of LABELS: bug, feature, performance, security, ui/ux, docs, infra
  const sims = [0.38, 0.2, 0.42, 0.1, 0.1, 0.05, 0.1];
  const labels = pickLabels(sims, "the search page is slow and throws an error").map((l) => l.label);
  assert.deepEqual(labels, ["performance", "bug"]);
  assert.deepEqual(pickLabels([0.1, 0.5, 0.1, 0.1, 0.1, 0.1, 0.1], "something").map((l) => l.label), ["feature"]);
});

test("duplicates are issues above the similarity threshold, best first", () => {
  const unit = (x, y) => {
    const n = Math.hypot(x, y);
    return [x / n, y / n];
  };
  const issues = [
    { _id: "a", number: 1, title: "A", embedding: unit(1, 0.1) },
    { _id: "b", number: 2, title: "B", embedding: unit(0, 1) },
    { _id: "c", number: 3, title: "C", embedding: unit(1, 0.4) },
  ];
  const d = findDuplicates(unit(1, 0.05), issues);
  assert.deepEqual(d.map((x) => x.number), [1, 3]);
});

test("subtasks come from bullet points when the description has them", () => {
  const s = suggestSubtasks("Export CSV", "Plan:\n- Add a button\n- Stream the file\n- Add columns", ["feature"]);
  assert.deepEqual(s, ["Add a button", "Stream the file", "Add columns"]);
  assert.equal(suggestSubtasks("Login crash", "", ["bug"])[0], "Reproduce it locally and note the exact steps");
});

test("fractional ranks slot between neighbours", () => {
  assert.equal(rankBetween(1000, 2000), 1500);
  assert.equal(rankBetween(null, 1000), 0);
  assert.equal(rankBetween(3000, null), 4000);
  assert.equal(rankBetween(null, null), 1000);
});
