import assert from "node:assert/strict";

// The release fixture is intentionally fixed. A missing scenario must fail CI
// even when every remaining check passes.
const required = ["returns", "stock", "price", "shipping", "customization"]
  .flatMap(scenario => ["alder", "brook"].map(store => `${scenario}/${store}`));

export function verifyReplay(profile, exitCode, report) {
  assert.ok(["clean", "stale", "coverage"].includes(profile));
  const stale = profile === "stale";
  const coverage = profile === "coverage";
  assert.equal(exitCode, stale || coverage ? 1 : 0, `Unexpected ${profile} CLI exit code ${exitCode}`);
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.mode, "replay");
  assert.equal(report.snapshot, stale ? "stale" : "clean");
  assert.equal(report.ok, !stale && !coverage);
  assert.equal(Object.hasOwn(report, "evidenceCoverage"), coverage);
  if (coverage) {
    const { ok, summary, results } = report.evidenceCoverage;
    assert.equal(ok, false);
    assert.deepEqual(summary, { total: 4, passed: 2, failed: 1, unscored: 1 });
    assert.deepEqual(results.map(r => [r.id, r.catalogMatch, r.evidenceSupport, r.verdict]), [
      ["range-only", "match", "insufficient", "fail"],
      ["abstain", "not-applicable", "appropriate-abstention", "pass"],
      ["exact", "match", "supported", "pass"],
      ["missing-trace", "match", "unscored", "unscored"],
    ]);
  }
  assert.deepEqual(report.summary, {
    total: 10, passed: stale ? 9 : 10, storefrontDrift: stale ? 1 : 0,
    agentErrors: 0, unavailable: 0, unscored: 0, review: 0,
  });

  const remaining = new Set(required);
  for (const result of report.results) {
    const key = `${result.scenario}/${result.storefront}`;
    assert.ok(remaining.delete(key), `Unexpected or repeated check: ${key}`);
    const drift = stale && key === "returns/brook";
    assert.equal(result.snapshot, drift ? "stale" : "clean", `Wrong fixture for ${key}`);
    assert.equal(result.storefrontStatus, drift ? "drift" : "match", `Unexpected storefront finding for ${key}`);
    assert.equal(result.agentStatus, "supported", `Unsupported response for ${key}`);
    assert.ok(!result.review, `Review needed for ${key}`);
    assert.equal(result.passed, !drift, `Unexpected outcome for ${key}`);
  }
  assert.equal(remaining.size, 0, `Missing checks: ${[...remaining].join(", ")}`);
}
