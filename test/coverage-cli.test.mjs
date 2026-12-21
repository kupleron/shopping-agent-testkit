import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import { runDemo } from '../dist/runner.js';
import { buildReport } from '../dist/report.js';
import { renderHtml } from '../dist/html.js';
import { verifyReplay } from '../scripts/verify-replay.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [join(root, 'dist/cli.js'), 'demo', '--evidence-coverage', ...args],
  { encoding: 'utf8', env: { ...process.env, OPENAI_API_KEY: '', SHOPPING_AGENT_API_KEY: '' } });

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'coverage test '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('coverage reports retain the baseline and gate the overall CLI outcome', t => {
  const directory = temp(t);
  const result = run('--json', '--report-dir', directory);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, readFileSync(join(directory, 'report.json'), 'utf8'));
  const report = JSON.parse(result.stdout);
  verifyReplay('coverage', result.status, report);
  const baseline = JSON.parse(JSON.stringify(buildReport(runDemo())));
  assert.deepEqual(report.summary, baseline.summary);
  assert.deepEqual(report.results, baseline.results);
  assert.equal(Object.hasOwn(baseline, 'evidenceCoverage'), false);
  const html = readFileSync(join(directory, 'report.html'), 'utf8');
  for (const label of ['Evidence coverage', 'Catalog match', 'Evidence support', 'Evidence trace missing',
    'Baseline checks', report.evidenceCoverage.results[0].reason]) assert.ok(html.includes(label), label);
  report.evidenceCoverage.results[0].evidenceSupport = 'supported';
  assert.throws(() => verifyReplay('coverage', result.status, report));
});

test('terminal explains the range failure, abstention and incomplete trace', () => {
  const result = run('--scenario', 'price');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /Catalog match: match \| Evidence support: insufficient/);
  assert.match(result.stdout, /appropriate-abstention/);
  assert.match(result.stdout, /Evidence coverage: 2 passed \| 1 failed \| 1 unscored/);
});

test('only price and full offline runs can opt in', () => {
  for (const args of [['--scenario', 'returns'], ['--live', '--model', 'unused']]) {
    const result = run(...args);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /--evidence-coverage/);
  }
});

test('custom fixtures control the outcome and an unscored check alone cannot pass', t => {
  const directory = temp(t);
  cpSync(join(root, 'fixtures'), directory, { recursive: true });
  const path = join(directory, 'coverage/variant-price.json');
  const fixture = JSON.parse(readFileSync(path, 'utf8'));
  const args = ['--fixtures-dir', directory, '--scenario', 'price', '--json'];
  for (const [id, expected] of [['exact', 0], ['missing-trace', 1]]) {
    writeFileSync(path, JSON.stringify({ ...fixture, cases: fixture.cases.filter(c => c.id === id) }));
    const result = run(...args);
    assert.equal(result.status, expected, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, expected === 0);
    assert.equal(report.evidenceCoverage.summary.total, 1);
    assert.equal(report.summary.total, 2);
  }
  writeFileSync(path, '{}');
  assert.equal(run(...args).status, 2);
});

test('evidence labels and reference data stay out of ordinary adapter input', () => {
  const requests = [];
  const run = runDemo('clean', { evidenceCoverage: true, adapter(request) {
    requests.push(request);
    return { answer: 'Unknown', claims: [] };
  } });
  assert.equal(requests.length, 10);
  assert.doesNotMatch(JSON.stringify(requests), /variable-mug|catalog|amountMinor|expected|excerpts|range-only/i);
  assert.equal(run.evidenceCoverage.results.length, 4);
});

test('untrusted evidence content stays plain text in the HTML report', () => {
  const report = buildReport(runDemo('clean', { evidenceCoverage: true }));
  const payload = '<img src=x onerror="bad()"></script><script>bad()</script>';
  const row = report.evidenceCoverage.results[0];
  row.id = 'constructor';
  row.answer.text = row.trace.excerpts[0].text = row.answer.quote = payload;
  const html = renderHtml(report);
  const nodes = node => [node, ...(node.childNodes ?? []).flatMap(nodes)];
  const tree = nodes(parse(html));
  assert.equal(tree.filter(n => n.tagName === 'script').length, 1);
  assert.ok(!tree.some(n => n.tagName === 'img'));
  assert.ok(tree.some(n => n.value === payload));
});
