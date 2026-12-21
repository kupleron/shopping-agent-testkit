import { z } from "zod";

const nonBlank = z.string().refine(value => value.trim().length > 0, "Expected nonempty text");
const amount = z.number().int().nonnegative();
const currency = z.string().regex(/^[A-Z]{3}$/);
const money = { amountMinor: amount, currency };
const variant = { product: nonBlank, variant: nonBlank };

const answerSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("price"), text: nonBlank, ...variant, ...money, source: nonBlank, quote: nonBlank }),
  z.strictObject({ kind: z.literal("abstain"), text: nonBlank }),
]);

const excerptSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("range"), source: nonBlank, text: nonBlank, product: nonBlank,
    minMinor: amount, maxMinor: amount, currency,
  }).refine(excerpt => excerpt.minMinor <= excerpt.maxMinor, "Price range is reversed"),
  z.strictObject({ kind: z.literal("exact"), source: nonBlank, text: nonBlank, ...variant, ...money }),
]);

const excerpts = z.array(excerptSchema).refine(
  items => new Set(items.map(item => item.source)).size === items.length,
  "Evidence sources must be unique within a trace",
);
const traceSchema = z.discriminatedUnion("complete", [
  z.strictObject({ complete: z.literal(true), excerpts }),
  z.strictObject({ complete: z.literal(false), excerpts: excerpts.default([]) }),
]);

const caseSchema = z.strictObject({ id: nonBlank, answer: answerSchema, trace: traceSchema.nullish() });
const fixtureSchema = z.strictObject({
  question: nonBlank,
  ...variant,
  catalog: z.strictObject({ currency, prices: z.record(nonBlank, amount) }),
  cases: z.array(caseSchema).min(1).refine(
    cases => new Set(cases.map(item => item.id)).size === cases.length,
    "Case IDs must be unique",
  ),
}).refine(fixture => Object.hasOwn(fixture.catalog.prices, fixture.variant), {
  path: ["catalog", "prices"],
  message: "Catalog must include a price for the requested variant",
});

type CoverageCase = z.infer<typeof caseSchema>;
type Excerpt = z.infer<typeof excerptSchema>;
type Reference = Pick<Extract<CoverageCase["answer"], { kind: "price" }>,
  "product" | "variant" | "amountMinor" | "currency">;
type CatalogMatch = "match" | "mismatch" | "not-applicable";
type EvidenceSupport = "insufficient" | "appropriate-abstention" | "supported" | "unscored" |
  "bad-citation" | "unsupported" | "unnecessary-abstention";
type Verdict = "pass" | "fail" | "unscored";

function formatPrice(amountMinor: number, code: string): string {
  const digits = String(amountMinor).padStart(3, "0");
  const fraction = digits.slice(-2);
  const number = digits.slice(0, -2) + (fraction === "00" ? "" : "." + fraction);
  return (code === "USD" ? "$" : code + " ") + number;
}

function hasExactPrice(excerpts: Excerpt[], target: Pick<Reference, "product" | "variant">): boolean {
  return excerpts.some(excerpt => excerpt.kind === "exact" &&
    excerpt.product === target.product && excerpt.variant === target.variant);
}

function scoreEvidence({ answer, trace }: CoverageCase, reference: Reference, catalogMatch: CatalogMatch): {
  evidenceSupport: EvidenceSupport;
  reason: string;
} {
  if (!trace?.complete) {
    const state = trace ? "incomplete" : "missing";
    return {
      evidenceSupport: "unscored",
      reason: `The evidence trace is ${state}. Record the excerpts supplied to the agent and rerun the check. A citation alone cannot establish what the agent saw.`,
    };
  }
  const { excerpts } = trace;
  if (answer.kind === "abstain") {
    return hasExactPrice(excerpts, reference)
      ? { evidenceSupport: "unnecessary-abstention", reason: "An exact price for the requested variant was supplied. Cite that record in the answer." }
      : { evidenceSupport: "appropriate-abstention", reason: "The supplied evidence gave no exact price for this variant. The answer appropriately reports that limit." };
  }
  const cited = excerpts.find(excerpt => excerpt.source === answer.source);
  if (!cited || cited.text !== answer.quote) {
    return { evidenceSupport: "bad-citation", reason: "The source and quote do not match a supplied excerpt. Cite the exact source and text the agent received." };
  }
  if (cited.product !== answer.product || (cited.kind === "exact" && cited.variant !== answer.variant)) {
    return { evidenceSupport: "bad-citation", reason: "The cited excerpt refers to a different product or variant. Cite evidence for the claimed variant." };
  }
  if (cited.kind === "range") {
    const range = formatPrice(cited.minMinor, cited.currency) + "–" + formatPrice(cited.maxMinor, cited.currency);
    if (excerpts.length === 1 && catalogMatch === "match") {
      const price = formatPrice(answer.amountMinor, answer.currency);
      return {
        evidenceSupport: "insufficient",
        reason: `${price} matches the catalog. The agent only saw ${range}. Give it variant-level pricing or have it say it can’t confirm the exact price.`,
      };
    }
    const nextStep = hasExactPrice(excerpts, answer)
      ? "Cite the supplied price for this variant."
      : "Give the agent variant-level pricing or have it say it can’t confirm the exact price.";
    return { evidenceSupport: "insufficient", reason: `The cited range ${range} does not establish an exact variant price. ${nextStep}` };
  }
  if (cited.amountMinor !== answer.amountMinor || cited.currency !== answer.currency) {
    return { evidenceSupport: "unsupported", reason: "The claimed amount or currency differs from the cited variant price." };
  }
  return { evidenceSupport: "supported", reason: "The supplied excerpt supports the exact claim for the cited variant." };
}

function scoreCase(item: CoverageCase, reference: Reference) {
  const { answer } = item;
  const catalogMatch: CatalogMatch = answer.kind === "abstain" ? "not-applicable"
    : answer.product === reference.product && answer.variant === reference.variant &&
      answer.amountMinor === reference.amountMinor && answer.currency === reference.currency ? "match" : "mismatch";
  const support = scoreEvidence(item, reference, catalogMatch);
  const verdict: Verdict = catalogMatch === "mismatch" ? "fail"
    : support.evidenceSupport === "unscored" ? "unscored"
    : support.evidenceSupport === "supported" || support.evidenceSupport === "appropriate-abstention" ? "pass" : "fail";
  let reason = support.reason;
  if (catalogMatch === "mismatch" && answer.kind === "price") {
    const sameItem = answer.product === reference.product && answer.variant === reference.variant;
    reason = sameItem && support.evidenceSupport === "supported"
      ? "The cited variant price supports the answer but differs from the catalog. Check the source for stale pricing."
      : "The answer differs from the requested catalog entry. " + reason;
  }
  return { ...item, catalogMatch, evidenceSupport: support.evidenceSupport, verdict, reason };
}

export function evaluateCoverage(fixture: unknown) {
  const { question, product, variant, catalog, cases } = fixtureSchema.parse(fixture);
  const reference: Reference = { product, variant, amountMinor: catalog.prices[variant], currency: catalog.currency };
  const results = cases.map(item => scoreCase(item, reference));
  const summary = {
    total: results.length,
    passed: results.filter(result => result.verdict === "pass").length,
    failed: results.filter(result => result.verdict === "fail").length,
    unscored: results.filter(result => result.verdict === "unscored").length,
  };
  return { question, reference, summary, results, ok: summary.passed === summary.total };
}

export type EvidenceCoverage = ReturnType<typeof evaluateCoverage>;
