#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { scenarios } from "./model.js";
import { runDemo, runLive } from "./runner.js";
import { createLiveAdapter } from "./live.js";
import { createCodexAdapter } from "./codex.js";
import { buildReport } from "./report.js";
import { renderHtml } from "./html.js";
import { formatReport } from "./terminal.js";

const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
const args = process.argv.slice(2);

if (args.length === 1 && (args[0] === "--version" || args[0] === "-v")) {
  console.log(packageJson.version);
} else if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
  console.log(`shopping-agent-testkit ${packageJson.version}

Usage: shopping-agent-testkit demo [--scenario ${scenarios.join("|")}] [--stale]
                                  [--json] [--report-dir <path>] [--evidence-coverage]
                                  [--fixtures-dir <path> | --live --model <id> [--base-url <url>]
                                   | --live --codex [--model <id>]]
       shopping-agent-testkit --help | --version

Replay returns, stock, price, shipping and customization questions against two local storefronts.
Use --scenario to run just one question.
Use --evidence-coverage to add four offline variant price cases to the full or price demo (exit 1).
Use --fixtures-dir to replay a local fixture directory in place of the built-in fixtures.
Use --stale to demonstrate one outdated Brook Studio policy (exit 1).
Use --json for machine-readable output on stdout.
Use --report-dir to write report.json and report.html, including failed checks.
Use --live --model to call a Chat Completions model per check (may incur charges).
The default endpoint uses OPENAI_API_KEY. Other endpoints use SHOPPING_AGENT_API_KEY.
Use --live --codex to run the signed-in Codex CLI once per check (uses Codex allowance).`);
} else if (args[0] === "demo") {
  try {
    const { values } = parseArgs({
      args: args.slice(1),
      options: {
        stale: { type: "boolean" }, scenario: { type: "string" },
        json: { type: "boolean" }, "report-dir": { type: "string" },
        "fixtures-dir": { type: "string" },
        "evidence-coverage": { type: "boolean" },
        live: { type: "boolean" }, codex: { type: "boolean" },
        model: { type: "string" }, "base-url": { type: "string" },
      },
    });
    const scenario = scenarios.find(key => key === values.scenario);
    if (values.scenario !== undefined && !scenario) {
      throw new Error(`Unknown scenario. Choose ${scenarios.join(" or ")}.`);
    }
    const directory = values["report-dir"];
    if (directory !== undefined && !directory.trim()) throw new Error("A report directory is required.");
    const fixtures = values["fixtures-dir"];
    if (fixtures !== undefined && !fixtures.trim()) throw new Error("--fixtures-dir requires a directory.");
    if (fixtures && values.live) throw new Error("--fixtures-dir is only available for offline replay.");
    if (values["evidence-coverage"] && values.live) {
      throw new Error("--evidence-coverage is only available for offline replay.");
    }
    if (values.codex && !values.live) throw new Error("--codex requires --live.");
    if (values.codex && values["base-url"] !== undefined) throw new Error("--codex cannot be used with --base-url.");
    if (!values.live && (values.model !== undefined || values["base-url"] !== undefined)) {
      throw new Error("--model and --base-url require --live.");
    }
    const snapshot = values.stale ? "stale" : "clean";
    const provider = values.live && (values.codex
      ? createCodexAdapter(values.model)
      : createLiveAdapter(values.model, values["base-url"]));
    const run = provider
      ? await runLive(snapshot, { scenario, ...provider })
      : runDemo(snapshot, {
          scenario,
          evidenceCoverage: values["evidence-coverage"],
          read: fixtures ? path => readFileSync(join(fixtures, path), "utf8") : undefined,
        });
    const report = buildReport(run);
    const json = values.json || directory ? JSON.stringify(report, null, 2) : "";
    if (directory) {
      const html = renderHtml(report);
      mkdirSync(directory, { recursive: true });
      writeFileSync(join(directory, "report.json"), json + "\n", "utf8");
      writeFileSync(join(directory, "report.html"), html, "utf8");
    }
    console.log(values.json ? json : formatReport(run));
    if (directory && !values.json) console.log(`\nReports written to ${join(directory, "report.html")} and ${join(directory, "report.json")}`);
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    console.error("Could not run demo.", error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
} else {
  console.error(`Unknown command or option. Run "shopping-agent-testkit --help" for usage.`);
  process.exitCode = 2;
}
