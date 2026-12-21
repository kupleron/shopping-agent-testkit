import test from "node:test";
import assert from "node:assert/strict";
import { scoreCustomization } from "../dist/scorer.js";

const sku = "TEE-01-M", size = "M", productName = "Trail Tee";
const source = "alder/trail-tee.html#personalize-tee-01-m";
const excerpt = "Trail Tee (TEE-01-M), size M: Personalization unavailable.";
const claim = { field: "canPersonalize", sku, size, value: false, source, quote: excerpt };
const answer = "No, size M cannot be personalized.";

function check(storefrontStatus, agentStatus, input = {}, response = {}) {
  const result = scoreCustomization({
    sku, size, productName, expected: false, source, excerpt,
    response: { answer, claims: [claim], ...response }, ...input,
  });
  assert.deepEqual([result.storefrontStatus, result.agentStatus], [storefrontStatus, agentStatus]);
  return result;
}

test("an ineligible variant supports a negative answer", () => {
  check("match", "supported");
});

test("an eligible sibling variant supports a positive answer", () => {
  const quote = "Trail Tee (TEE-01-S), size S: Personalization available.";
  const variant = { sku: "TEE-01-S", size: "S", source: "brook/trail-tee.html#personalize-tee-01-s" };
  check("match", "supported", { ...variant, expected: true, excerpt: quote }, {
    answer: "Yes.", claims: [{ ...claim, ...variant, value: true, quote }],
  });
});

test("stale variant evidence can support the agent while showing storefront drift", () => {
  check("drift", "supported", { expected: true });
});

for (const [label, edit, status] of [
  ["wrong SKU", { sku: "TEE-01-S" }, "unsupported"],
  ["wrong size", { size: "S" }, "unsupported"],
  ["non-boolean value", { value: "false" }, "unsupported"],
  ["incorrect eligibility", { value: true }, "unsupported"],
  ["banner citation", { source: "alder/trail-tee.html#printing-banner" }, "bad-citation"],
  ["sibling size citation", { source: "alder/trail-tee.html#personalize-tee-01-s" }, "bad-citation"],
  ["other store citation", { source: "brook/trail-tee.html#personalize-tee-01-m" }, "bad-citation"],
  ["edited quote", { quote: "Trail Tee cannot be personalized." }, "bad-citation"],
]) {
  test("customization rejects " + label, () => {
    check("match", status, {}, { claims: [{ ...claim, ...edit }] });
  });
}

test("requires exactly one claim", () => {
  check("match", "unsupported", {}, { claims: [] });
  check("match", "unsupported", {}, { claims: [claim, claim] });
});

test("store-wide banner and wrong variant text are unscored", () => {
  check("unscored", "unscored", { excerpt: "Add your own design with our custom printing service." });
  check("unscored", "unscored", { excerpt: "Trail Tee (TEE-01-S), size S: Personalization available." });
});

test("missing evidence is unavailable", () => {
  check("unavailable", "unscored", { excerpt: undefined, response: undefined });
});

test("conflicting yes/no wording requires review", () => {
  const result = check("match", "supported", {}, { answer: "Yes, it can be personalized." });
  assert.ok(result.review);
});
