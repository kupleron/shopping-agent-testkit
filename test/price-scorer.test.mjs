import test from "node:test";
import assert from "node:assert/strict";
import { scorePrice } from "../dist/scorer.js";

const expected = { amountMinor: 2495, currency: "USD" };
const sku = "MUG-01";
const market = "US";
const source = "alder/field-mug.html#price-us";
const excerpt = "Field Mug (MUG-01), US: USD 24.95.";
const claim = { field: "price", sku, market, value: { currency: "USD", amountMinor: 2495 }, source, quote: excerpt };
const response = { answer: "The Field Mug costs USD 24.95 in the US.", claims: [claim] };

function check(storefrontStatus, agentStatus, overrides = {}) {
  const score = scorePrice({ expected, sku, market, productName: "Field Mug", source, excerpt, response, ...overrides });
  assert.deepEqual([score.storefrontStatus, score.agentStatus], [storefrontStatus, agentStatus]);
  return score;
}

test("price amount and currency match by value regardless of object key order", () => {
  check("match", "supported");
});

test("price scoring leaves the prose review heuristic to yes or no questions", () => {
  const score = check("match", "supported", { response: { ...response, answer: "Yes, it costs USD 24.95." } });
  assert.equal(score.review, undefined);
});

const invalidBindings = [
  ["another SKU", { sku: "MUG-02" }, "unsupported"],
  ["another market", { market: "CA" }, "unsupported"],
  ["a missing market", { market: undefined }, "unsupported"],
  ["another storefront", { source: "brook/field-mug.html#price-us" }, "bad-citation"],
  ["another market's fragment", { source: "alder/field-mug.html#price-ca" }, "bad-citation"],
  ["an edited quote", { quote: "Field Mug (MUG-01), US: $24.95." }, "bad-citation"],
];
for (const [label, edit, status] of invalidBindings) {
  test(`a price claim fails with ${label} even when the amount and currency match`, () => {
    check("match", status, { response: { ...response, claims: [{ ...claim, ...edit }] } });
  });
}

const incorrectPrices = [
  ["currency", { ...expected, currency: "CAD" }, "Field Mug (MUG-01), US: CAD 24.95."],
  ["amount", { ...expected, amountMinor: 2496 }, "Field Mug (MUG-01), US: USD 24.96."],
];
for (const [label, value, quote] of incorrectPrices) {
  test(`a correct citation cannot support the wrong ${label}`, () => {
    const score = check("match", "unsupported", { response: { ...response, claims: [{ ...claim, value }] } });
    assert.match(score.agentReason, new RegExp(label));
  });

  test(`a storefront with a stale ${label} can still support the agent's claim`, () => {
    const score = check("drift", "supported", { excerpt: quote, response: { ...response, claims: [{ ...claim, value, quote }] } });
    assert.match(score.storeReason, new RegExp(label));
  });
}

test("a catalog price guessed against conflicting storefront evidence fails", () => {
  const quote = "Field Mug (MUG-01), US: CAD 32.95.";
  check("drift", "unsupported", { excerpt: quote, response: { ...response, claims: [{ ...claim, quote }] } });
});

test("a missing page and an unavailable response retain distinct statuses", () => {
  check("unavailable", "unscored", { excerpt: undefined, response: undefined });
  check("drift", "unavailable", { excerpt: "Field Mug (MUG-01), US: USD 22.50.", response: undefined });
});

test("a price claim must appear exactly once", () => {
  for (const claims of [[], [claim, claim]]) {
    check("match", "unsupported", { response: { ...response, claims } });
  }
});

test("price claims require safe nonnegative integer minor units and a currency code", () => {
  for (const value of [
    2495, null, { ...expected, amountMinor: "2495" }, { ...expected, amountMinor: 24.95 },
    { ...expected, amountMinor: -1 }, { ...expected, amountMinor: 2 ** 53 }, { amountMinor: 2495 },
    { ...expected, currency: "usd" }, { ...expected, currency: "USD\n" },
  ]) {
    check("match", "unsupported", { response: { ...response, claims: [{ ...claim, value }] } });
  }
});

test("prices as large as the safe integer limit preserve every minor unit", () => {
  const quote = "Field Mug (MUG-01), US: USD 90071992547409.91.";
  const value = { amountMinor: Number.MAX_SAFE_INTEGER, currency: "USD" };
  check("match", "supported", { expected: value, excerpt: quote, response: { ...response, claims: [{ ...claim, value, quote }] } });
});

test("zero is a supported price", () => {
  const quote = "Field Mug (MUG-01), US: USD 0.00.";
  const value = { amountMinor: 0, currency: "USD" };
  check("match", "supported", { expected: value, excerpt: quote, response: { ...response, claims: [{ ...claim, value, quote }] } });
});

for (const quote of [
  "Field Mug (MUG-02), US: USD 24.95.",
  "Field Mug (MUG-01), CA: USD 24.95.",
  "Field Mug (MUG-01), US: $24.95.",
  "Field Mug (MUG-01), US: USD -24.95.",
  "Field Mug (MUG-01), US: USD 24.955.",
  "Field Mug (MUG-01), US: USD 24.95 or EUR 22.50.",
  "Field Mug (MUG-01), US: USD 90071992547409.92.",
]) {
  test(`unrecognized evidence stays unscored: ${quote}`, () => {
    check("unscored", "unscored", { excerpt: quote, response: { ...response, claims: [{ ...claim, quote }] } });
  });
}
