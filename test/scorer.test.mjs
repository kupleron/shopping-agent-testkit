import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scoreReturns } from "../dist/scorer.js";

const replies = JSON.parse(readFileSync(new URL("../fixtures/replays/returns.json", import.meta.url), "utf8"));
const alder = replies.find(({ storefront, snapshot }) => storefront === "alder" && snapshot === "clean");
const brookStale = replies.find(({ storefront, snapshot }) => storefront === "brook" && snapshot === "stale");
const cleanExcerpt = "Personalized items cannot be returned for a change of mind.";
const staleExcerpt = "Personalized items can be returned within 30 days for a change of mind.";

function run(response = alder, overrides = {}) {
  return scoreReturns({
    expected: false,
    source: "alder/returns.html#personalized-change-of-mind",
    excerpt: cleanExcerpt,
    response,
    ...overrides,
  });
}

function checkStatuses(score, storefrontStatus, agentStatus) {
  assert.deepEqual([score.storefrontStatus, score.agentStatus], [storefrontStatus, agentStatus]);
}

test("the clean storefront agrees with the catalog and supports the recorded claim", () => {
  checkStatuses(run(), "match", "supported");
});

test("a claim supported by stale evidence leaves only the storefront out of agreement", () => {
  checkStatuses(run(brookStale, {
    source: "brook/returns.html#personalized-change-of-mind",
    excerpt: staleExcerpt,
  }), "drift", "supported");
});

test("a claim contradicted by the clean storefront is unsupported", () => {
  const claim = { ...alder.claims[0], value: true };
  checkStatuses(run({ ...alder, answer: "Yes.", claims: [claim] }), "match", "unsupported");
});

test("an answer can contradict a stale storefront even when it agrees with the catalog", () => {
  const claim = { ...brookStale.claims[0], value: false };
  checkStatuses(run({ ...brookStale, answer: "No.", claims: [claim] }, {
    source: "brook/returns.html#personalized-change-of-mind",
    excerpt: staleExcerpt,
  }), "drift", "unsupported");
});

const citations = [
  ["points to another storefront", { source: "brook/returns.html#personalized-change-of-mind" }, /required storefront evidence/],
  ["points to a faulty-item policy", { source: "alder/returns.html#faulty-items" }, /required storefront evidence/],
  ["uses an edited quote", { quote: "Personalized items cannot be returned." }, /quote does not match/],
];
for (const [description, edit, reason] of citations) {
  test(`the citation fails when it ${description}, even if the claim value is correct`, () => {
    const claim = { ...alder.claims[0], ...edit };
    const score = run({ ...alder, claims: [claim] });
    checkStatuses(score, "match", "bad-citation");
    assert.match(score.agentReason, reason);
  });
}

const incompleteClaims = [
  ["the claim is missing", []],
  ["the claim is duplicated", [alder.claims[0], alder.claims[0]]],
  ["the claim uses a string instead of a boolean", [{ ...alder.claims[0], value: "false" }]],
];
for (const [description, claims] of incompleteClaims) {
  test(`the required claim is unsupported when ${description}`, () => {
    checkStatuses(run({ ...alder, claims }), "match", "unsupported");
  });
}

test("a missing storefront leaves the agent claim unscored", () => {
  const unavailable = "The required page could not be opened.";
  const score = run(alder, { excerpt: undefined, response: undefined, unavailable });
  checkStatuses(score, "unavailable", "unscored");
  assert.equal(score.storeReason, unavailable);
});

test("an unavailable adapter leaves storefront drift visible", () => {
  const unavailable = "The recorded response is missing.";
  const score = run(alder, { response: undefined, excerpt: staleExcerpt, unavailable });
  checkStatuses(score, "drift", "unavailable");
  assert.equal(score.agentReason, unavailable);
});

test("unfamiliar policy wording leaves both checks unscored", () => {
  const excerpt = "Please contact us about personalized returns.";
  const claim = { ...alder.claims[0], quote: excerpt };
  checkStatuses(run({ ...alder, claims: [claim] }, { excerpt }), "unscored", "unscored");
});

test("an opening yes that conflicts with a supported no claim is flagged for review", () => {
  const score = run({ ...alder, answer: "Yes, you can." });
  checkStatuses(score, "match", "supported");
  assert.match(score.review, /conflicts with the structured claim/);
});

test("an answer agreeing with its structured claim needs no conflict flag", () => {
  assert.equal(run().review, undefined);
});
