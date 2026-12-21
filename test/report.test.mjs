import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'parse5';
import { runDemo } from '../dist/runner.js';
import { buildReport } from '../dist/report.js';
import { renderHtml } from '../dist/html.js';

function nodes(root) {
  return [root, ...(root.childNodes ?? []).flatMap(nodes)];
}

test('the stale report keeps the page snapshot, typed evidence, and separate findings', () => {
  const report = buildReport(runDemo('stale'));
  assert.deepEqual(report.summary, {
    total: 10, passed: 9, storefrontDrift: 1, agentErrors: 0, unavailable: 0, unscored: 0, review: 0,
  });
  const failed = report.results.filter(row => !row.passed);
  assert.equal(failed.length, 1);
  const [row] = failed;
  assert.equal(row.snapshot, 'stale');
  assert.equal(row.expected, false);
  assert.equal(row.response.claims[0].value, true);
  assert.equal(row.agentStatus, 'supported');
  assert.equal(row.storefrontStatus, 'drift');
  assert.ok(report.results.filter(r => r.passed).every(r => r.snapshot === 'clean'));
  const html = renderHtml(report);
  const checks = nodes(parse(html)).filter(n => n.tagName === 'details' && n.attrs.some(a => a.name === 'data-status'));
  assert.equal(checks.length, 10);
  const expanded = checks.filter(n => n.attrs.some(a => a.name === 'open'));
  assert.equal(expanded.length, 1);
  const text = nodes(expanded[0]).map(n => n.value).join('');
  for (const field of [row.question, row.response.answer, row.source, row.excerpt, row.storeReason, row.agentReason]) {
    assert.ok(text.includes(field), field);
  }
  assert.match(text, /change-of-mind returns not allowed/);
  assert.equal(html, renderHtml(buildReport(runDemo('stale'))));
});

test('the report shows both a wrong citation and the required source when findings overlap', () => {
  const run = runDemo('stale', { scenario: 'returns', adapter: () => ({
    answer: 'No.', claims: [{ field: 'changeOfMindAllowed', value: false, source: 'wrong.html', quote: 'Other policy' }],
  }) });
  const report = buildReport(run);
  assert.equal(report.summary.agentErrors, 2);
  assert.equal(report.summary.storefrontDrift, 1);
  assert.equal(report.summary.passed, 0);
  const html = renderHtml(report);
  assert.match(html, /Required evidence/);
  assert.match(html, /brook\/returns.html#personalized-change-of-mind/);
  assert.match(html, /Agent citation/);
  assert.match(html, /wrong\.html/);
  assert.match(html, /Other policy/);
});

test('review, unknown wording, and offline adapters are distinct from agent errors', () => {
  const run = runDemo('clean', { scenario: 'stock', adapter() { throw new Error('offline'); } });
  assert.equal(buildReport(run).summary.unavailable, 2);
  assert.match(renderHtml(buildReport(run)), /Adapter unavailable\. offline/);
  const mixed = runDemo('clean', { scenario: 'returns' });
  mixed.results[0].review = 'Review the answer';
  Object.assign(mixed.results[1], { storefrontStatus: 'unscored', agentStatus: 'unscored' });
  const report = buildReport(mixed);
  assert.deepEqual(report.summary, {
    total: 2, passed: 0, storefrontDrift: 0, agentErrors: 0, unavailable: 0, unscored: 1, review: 1,
  });
  assert.equal(report.ok, false);
  assert.match(renderHtml(report), /Review the answer/);
});

test('HTML preserves untrusted text without interpreting tags, attributes or scripts', () => {
  const run = runDemo('clean', { scenario: 'stock' });
  const payload = `"><img src=x onerror="bad()"></pre></script><script>bad()</script>&'`;
  const row = run.results[0];
  Object.assign(row, {
    name: payload, storefront: payload, question: payload, source: payload, excerpt: payload,
    storeReason: payload, agentReason: payload, review: payload, sku: payload,
  });
  row.response.answer = payload;
  Object.assign(row.response.claims[0], { quote: payload, source: payload, value: payload });
  const report = buildReport(run);
  const html = renderHtml(report);
  const parsed = nodes(parse(html));
  assert.equal(parsed.filter(n => n.tagName === 'script').length, 1);
  assert.ok(!parsed.some(n => n.tagName === 'img' || n.attrs?.some(a => /^(on|src|href)/.test(a.name))));
  assert.ok(parsed.some(n => n.tagName === 'option' && n.attrs.some(a => a.value === payload)));
  assert.ok(parsed.some(n => n.nodeName === '#text' && n.value === payload));
  assert.ok(!html.includes(payload));
  assert.equal(JSON.parse(JSON.stringify(report)).results[0].response.answer, payload);
});
