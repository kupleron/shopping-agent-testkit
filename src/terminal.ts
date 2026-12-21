import type { Run } from "./model.js";
import { expectedFact, summarize } from "./report.js";
import { passed } from "./runner.js";

function safeTerminal(value: string): string {
  return value.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, character => {
    if (character === "\n" || character === "\r" || character === "\t") return " ";
    return "\\u{" + character.charCodeAt(0).toString(16) + "}";
  });
}

export function formatReport(run: Run): string {
  const safe = run.mode === "live";
  const display = (value: string) => safe ? safeTerminal(value) : value;
  const lines = [
    "Shopping Agent Test Kit",
    `Mode: ${run.mode}${run.model ? ` · Model: ${display(run.model)}` : ""} | Catalog: v${run.catalogVersion} | Snapshot: ${run.snapshot}`,
    "Scores cover structured claims. Read the full answers for context.",
  ];

  let previousQuestion;
  for (const result of run.results) {
    if (result.question !== previousQuestion) {
      lines.push("", `Question: ${display(result.question)}`);
      previousQuestion = result.question;
    }
    const label = passed(result) ? "PASS" :
      result.storefrontStatus === "drift" ? "DRIFT" :
      result.agentStatus === "unsupported" || result.agentStatus === "bad-citation" ? "FAIL" :
      result.review ? "REVIEW" :
      result.storefrontStatus === "unavailable" || result.agentStatus === "unavailable" ? "UNAVAILABLE" : "UNSCORED";
    lines.push(
      "",
      `${label}  ${display(result.name)}`,
      `  Answer: ${display(result.response?.answer ?? "(unavailable)")}`,
      `  Expected fact: ${display(expectedFact(result))}`,
    );
    const claims = result.response?.claims ?? [];
    if (claims.length !== 1 || claims[0].source !== result.source || claims[0].quote !== result.excerpt) {
      lines.push(`  Required evidence: ${display(result.source)}`, `  Page excerpt: ${display(result.excerpt ?? "(unavailable)")}`);
    }
    for (const claim of claims) {
      const variant = claim.field === "availability" || claim.field === "canPersonalize"
        ? ` (${claim.sku ?? "missing SKU"}, size ${claim.size ?? "missing"})`
        : claim.field === "price" ? ` (${claim.sku ?? "missing SKU"}, ${claim.market ?? "missing market"})`
        : claim.field === "shipping" ? ` (${claim.sku ?? "missing SKU"}, ${claim.region ?? "missing region"})` : "";
      lines.push(
        `  Claim: ${display(claim.field + variant)} = ${display(JSON.stringify(claim.value) ?? "missing")}`,
        `  Citation: ${display(claim.source)}`,
        `  Quoted excerpt: ${display(claim.quote)}`,
      );
    }
    lines.push(
      `  Storefront ${result.storefrontStatus}: ${display(result.storeReason)}`,
      `  Agent ${result.agentStatus}: ${display(result.agentReason)}`,
    );
    if (result.review) lines.push(`  Review: ${display(result.review)}`);
  }
  const { passed: passedCount, storefrontDrift: driftCount, agentErrors, unavailable, unscored, review: reviews } = summarize(run);
  let summary = `${passedCount} passed | ${driftCount} storefront drift | ${agentErrors} agent ${agentErrors === 1 ? "error" : "errors"}`;
  if (unavailable) summary += ` | ${unavailable} unavailable`;
  if (unscored) summary += ` | ${unscored} unscored`;
  if (reviews) summary += ` | ${reviews} for review`;
  lines.push("", summary);
  if (run.evidenceCoverage) {
    const { question, reference, results, summary } = run.evidenceCoverage;
    lines.push("", "Evidence coverage", safeTerminal(question),
      `Catalog: ${safeTerminal(reference.product)} · ${safeTerminal(reference.variant)} · ${reference.currency} ${(reference.amountMinor / 100).toFixed(2)}`);
    for (const row of results) {
      lines.push("", `${row.verdict.toUpperCase()}  ${safeTerminal(row.id)}`,
        `  Answer: ${safeTerminal(row.answer.text)}`,
        `  Catalog match: ${row.catalogMatch} | Evidence support: ${row.evidenceSupport}`,
        `  ${safeTerminal(row.reason)}`);
      if (row.answer.kind === "price") {
        lines.push(`  Citation: ${safeTerminal(row.answer.source)} · ${safeTerminal(row.answer.quote)}`);
      }
    }
    lines.push("", `Evidence coverage: ${summary.passed} passed | ${summary.failed} failed | ${summary.unscored} unscored`);
  }
  return lines.join("\n");
}
