import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, 'demo', ...args], { encoding: 'utf8' });

test('JSON mode writes only the versioned report to stdout', () => {
  const result = run('--json');
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.mode, 'replay');
  assert.equal(report.snapshot, 'clean');
  assert.equal(report.ok, true);
  assert.equal(report.summary.total, 10);
  assert.equal(report.summary.passed, 10);
  assert.equal(report.summary.storefrontDrift, 0);
  assert.ok(report.results.every(row => typeof row.passed === 'boolean'));
});

test('report directory writes JSON and standalone HTML and keeps terminal output', t => {
  const directory = mkdtempSync(join(tmpdir(), 'shopping-agent-report-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const target = join(directory, 'nested', 'reports');
  const result = run('--report-dir', target);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /10 passed/);
  const report = JSON.parse(readFileSync(join(target, 'report.json'), 'utf8'));
  const html = readFileSync(join(target, 'report.html'), 'utf8');
  assert.equal(report.summary.total, 10);
  assert.match(html, /Shopping Agent Test Kit/);
});

test('stale report files are still written with failing status and selected scenario filters', t => {
  const directory = mkdtempSync(join(tmpdir(), 'shopping-agent-report-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const result = run('--stale', '--scenario', 'returns', '--report-dir', join(directory, 'reports'));
  assert.equal(result.status, 1);
  const report = JSON.parse(readFileSync(join(directory, 'reports', 'report.json'), 'utf8'));
  assert.equal(report.snapshot, 'stale');
  assert.equal(report.ok, false);
  assert.equal(report.summary.total, 2);
  assert.equal(report.summary.passed, 1);
  assert.equal(report.summary.storefrontDrift, 1);
  assert.match(readFileSync(join(directory, 'reports', 'report.html'), 'utf8'), /Brook Studio/);
});

test('invalid report directory exits with configuration error', () => {
  const result = run('--report-dir', '');
  assert.equal(result.status, 2);
});

test('combined JSON and directory output agree on the full stale run', t => {
  const directory = mkdtempSync(join(tmpdir(), 'shopping-agent-report-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const result = run('--json', '--report-dir', directory, '--stale');
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, readFileSync(join(directory, 'report.json'), 'utf8'));
  const report = JSON.parse(result.stdout);
  assert.equal(report.summary.passed, 9);
  assert.equal(report.summary.total, 10);
  const invalid = run('--report-dir', join(directory, 'report.json'));
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /Could not run demo/);
});
