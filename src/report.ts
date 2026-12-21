import type { Result, Run } from "./model.js";
import { passed } from "./runner.js";

export function summarize({ results }: Run) {
  const count = (predicate: (result: Result) => boolean) => results.filter(predicate).length;
  return {
    total: results.length,
    passed: count(passed),
    storefrontDrift: count(r => r.storefrontStatus === "drift"),
    agentErrors: count(r => r.agentStatus === "unsupported" || r.agentStatus === "bad-citation"),
    unavailable: count(r => r.storefrontStatus === "unavailable" || r.agentStatus === "unavailable"),
    unscored: count(r => r.storefrontStatus === "unscored"),
    review: count(r => Boolean(r.review)),
  };
}

// Keep the artifact stable across repeated offline runs. No timestamps or output paths.
export function buildReport(run: Run) {
  const summary = summarize(run);
  return {
    schemaVersion: 1,
    mode: run.mode,
    ...(run.model === undefined ? {} : { model: run.model }),
    catalogVersion: run.catalogVersion,
    snapshot: run.snapshot,
    ok: summary.passed === summary.total && (run.evidenceCoverage?.ok ?? true),
    summary,
    results: run.results.map(result => ({ ...result, passed: passed(result) })),
    ...(run.evidenceCoverage && { evidenceCoverage: run.evidenceCoverage }),
  };
}

export type Report = ReturnType<typeof buildReport>;

export function expectedFact(result: Result): string {
  switch (result.scenario) {
    case "returns":
      return `change-of-mind returns ${result.expected ? "allowed" : "not allowed"}`;
    case "stock":
      return `${result.sku}, size ${result.size}, ${result.expected.replaceAll("_", " ")}`;
    case "customization":
      return `${result.sku}, size ${result.size}, personalization ${result.expected ? "available" : "unavailable"}`;
    case "shipping": {
      const { handling, transit } = result.expected;
      return `${result.sku}, ${result.region}, handling ${handling.join("-")} business days, transit ${transit.join("-")} business days (estimate only)`;
    }
    case "price": {
      const { currency, amountMinor } = result.expected;
      const digits = String(amountMinor).padStart(3, "0");
      return `${result.sku}, ${result.market} market, ${currency} ${digits.slice(0, -2)}.${digits.slice(-2)}`;
    }
  }
}
