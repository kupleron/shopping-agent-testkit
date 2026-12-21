import test from 'node:test';
import assert from 'node:assert/strict';
import { runDemo } from '../dist/runner.js';
import { buildReport } from '../dist/report.js';
import { formatReport } from '../dist/terminal.js';
import { renderHtml } from '../dist/html.js';

function live(model = 'test-model') {
  return buildReport({ ...runDemo('clean', { scenario: 'returns' }), mode: 'live', model });
}

test('live reports name their source and model while replay output stays unchanged', () => {
  const replay = buildReport(runDemo('clean', { scenario: 'returns' }));
  assert.equal(replay.mode, 'replay');
  assert.equal(Object.hasOwn(replay, 'model'), false);
  const report = live();
  assert.equal(report.mode, 'live');
  assert.equal(report.model, 'test-model');
  assert.match(formatReport({ ...runDemo('clean', { scenario: 'returns' }), mode: 'live', model: 'test-model' }), /Mode: live · Model: test-model/);
  assert.match(renderHtml(report), /Live model report/);
  assert.match(renderHtml(report), /Live model · test-model/);
  assert.match(renderHtml(report), /Live model responses/);
  assert.doesNotMatch(renderHtml(report), /Offline replay of synthetic answers/);
});

test('untrusted model and live text are HTML-escaped and terminal control characters neutralized', () => {
  const model = '<img src=x onerror=bad()>\u001b[31m';
  const report = live(model);
  const row = report.results[0];
  row.question = 'Question\u001b[2J\nNext';
  row.response.answer = 'Answer\u0007\rnext';
  row.source = 'store\u001b]8;;https://evil.example\u0007';
  row.excerpt = '<script>bad()</script>';
  const html = renderHtml(report);
  assert.match(html, /&lt;img src=x onerror=bad\(\)&gt;/);
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('<script>bad()</script>'));
  const terminal = formatReport(report);
  assert.ok(!terminal.includes('\u001b'));
  assert.ok(!terminal.includes('\u0007'));
  assert.ok(!terminal.includes('\r'));
  assert.ok(terminal.includes('Question\\u{1b}[2J Next'));
  assert.ok(terminal.includes('Model: <img src=x onerror=bad()>\\u{1b}[31m'));
});
