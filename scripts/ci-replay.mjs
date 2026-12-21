import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { verifyReplay } from "./verify-replay.mjs";

// Always attempt both runs so a regression in one doesn't hide the other report.
for (const snapshot of ["clean", "stale"]) {
  try {
    const directory = `reports/${snapshot}`;
    const args = ["dist/cli.js", "demo", "--json", "--report-dir", directory];
    if (snapshot === "stale") args.push("--stale");
    const result = spawnSync(process.execPath, args, { encoding: "utf8" });
    if (result.error) throw result.error;
    if (result.stderr) process.stderr.write(result.stderr);
    if (!result.stdout) throw new Error(`No JSON output (exit ${result.status})`);
    const report = JSON.parse(result.stdout);
    assert.deepEqual(JSON.parse(readFileSync(`${directory}/report.json`, "utf8")), report);
    assert.match(readFileSync(`${directory}/report.html`, "utf8"), /<!doctype html>/i);
    verifyReplay(snapshot, result.status, report);
    console.log(`${snapshot}: ${report.summary.passed}/${report.summary.total} passed, ${report.summary.storefrontDrift} expected drift.`);
  } catch (error) {
    console.error(`${snapshot} replay failed:`, error);
    process.exitCode = 1;
  }
}
