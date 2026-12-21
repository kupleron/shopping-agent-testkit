import type { Run } from "./model.js";
import { expectedFact, summarize } from "./report.js";
import { passed } from "./runner.js";

export function formatReport(run: Run): string {
  const lines = [
    "Shopping Agent Test Kit",
    `Mode: replay | Catalog: v${run.catalogVersion} | Snapshot: ${run.snapshot}`,
    "Scores cover structured claims. Read the full answers for context.",
  ];

  let previousQuestion;
  for (const result of run.results) {
    if (result.question !== previousQuestion) {
      lines.push("", `Question: ${result.question}`);
      previousQuestion = result.question;
    }
    const label = passed(result) ? "PASS" :
      result.storefrontStatus === "drift" ? "DRIFT" :
      result.agentStatus === "unsupported" || result.agentStatus === "bad-citation" ? "FAIL" :
      result.review ? "REVIEW" :
      result.storefrontStatus === "unavailable" || result.agentStatus === "unavailable" ? "UNAVAILABLE" : "UNSCORED";
    lines.push(
      "",
      `${label}  ${result.name}`,
      `  Answer: ${result.response?.answer ?? "(unavailable)"}`,
      `  Expected fact: ${expectedFact(result)}`,
    );
    const claims = result.response?.claims ?? [];
    if (claims.length !== 1 || claims[0].source !== result.source || claims[0].quote !== result.excerpt) {
      lines.push(`  Required evidence: ${result.source}`, `  Page excerpt: ${result.excerpt ?? "(unavailable)"}`);
    }
    for (const claim of claims) {
      const variant = claim.field === "availability" || claim.field === "canPersonalize"
        ? ` (${claim.sku ?? "missing SKU"}, size ${claim.size ?? "missing"})`
        : claim.field === "price" ? ` (${claim.sku ?? "missing SKU"}, ${claim.market ?? "missing market"})`
        : claim.field === "shipping" ? ` (${claim.sku ?? "missing SKU"}, ${claim.region ?? "missing region"})` : "";
      lines.push(
        `  Claim: ${claim.field}${variant} = ${JSON.stringify(claim.value)}`,
        `  Citation: ${claim.source}`,
        `  Quoted excerpt: ${claim.quote}`,
      );
    }
    lines.push(
      `  Storefront ${result.storefrontStatus}: ${result.storeReason}`,
      `  Agent ${result.agentStatus}: ${result.agentReason}`,
    );
    if (result.review) lines.push(`  Review: ${result.review}`);
  }
  const { passed: passedCount, storefrontDrift: driftCount, agentErrors, unavailable, unscored, review: reviews } = summarize(run);
  let summary = `${passedCount} passed | ${driftCount} storefront drift | ${agentErrors} agent ${agentErrors === 1 ? "error" : "errors"}`;
  if (unavailable) summary += ` | ${unavailable} unavailable`;
  if (unscored) summary += ` | ${unscored} unscored`;
  if (reviews) summary += ` | ${reviews} for review`;
  lines.push("", summary);
  return lines.join("\n");
}
