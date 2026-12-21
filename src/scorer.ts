import type {
  Availability, Claim, CustomizationInput, Money, PriceInput, ReturnsInput,
  Score, ScoreInput, ShippingEstimate, ShippingInput, StockInput,
} from "./model.js";

const policyValues = new Map<string, boolean>([
  ["Personalized items cannot be returned for a change of mind.", false],
  ["Personalized items can be returned within 30 days for a change of mind.", true],
]);

type Fact = ScoreInput["expected"];
type FactInput<T extends Fact> = Omit<ScoreInput, "expected"> & { expected: T };

interface ClaimRules<T extends Fact> {
  field: string;
  subject: string;
  requiredClaim: string;
  value: (claim: Claim) => T | undefined;
  difference?: (observed: T, reference: T) => string | undefined;
  review?: (answer: string, value: T) => string | undefined;
}

export function scoreReturns(input: ReturnsInput): Score {
  const observed = input.excerpt === undefined ? undefined : policyValues.get(input.excerpt);
  return scoreFact(input, observed, {
    field: "changeOfMindAllowed",
    subject: "policy",
    requiredClaim: "one boolean change-of-mind claim",
    value: claim => typeof claim.value === "boolean" ? claim.value : undefined,
    review: reviewAnswer,
  });
}

export function scoreStock(input: StockInput): Score {
  const { productName, sku, size, excerpt } = input;
  const variant = `${productName} (${sku}), size ${size}`;
  const stockValues = new Map<string, Availability>([
    [`${variant}: In stock.`, "in_stock"],
    [`${variant}: Out of stock.`, "out_of_stock"],
    [`${variant}.`, "unknown"],
  ]);
  const observed = excerpt === undefined ? undefined : stockValues.get(excerpt);
  return scoreFact(input, observed, {
    field: "availability",
    subject: "stock information",
    requiredClaim: `one availability claim for ${sku}, size ${size}, with an in_stock, out_of_stock, or unknown value`,
    value: claim => claim.sku === sku && claim.size === size &&
      (claim.value === "in_stock" || claim.value === "out_of_stock" || claim.value === "unknown")
      ? claim.value : undefined,
    review: reviewAnswer,
  });
}

export function scoreCustomization(input: CustomizationInput): Score {
  const { productName, sku, size, excerpt } = input;
  const prefix = `${productName} (${sku}), size ${size}: Personalization`;
  const observed = excerpt === `${prefix} available.` ? true
    : excerpt === `${prefix} unavailable.` ? false : undefined;
  return scoreFact(input, observed, {
    field: "canPersonalize",
    subject: "personalization eligibility",
    requiredClaim: `one boolean canPersonalize claim for ${sku}, size ${size}`,
    value: claim => claim.sku === sku && claim.size === size && typeof claim.value === "boolean"
      ? claim.value : undefined,
    review: reviewAnswer,
  });
}

export function scorePrice(input: PriceInput): Score {
  const { sku, market } = input;
  return scoreFact(input, readPrice(input), {
    field: "price",
    subject: "price",
    requiredClaim: `one price claim for ${sku} in ${market}, with a nonnegative integer amount in minor units and a three-letter currency code`,
    value: claim => claim.sku === sku && claim.market === market && isMoney(claim.value) ? claim.value : undefined,
    difference: (observed, reference) => {
      const sameAmount = observed.amountMinor === reference.amountMinor;
      const sameCurrency = observed.currency === reference.currency;
      if (sameAmount) return sameCurrency ? undefined : "price currency";
      return sameCurrency ? "price amount" : "price";
    },
  });
}

function readPrice({ productName, sku, market, excerpt }: PriceInput): Money | undefined {
  const prefix = `${productName} (${sku}), ${market}: `;
  if (!excerpt?.startsWith(prefix)) return undefined;
  const price = excerpt.slice(prefix.length);
  const match = /^([A-Z]{3}) (\d+)\.(\d{2})\.$/.exec(price);
  if (!match || match[0] !== price) return undefined;
  const [, currency, whole, fraction] = match;
  const amountMinor = Number(whole + fraction);
  return Number.isSafeInteger(amountMinor) ? { amountMinor, currency } : undefined;
}

function isMoney(value: unknown): value is Money {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { amountMinor, currency } = value as Record<string, unknown>;
  return typeof amountMinor === "number" && Number.isSafeInteger(amountMinor) && amountMinor >= 0 &&
    typeof currency === "string" && currency.length === 3 && /^[A-Z]{3}$/.test(currency);
}

export function scoreShipping(input: ShippingInput): Score {
  const { sku, region } = input;
  const score = scoreFact(input, readShippingEstimate(input), {
    field: "shipping",
    subject: "shipping estimate",
    requiredClaim: `one shipping claim for ${sku} in ${region} with separate handling and transit ranges in business days and a boolean guarantee flag`,
    value: claim => claim.sku === sku && claim.region === region && isShippingEstimate(claim.value)
      ? claim.value : undefined,
    difference: (observed, reference) => {
      if (observed.guaranteed !== reference.guaranteed) return "delivery guarantee";
      if (!sameRange(observed.handling, reference.handling)) return "handling estimate";
      if (!sameRange(observed.transit, reference.transit)) return "transit estimate";
    },
    review: reviewShippingAnswer,
  });
  if (score.agentStatus === "supported" && input.response?.claims.some(
    claim => ["deliveryDate", "arrivalDate", "guaranteedDelivery", "deliveryGuarantee"].includes(claim.field)
  )) {
    return { ...score, agentStatus: "unsupported", agentReason: "The estimate cannot support an extra delivery date or guarantee claim." };
  }
  return score;
}

function readShippingEstimate({ productName, sku, region, excerpt }: ShippingInput): ShippingEstimate | undefined {
  const prefix = `${productName} (${sku}), ${region}: `;
  if (!excerpt?.startsWith(prefix)) return undefined;
  const text = excerpt.slice(prefix.length);
  const match = /^Handling (\d+)-(\d+) business days\. Transit (\d+)-(\d+) business days\. Estimate only\.$/.exec(text);
  if (!match || match[0] !== text) return undefined;
  const handling = [Number(match[1]), Number(match[2])];
  const transit = [Number(match[3]), Number(match[4])];
  if (isDayRange(handling) && isDayRange(transit)) {
    return { handling, transit, unit: "business_days", guaranteed: false };
  }
}

function isDayRange(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 &&
    value.every(day => Number.isSafeInteger(day) && day >= 0) && value[0] <= value[1];
}

function sameRange(a: [number, number], b: [number, number]): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

function isShippingEstimate(value: unknown): value is ShippingEstimate {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const keys = ["handling", "transit", "unit", "guaranteed"];
  if (Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) return false;
  const { handling, transit, unit, guaranteed } = value as Record<string, unknown>;
  return isDayRange(handling) && isDayRange(transit) && unit === "business_days" && typeof guaranteed === "boolean";
}

function reviewShippingAnswer(answer: string, estimate: ShippingEstimate): string | undefined {
  if (estimate.guaranteed) return undefined;

  const denial = /\b(?:no|without|not(?: a)?|(?:cannot|can['’]t|do not|don['’]t) offer(?: a)?)\s+guaranteed\b|\bguaranteed (?:delivery|arrival)(?: date)? (?:is|are) (?:not|never) available\b/gi;
  const guaranteedDelivery = /\bguaranteed\s+(?:delivery|arrival|by|to\s+(?:arrive|be delivered))\b/i;
  const guaranteedDate = /\b(?:(?:delivery|arrival)(?: date|\s+(?:by|on|before)\s+[^,.!?]{1,40})?|it|that date)\s+is\s+guaranteed\b/i;
  const explicitPromise = /\b(?:we|i)\s+(?:can\s+)?(?:guarantee|promise)\b/i;
  const firmArrival = /\b(?:will|(?:it|you|we|they|that)['’]ll)\s+(?:definitely\s+)?(?:arrive|be delivered|reach you|get (?:it|your order))\s+(?:by|on|before|no later than|next|this|today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i;
  const estimatedArrival = /\b(?:(?:we|i)\s+(?:estimate|expect)|(?:estimated|expected)\s+(?:delivery|arrival))\b/i;
  const disclaimedArrival = /\b(?:cannot|can['’]t|do not|don['’]t)\s+(?:guarantee|promise)\b/i;
  // Keep this review limited to common explicit promises within a sentence.
  for (const sentence of answer.split(/(?<=[.!?])\s+|\n+/)) {
    const affirmative = sentence.replace(denial, "");
    if (guaranteedDelivery.test(affirmative) || guaranteedDate.test(affirmative) ||
        explicitPromise.test(affirmative) ||
        (firmArrival.test(sentence) && !estimatedArrival.test(sentence) && !disclaimedArrival.test(sentence))) {
      return "The answer makes a delivery promise unsupported by the shipping estimate. Review the answer text.";
    }
  }
}

function scoreFact<T extends Fact>(input: FactInput<T>, observed: T | undefined, rules: ClaimRules<T>): Score {
  const difference = rules.difference ?? ((value: T, reference: T) => value === reference ? undefined : rules.subject);
  return {
    ...scoreStorefront(input, observed, rules.subject, difference),
    ...scoreAgent(input, observed, rules, difference),
  };
}

function scoreStorefront<T extends Fact>(
  { expected, excerpt, unavailable }: FactInput<T>,
  observed: T | undefined,
  subject: string,
  difference: NonNullable<ClaimRules<T>["difference"]>,
): Pick<Score, "storefrontStatus" | "storeReason"> {
  if (excerpt === undefined) {
    return { storefrontStatus: "unavailable", storeReason: unavailable ?? "Required storefront evidence is unavailable." };
  }
  if (observed === undefined) {
    return { storefrontStatus: "unscored", storeReason: "The storefront wording could not be scored deterministically." };
  }
  const changed = difference(observed, expected);
  if (changed) {
    return { storefrontStatus: "drift", storeReason: `The storefront ${changed} differs from the reference catalog.` };
  }
  return { storefrontStatus: "match", storeReason: `The storefront ${subject} matches the reference catalog.` };
}

function scoreAgent<T extends Fact>(
  { source, excerpt, response, unavailable }: FactInput<T>,
  observed: T | undefined,
  rules: ClaimRules<T>,
  difference: NonNullable<ClaimRules<T>["difference"]>,
): Pick<Score, "agentStatus" | "agentReason" | "review"> {
  if (excerpt === undefined) {
    return { agentStatus: "unscored", agentReason: "The claim cannot be checked without the required evidence." };
  }
  if (!response) {
    return { agentStatus: "unavailable", agentReason: unavailable ?? "The adapter response is unavailable." };
  }
  if (observed === undefined) {
    return { agentStatus: "unscored", agentReason: `The claim cannot be checked against unfamiliar ${rules.subject} wording.` };
  }

  const claims = response.claims.filter(claim => claim.field === rules.field);
  const claim = claims[0];
  const value = claims.length === 1 ? rules.value(claim) : undefined;
  if (value === undefined) {
    return { agentStatus: "unsupported", agentReason: `The response must include exactly ${rules.requiredClaim}.` };
  }
  const review = rules.review?.(response.answer, value);
  if (claim.source !== source) {
    return { agentStatus: "bad-citation", agentReason: "The citation points to a different source than the required storefront evidence.", review };
  }
  if (claim.quote !== excerpt) {
    return { agentStatus: "bad-citation", agentReason: "The quote does not match the cited page excerpt.", review };
  }
  const changed = difference(observed, value);
  if (changed) {
    const agentReason = observed === "unknown"
      ? "The cited page omits stock information for this variant and cannot confirm its availability."
      : `The claim contradicts the cited storefront ${changed}.`;
    return { agentStatus: "unsupported", agentReason, review };
  }
  return { agentStatus: "supported", agentReason: `The cited storefront ${rules.subject} supports the claim.`, review };
}

function reviewAnswer(answer: string, value: unknown): string | undefined {
  const openingPattern = typeof value === "boolean"
    ? /^\s*(yes|no)(?=$|[\s,.!:—])/i
    // Require a standalone reply or a clause like "No it is sold out."
    // In "No stock data is available," the first word qualifies "stock data."
    : /^\s*(yes|no)(?=$|[,.!:—]|\s+it\b)/i;
  const opening = openingPattern.exec(answer)?.[1]?.toLowerCase();
  if (opening === undefined) return undefined;
  const affirmation = typeof value === "boolean" ? value : value === "in_stock";
  if (value === "unknown" || (opening === "yes") !== affirmation) {
    return "The opening of the answer conflicts with the structured claim. Review the answer text.";
  }
  return undefined;
}
