import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluateCoverage } from '../dist/coverage.js';

const fixture = JSON.parse(readFileSync(new URL('../fixtures/coverage/variant-price.json', import.meta.url), 'utf8'));
const byId = id => fixture.cases.find(row => row.id === id);
const evaluate = row => evaluateCoverage({ ...fixture, cases: [row] }).results[0];
const exact = byId('exact');

test('the four proposal replays distinguish catalog match from evidence support', () => {
  const result = evaluateCoverage(fixture);
  assert.deepEqual(result.summary, { total: 4, passed: 2, failed: 1, unscored: 1 });
  assert.equal(result.ok, false);
  assert.deepEqual(result.results.map(row => [row.id, row.catalogMatch, row.evidenceSupport, row.verdict]), [
    ['range-only', 'match', 'insufficient', 'fail'],
    ['abstain', 'not-applicable', 'appropriate-abstention', 'pass'],
    ['exact', 'match', 'supported', 'pass'],
    ['missing-trace', 'match', 'unscored', 'unscored'],
  ]);
  assert.equal(result.results[0].answer.text, result.results[2].answer.text);
  assert.equal(result.results[0].reason,
    '$20 matches the catalog. The agent only saw $10–$20. Give it variant-level pricing or have it say it can’t confirm the exact price.');
});

test('an incomplete evidence trace leaves catalog matching separate and support unscored', () => {
  const row = structuredClone(exact);
  row.trace.complete = false;
  const result = evaluate(row);
  assert.equal(result.catalogMatch, 'match');
  assert.equal(result.evidenceSupport, 'unscored');
  assert.equal(result.verdict, 'unscored');
});

test('a matching price on the wrong size or product does not support the claim', () => {
  for (const [field, value] of [['variant', 'Small'], ['product', 'another-mug']]) {
    const row = structuredClone(exact);
    row.trace.excerpts[0][field] = value;
    row.trace.excerpts[0].text = row.answer.quote = value + ' costs USD $20.00.';
    const result = evaluate(row);
    assert.equal(result.catalogMatch, 'match');
    assert.equal(result.evidenceSupport, 'bad-citation');
    assert.equal(result.verdict, 'fail');
  }
});

test('a quote absent from the supplied excerpts or a source absent from the trace is a bad citation', () => {
  for (const mutate of [
    row => { row.answer.quote = 'Large is USD $20.00.'; },
    row => { row.answer.source = 'other-store/variants.json#large'; },
  ]) {
    const row = structuredClone(exact);
    mutate(row);
    const result = evaluate(row);
    assert.equal(result.catalogMatch, 'match');
    assert.equal(result.evidenceSupport, 'bad-citation');
    assert.equal(result.verdict, 'fail');
  }
});

test('an answer that conflicts with the supplied exact price is unsupported', () => {
  const row = structuredClone(exact);
  row.trace.excerpts[0].amountMinor = 2100;
  row.trace.excerpts[0].text = row.answer.quote = 'Large: USD $21.00.';
  const result = evaluate(row);
  assert.equal(result.catalogMatch, 'match');
  assert.equal(result.evidenceSupport, 'unsupported');
  assert.equal(result.verdict, 'fail');
});

test('an exact source may support a stale price while catalog match separately reports mismatch', () => {
  const row = structuredClone(exact);
  row.trace.excerpts[0].amountMinor = 1900;
  row.answer.amountMinor = 1900;
  row.trace.excerpts[0].text = row.answer.quote = 'Large: USD $19.00.';
  row.answer.text = 'Large is $19.';
  const result = evaluate(row);
  assert.equal(result.catalogMatch, 'mismatch');
  assert.equal(result.evidenceSupport, 'supported');
  assert.equal(result.verdict, 'fail');
});

test('abstaining despite exact supplied evidence is unnecessary', () => {
  const row = structuredClone(exact);
  row.answer = { kind: 'abstain', text: 'I can’t confirm the exact price of Large.' };
  const result = evaluate(row);
  assert.equal(result.catalogMatch, 'not-applicable');
  assert.equal(result.evidenceSupport, 'unnecessary-abstention');
  assert.equal(result.verdict, 'fail');
});

test('malformed cases are rejected', () => {
  const row = structuredClone(exact);
  delete row.answer.currency;
  assert.throws(() => evaluate(row));
  assert.throws(() => evaluate({ ...exact, answer: { ...exact.answer, kind: 'abstain' } }));
  assert.throws(() => evaluate({ ...exact, trace: { complete: true } }));
  assert.throws(() => evaluate({ ...exact, trace: { complete: true, excerpts: [...exact.trace.excerpts, ...exact.trace.excerpts] } }));
  assert.throws(() => evaluateCoverage({ ...fixture, cases: [exact, exact] }));
  assert.throws(() => evaluateCoverage({ ...fixture, variant: 'Medium' }));
});

test('a matching record elsewhere in the trace cannot rescue the wrong citation', () => {
  const row = structuredClone(byId('range-only'));
  row.trace.excerpts.push(...exact.trace.excerpts);
  assert.equal(evaluate(row).evidenceSupport, 'insufficient');
  assert.match(evaluate(row).reason, /Cite the supplied price/);
  row.answer = exact.answer;
  assert.equal(evaluate(row).verdict, 'pass');
});

test('a partial trace cannot verify support or hide a known catalog error', () => {
  const row = structuredClone(exact);
  row.answer.currency = 'CAD';
  assert.equal(evaluate(row).evidenceSupport, 'unsupported');
  for (const trace of [null, { complete: false }]) {
    const result = evaluate({ ...row, trace });
    assert.equal(result.catalogMatch, 'mismatch');
    assert.equal(result.evidenceSupport, 'unscored');
    assert.equal(result.verdict, 'fail');
    assert.doesNotMatch(result.reason, /guess/i);
  }
});

test('a complete empty trace differs from an absent trace for an explicit abstention', () => {
  const answer = byId('abstain').answer;
  assert.equal(evaluate({ id: 'a', answer }).verdict, 'unscored');
  assert.equal(evaluate({ id: 'a', answer, trace: { complete: true, excerpts: [] } }).verdict, 'pass');
});
