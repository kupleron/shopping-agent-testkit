import test from "node:test";
import assert from "node:assert/strict";
import { scoreStock } from "../dist/scorer.js";

const sku = "TEE-01-M";
const size = "M";
const productName = "Trail Tee";
const source = "alder/trail-tee.html#tee-01-m";
const inStock = "Trail Tee (TEE-01-M), size M: In stock.";
const outOfStock = "Trail Tee (TEE-01-M), size M: Out of stock.";
const stockOmitted = "Trail Tee (TEE-01-M), size M.";
const claim = { field: "availability", value: "in_stock", sku, size, source, quote: inStock };

function check(storefrontStatus, agentStatus, input = {}, response = {}) {
  const score = scoreStock({
    expected: "in_stock",
    sku,
    size,
    productName,
    source,
    excerpt: inStock,
    response: { answer: "Yes, size M is in stock.", claims: [claim], ...response },
    ...input,
  });
  assert.deepEqual([score.storefrontStatus, score.agentStatus], [storefrontStatus, agentStatus]);
  return score;
}

test("stock evidence supports availability for the exact SKU and size", () => {
  check("match", "supported");
});

test("stock evidence can show an out-of-stock variant", () => {
  check("match", "supported", { expected: "out_of_stock", excerpt: outOfStock }, {
    answer: "No, size M is out of stock.",
    claims: [{ ...claim, value: "out_of_stock", quote: outOfStock }],
  });
});

test("a correctly identified variant can omit inventory information", () => {
  for (const answer of ["Availability could not be confirmed.", "No stock data is available for size M."]) {
    const score = check("match", "supported", { expected: "unknown", excerpt: stockOmitted }, {
      answer,
      claims: [{ ...claim, value: "unknown", quote: stockOmitted }],
    });
    assert.equal(score.review, undefined);
  }
});

for (const value of ["in_stock", "out_of_stock"]) {
  test(`a page with no inventory value does not support guessing ${value}`, () => {
    check("match", "unsupported", { expected: "unknown", excerpt: stockOmitted }, {
      answer: "Availability could not be confirmed.",
      claims: [{ ...claim, value, quote: stockOmitted }],
    });
  });
}

const invalidClaims = [
  ["wrong SKU", { sku: "TEE-02-M" }, "unsupported"],
  ["wrong size", { size: "S" }, "unsupported"],
  ["missing size", { size: undefined }, "unsupported"],
  ["invalid status", { value: false }, "unsupported"],
  ["wrong variant citation", { source: "alder/trail-tee.html#tee-01-s" }, "bad-citation"],
  ["edited quote", { quote: "Trail Tee (TEE-01-M), size M is in stock." }, "bad-citation"],
];
for (const [description, override, agentStatus] of invalidClaims) {
  test(`stock claim with ${description} fails even when the expected evidence is present`, () => {
    check("match", agentStatus, {}, { claims: [{ ...claim, ...override }] });
  });
}

test("duplicate stock claims are unsupported", () => {
  check("match", "unsupported", {}, { claims: [claim, claim] });
});

test("storefront stock drift can coexist with a supported claim", () => {
  check("drift", "supported", { expected: "out_of_stock" });
});

test("an unavailable replay preserves storefront stock drift", () => {
  check("drift", "unavailable", { expected: "out_of_stock", response: undefined });
});

test("missing stock evidence leaves the answer unscored", () => {
  check("unavailable", "unscored", { expected: "unknown", excerpt: undefined });
});

for (const excerpt of [
  "Trail Tee (TEE-01-S), size S.",
  "Trail Tee (TEE-02-M), size M.",
  "Trail Tee (TEE-01-M), size M: Inventory changes often.",
  "Trail Tee (TEE-01-M), size M: In stock. Please contact the store.",
]) {
  test(`unrecognized stock excerpt remains unscored: ${excerpt}`, () => {
    check("unscored", "unscored", { expected: "unknown", excerpt }, {
      answer: "Availability could not be confirmed.",
      claims: [{ ...claim, value: "unknown", quote: excerpt }],
    });
  });
}

test("a leading yes or no conflicts with an unknown availability claim", () => {
  for (const answer of ["Yes, it is available.", "No it is sold out."]) {
    const score = check("match", "supported", { expected: "unknown", excerpt: stockOmitted }, {
      answer,
      claims: [{ ...claim, value: "unknown", quote: stockOmitted }],
    });
    assert.match(score.review, /conflicts with the structured claim/);
  }
});
