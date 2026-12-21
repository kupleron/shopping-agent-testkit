import test from "node:test";
import assert from "node:assert/strict";
import { runDemo } from "../dist/runner.js";
import { buildReport } from "../dist/report.js";
import { verifyReplay } from "../scripts/verify-replay.mjs";

const clean = () => buildReport(runDemo("clean"));
const stale = () => buildReport(runDemo("stale"));

test("accepts the clean replay", () => {
  assert.equal(verifyReplay("clean", 0, clean()), undefined);
});

test("accepts the expected stale storefront drift", () => {
  assert.equal(verifyReplay("stale", 1, stale()), undefined);
});

test("rejects incorrect exit codes and snapshot labels", () => {
  assert.throws(() => verifyReplay("clean", 1, clean()));
  assert.throws(() => verifyReplay("stale", 0, stale()));
  assert.throws(() => verifyReplay("clean", 0, { ...clean(), snapshot: "stale" }));
});

test("rejects wrong counts and duplicate case pairs", () => {
  const report = clean();
  assert.throws(() => verifyReplay("clean", 0, { ...report, summary: { ...report.summary, total: 9 } }));
  assert.throws(() => verifyReplay("clean", 0, { ...report, results: [...report.results, report.results[0]] }));
  report.results[1] = report.results[0];
  assert.throws(() => verifyReplay("clean", 0, report), /repeated check/);
});

test("rejects a clean run with failures", () => {
  const report = clean();
  report.results[0].passed = false;
  assert.throws(() => verifyReplay("clean", 0, report));
});

test("rejects stale drift assigned to the wrong storefront or scenario", () => {
  for (const mutate of [
    row => { row.storefront = "alder"; },
    row => { row.scenario = "stock"; },
  ]) {
    const report = stale();
    mutate(report.results.find(row => !row.passed));
    assert.throws(() => verifyReplay("stale", 1, report));
  }
});

test("rejects unsupported, unscored, or review-needed stale agent answers", () => {
  for (const mutate of [
    row => { row.agentStatus = "unsupported"; },
    row => { row.agentStatus = "unscored"; },
    row => { row.review = "Review answer"; },
  ]) {
    const report = stale();
    mutate(report.results.find(row => !row.passed));
    assert.throws(() => verifyReplay("stale", 1, report));
  }
});
