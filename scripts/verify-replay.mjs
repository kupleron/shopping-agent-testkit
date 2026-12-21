import assert from "node:assert/strict";

// The release fixture is intentionally fixed. A missing scenario must fail CI
// even when every remaining check passes.
const required = ["returns", "stock", "price", "shipping", "customization"]
  .flatMap(scenario => ["alder", "brook"].map(store => `${scenario}/${store}`));

export function verifyReplay(snapshot, exitCode, report) {
  assert.ok(snapshot === "clean" || snapshot === "stale");
  const stale = snapshot === "stale";
  assert.equal(exitCode, stale ? 1 : 0, `Unexpected ${snapshot} CLI exit code ${exitCode}`);
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.mode, "replay");
  assert.equal(report.snapshot, snapshot);
  assert.equal(report.ok, !stale);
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
