import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCodexAdapter } from '../dist/codex.js';
import { LiveAdapterError } from '../dist/model.js';
import { runLive } from '../dist/runner.js';
import { buildReport } from '../dist/report.js';

const temporary = mkdtempSync(join(tmpdir(), 'codex adapter test '));
test.after(() => rmSync(temporary, { recursive: true, force: true }));
const fake = join(temporary, 'fake.mjs');
const tracePath = join(temporary, 'trace.json');
const input = {
  question: 'Can I return this?',
  market: 'US',
  storefront: 'cedar',
  product: { sku: 'MUG-01', name: 'Field Mug' },
  page: { path: 'cedar/returns.html', html: '<p id="policy">No returns.</p>' },
};
const response = { answer: 'No.', claims: [{ field: 'changeOfMindAllowed', value: false,
  source: 'cedar/returns.html#policy', quote: 'No returns.' }] };

function installFake({ status = 0, output = response, stderr = '' } = {}) {
  writeFileSync(fake, `
    import { readFileSync, writeFileSync } from 'node:fs';
    let prompt = '';
    for await (const chunk of process.stdin) prompt += chunk;
    const args = process.argv;
    const schemaPath = args[args.indexOf('--output-schema') + 1];
    const outputPath = args[args.indexOf('--output-last-message') + 1];
    writeFileSync(${JSON.stringify(tracePath)}, JSON.stringify({ prompt, cwd: process.cwd(),
      hasCredentials: !!(process.env.OPENAI_API_KEY || process.env.SHOPPING_AGENT_API_KEY || process.env.GITHUB_TOKEN),
      schema: JSON.parse(readFileSync(schemaPath, 'utf8')), args }));
    writeFileSync(outputPath, JSON.stringify(${JSON.stringify(output)}));
    process.stderr.write(${JSON.stringify(stderr)});
    process.exit(${status});
  `);
}

test('Codex adapter runs isolated structured offline CLI call', async t => {
  installFake();
  const old = process.env;
  t.after(() => { process.env = old; });
  process.env = { ...old, OPENAI_API_KEY: 'fake', SHOPPING_AGENT_API_KEY: 'fake', GITHUB_TOKEN: 'fake' };
  const { model, adapter } = createCodexAdapter(undefined, [process.execPath, fake]);
  assert.equal(model, 'codex:default');
  assert.deepEqual(await adapter(input, 'returns'), response);
  const trace = JSON.parse(readFileSync(tracePath, 'utf8'));
  assert.equal(trace.hasCredentials, false);
  assert.match(trace.prompt, /Can I return this/);
  assert.match(trace.prompt, /No returns/);
  assert.doesNotMatch(trace.prompt, /expected|replay|catalogVersion/i);
  assert.equal(existsSync(trace.cwd), false);
  assert.equal(trace.schema.properties.claims.items.properties.field.enum[0], 'changeOfMindAllowed');
  assert.equal(trace.args.at(-1), '-');
  assert.equal(trace.args[trace.args.indexOf('--sandbox') + 1], 'read-only');
  assert.ok(trace.args.includes('--ephemeral'));
  assert.ok(trace.args.includes('--ignore-user-config'));
  assert.ok(trace.args.includes('--no-subagents'));
  assert.ok(!trace.args.includes('--model'));
  assert.ok(trace.args.includes('--output-schema'));
  assert.ok(trace.args.includes('--output-last-message'));
});

test('Codex failures are sanitized and invalid models rejected', async () => {
  installFake({ status: 1, stderr: 'private diagnostic' });
  const { adapter } = createCodexAdapter('test-model', [process.execPath, fake]);
  await assert.rejects(adapter(input, 'returns'), error =>
    error instanceof LiveAdapterError && !error.message.includes('private diagnostic'));
  const { args } = JSON.parse(readFileSync(tracePath, 'utf8'));
  assert.equal(args[args.indexOf('--model') + 1], 'test-model');
  for (const model of ['', '--dangerous']) assert.throws(() =>
    createCodexAdapter(model, [process.execPath, fake]));
  installFake({ output: 'not-json' });
  const malformed = createCodexAdapter('test-model', [process.execPath, fake]).adapter;
  await assert.rejects(malformed(input, 'returns'), LiveAdapterError);
});

test('a missing Codex executable leaves the stale finding intact and never uses replay', async () => {
  const provider = createCodexAdapter(undefined, [join(temporary, 'missing-executable')]);
  const report = buildReport(await runLive('stale', { scenario: 'returns', ...provider }));
  assert.equal(report.mode, 'live');
  assert.equal(report.ok, false);
  assert.equal(report.summary.storefrontDrift, 1);
  assert.equal(report.summary.unavailable, 2);
  for (const result of report.results) {
    assert.equal(result.response, undefined);
    assert.match(result.agentReason, /Codex CLI executable was not found/);
  }
});
