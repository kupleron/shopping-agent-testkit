import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { verifyReplay } from "./verify-replay.mjs";

// Generate each report even when another profile fails.
for (const profile of ["clean", "stale", "coverage"]) {
  try {
    const directory = `reports/${profile}`;
    const args = ["dist/cli.js", "demo", "--json", "--report-dir", directory];
    if (profile === "stale") args.push("--stale");
    if (profile === "coverage") args.push("--evidence-coverage");
    const result = spawnSync(process.execPath, args, { encoding: "utf8" });
    if (result.error) throw result.error;
    if (result.stderr) process.stderr.write(result.stderr);
    if (!result.stdout) throw new Error(`No JSON output (exit ${result.status})`);
    const report = JSON.parse(result.stdout);
    assert.deepEqual(JSON.parse(readFileSync(`${directory}/report.json`, "utf8")), report);
    const html = readFileSync(`${directory}/report.html`, "utf8");
    assert.match(html, /<!doctype html>/i);
    verifyReplay(profile, result.status, report);
    if (profile === "coverage") {
      assert.match(html, /Evidence coverage/);
      const { passed, failed, unscored } = report.evidenceCoverage.summary;
      console.log(`coverage: ${passed} passed, ${failed} expected failure, ${unscored} unscored.`);
    } else {
      console.log(`${profile}: ${report.summary.passed}/${report.summary.total} passed, ${report.summary.storefrontDrift} expected drift.`);
    }
  } catch (error) {
    console.error(`${profile} replay failed:`, error);
    process.exitCode = 1;
  }
}
