import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const replays = JSON.parse(readFileSync(new URL('../fixtures/replays/returns.json', import.meta.url), 'utf8'));

async function fixtureServer(t, stale = false) {
  const requests = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const payload = JSON.parse(body);
    requests.push({ method: req.method, url: req.url, headers: req.headers, body: payload });
    const user = JSON.parse(payload.messages[1].content);
    const response = replays.find(row => row.storefront === user.storefront &&
      row.snapshot === (user.storefront === 'brook' && stale ? 'stale' : 'clean'));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
      answer: response.answer, claims: response.claims,
    }) } }] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return { requests, baseURL: `http://127.0.0.1:${server.address().port}/v1` };
}

async function runLive(server, { stale = false, scenario = 'returns', model = 'test-model' } = {}) {
  const env = { ...process.env, OPENAI_API_KEY: 'fake-test-key' };
  delete env.SHOPPING_AGENT_API_KEY;
  const args = [cli, 'demo', '--live', '--model', model, '--base-url', server.baseURL, '--scenario', scenario, '--json'];
  if (stale) args.push('--stale');
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, args, { env, timeout: 10_000 });
    return { status: 0, stdout, stderr };
  } catch (error) {
    return { status: error.code, stdout: error.stdout ?? '', stderr: error.stderr ?? '' };
  }
}

test('live mode calls the configured provider per storefront and returns a scored report', async t => {
  const server = await fixtureServer(t);
  const result = await runLive(server);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.mode, 'live');
  assert.equal(report.model, 'test-model');
  assert.equal(report.summary.passed, 2);
  assert.equal(server.requests.length, 2);
  assert.deepEqual(server.requests.map(row => row.method), ['POST', 'POST']);
  assert.deepEqual(server.requests.map(row => row.url), ['/v1/chat/completions', '/v1/chat/completions']);
  assert.ok(server.requests.every(row => row.body.model === 'test-model'));
  assert.ok(server.requests.every(row => row.headers.authorization === undefined));
});

test('stale live run reports storefront drift while the quoted answer remains supported', async t => {
  const server = await fixtureServer(t, true);
  const result = await runLive(server, { stale: true });
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.mode, 'live');
  assert.equal(report.summary.passed, 1);
  assert.equal(report.summary.storefrontDrift, 1);
  assert.ok(report.results.every(row => row.agentStatus === 'supported'));
});

test('provider inputs contain only the question, product, selected store and its page', async t => {
  const server = await fixtureServer(t);
  const result = await runLive(server);
  assert.equal(result.status, 0, result.stderr);
  for (const request of server.requests) {
    const user = JSON.parse(request.body.messages[1].content);
    assert.deepEqual(Object.keys(user).sort(), ['market', 'page', 'product', 'question', 'storefront']);
    assert.ok(!JSON.stringify(user).includes('changeOfMindAllowed'));
    assert.ok(!JSON.stringify(user).includes('expected'));
    assert.ok(!JSON.stringify(user).includes('snapshot'));
    assert.ok(!JSON.stringify(user).includes('replay'));
    assert.equal(user.page.path, user.storefront + '/returns.html');
    assert.equal(request.body.response_format.type, 'json_schema');
    assert.equal(request.body.response_format.json_schema.strict, true);
  }
});

test('live-only configuration cannot affect replay', async t => {
  const server = await fixtureServer(t);
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  delete env.SHOPPING_AGENT_API_KEY;
  env.OPENAI_BASE_URL = server.baseURL;
  env.OPENAI_API_KEY = 'unused-test-key';
  const replay = await execFileAsync(process.execPath, [cli, 'demo', '--scenario', 'returns', '--json'],
    { env, timeout: 10_000 });
  assert.equal(JSON.parse(replay.stdout).mode, 'replay');
  assert.equal(server.requests.length, 0);
});

test('rejects live options outside live mode and requires model and API key', async () => {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.toUpperCase() === 'PATH') env[key] = '';
  delete env.OPENAI_API_KEY;
  delete env.SHOPPING_AGENT_API_KEY;
  for (const args of [
    ['--model', 'test-model'],
    ['--base-url', 'http://127.0.0.1:1/v1'],
    ['--codex'],
    ['--live', '--codex', '--base-url', 'http://127.0.0.1:1/v1'],
    ['--live', '--codex', '--fixtures-dir', 'fixtures'],
    ['--live', '--codex', '--model', ' '],
    ['--live'],
    ['--live', '--model', 'test-model'],
  ]) {
    try {
      await execFileAsync(process.execPath, [cli, 'demo', '--scenario', 'returns', ...args], {
        env, timeout: 10_000,
      });
      assert.fail(`Expected configuration error for ${args.join(' ')}`);
    } catch (error) {
      assert.equal(error.code, 2);
      assert.match(error.stderr, /Could not run demo/);
    }
  }
});
