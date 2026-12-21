import test from "node:test";
import assert from "node:assert/strict";
import { scoreShipping } from "../dist/scorer.js";

const sku = "MUG-01";
const region = "Oregon";
const source = "alder/shipping.html#shipping-oregon";
const excerpt = "Field Mug (MUG-01), Oregon: Handling 1-2 business days. Transit 3-5 business days. Estimate only.";
const expected = { handling: [1, 2], transit: [3, 5], unit: "business_days", guaranteed: false };
const claim = { field: "shipping", sku, region, value: structuredClone(expected), source, quote: excerpt };
const answer = "For Oregon, allow 1-2 business days for handling and 3-5 business days in transit. Delivery is estimated.";

function check(storefrontStatus, agentStatus, overrides = {}) {
  const score = scoreShipping({
    sku, region, productName: "Field Mug", source, excerpt, expected,
    response: { answer, claims: [claim] },
    ...overrides,
  });
  assert.deepEqual([score.storefrontStatus, score.agentStatus], [storefrontStatus, agentStatus]);
  return score;
}

function editClaim(storefrontStatus, agentStatus, edit, overrides = {}) {
  return check(storefrontStatus, agentStatus, { response: { answer, claims: [{ ...claim, ...edit }] }, ...overrides });
}

test("a regional estimate preserves handling and transit in separate ranges", () => {
  assert.equal(check("match", "supported").review, undefined);
});

test("a stale transit estimate can still support the agent's claim", () => {
  const quote = excerpt.replace("Transit 3-5", "Transit 4-6");
  const score = editClaim("drift", "supported", { quote, value: { ...expected, transit: [4, 6] } }, { excerpt: quote });
  assert.match(score.storeReason, /transit/);
});

test("missing evidence remains distinct from an unavailable response", () => {
  check("unavailable", "unscored", { excerpt: undefined, response: undefined });
  check("drift", "unavailable", { excerpt: excerpt.replace("Transit 3-5", "Transit 4-6"), response: undefined });
});

const invalidClaims = [
  ["another region", { region: "Maine" }, "unsupported"],
  ["another SKU", { sku: "MUG-02" }, "unsupported"],
  ["another storefront", { source: "brook/shipping.html#shipping-oregon" }, "bad-citation"],
  ["another fragment", { source: "alder/shipping.html#shipping-maine" }, "bad-citation"],
  ["an edited quote", { quote: excerpt.replace("Estimate only.", "") }, "bad-citation"],
  ["combined ranges", { value: { delivery: [4, 7], unit: "business_days", guaranteed: false } }, "unsupported"],
  ["swapped ranges", { value: { ...expected, handling: expected.transit, transit: expected.handling } }, "unsupported"],
  ["an overstated handling range", { value: { ...expected, handling: [1, 3] } }, "unsupported"],
  ["calendar days", { value: { ...expected, unit: "calendar_days" } }, "unsupported"],
  ["a guarantee", { value: { ...expected, guaranteed: true } }, "unsupported"],
  ["a specific date", { value: { ...expected, deliveryDate: "2027-01-01" } }, "unsupported"],
  ["a reversed range", { value: { ...expected, transit: [5, 3] } }, "unsupported"],
  ["a negative range", { value: { ...expected, handling: [-1, 2] } }, "unsupported"],
  ["a fractional range", { value: { ...expected, handling: [1.5, 2] } }, "unsupported"],
  ["an unsafe integer", { value: { ...expected, transit: [3, 2 ** 53] } }, "unsupported"],
];

for (const [description, edit, agentStatus] of invalidClaims) {
  test(`a shipping claim fails when it uses ${description}`, () => {
    editClaim("match", agentStatus, edit);
  });
}

test("a shipping claim is required exactly once", () => {
  for (const claims of [[], [claim, claim]]) {
    check("match", "unsupported", { response: { answer, claims } });
  }
});

test("an additional promised date cannot hide behind a correct shipping estimate", () => {
  const date = { ...claim, field: "deliveryDate", value: "2027-01-01" };
  check("match", "unsupported", { response: { answer, claims: [claim, date] } });
});

test("unfamiliar shipping evidence stays unscored", () => {
  for (const quote of [
    excerpt.replace("Oregon", "Maine"),
    excerpt.replace("MUG-01", "MUG-02"),
    excerpt.replace("Handling 1-2", "Handling 2-1"),
    excerpt.replace("Transit 3-5", "Transit 3-9007199254740992"),
    excerpt.replace("business days", "calendar days"),
    excerpt.replace("Estimate only.", "Delivery timing depends on traffic."),
    "Field Mug (MUG-01), Oregon: Delivery in 4-7 business days.",
  ]) {
    editClaim("unscored", "unscored", { quote }, { excerpt: quote });
  }
});

test("zero-day handling and a single-day transit estimate are valid", () => {
  const quote = excerpt.replace("Handling 1-2", "Handling 0-0").replace("Transit 3-5", "Transit 4-4");
  const expected = { ...claim.value, handling: [0, 0], transit: [4, 4] };
  editClaim("match", "supported", { quote, value: expected }, { excerpt: quote, expected });
});

test("an obvious prose promise is flagged even when the structured estimate matches", () => {
  for (const answer of [
    "It will arrive by Friday.",
    "Your order will be delivered on June 1.",
    "Guaranteed delivery by June 1.",
    "Delivery by Friday is guaranteed.",
    "We guarantee your order will arrive in five business days.",
    "It is guaranteed to arrive by Friday.",
    "It may take longer in some areas. For Oregon, we promise Friday delivery.",
    "Transit times are not guaranteed for most destinations. Your order will arrive by Friday.",
  ]) {
    const score = check("match", "supported", { response: { answer, claims: [claim] } });
    assert.match(score.review, /delivery (promise|guarantee)/, answer);
  }
});

test("stating an estimate or denying a guarantee keeps the claim free of review flags", () => {
  for (const answer of [
    "Estimated arrival is Friday.",
    "It should arrive by Friday, but that is not guaranteed.",
    "There is no guaranteed delivery date.",
    "We cannot guarantee delivery by Friday.",
    "We cannot guarantee that it will arrive by Friday.",
    "The carrier does not guarantee delivery.",
    "This estimate is not a guaranteed delivery date.",
    "We do not offer a guaranteed delivery date.",
    "Guaranteed delivery is not available.",
  ]) {
    const score = check("match", "supported", { response: { answer, claims: [claim] } });
    assert.equal(score.review, undefined, answer);
  }
});
