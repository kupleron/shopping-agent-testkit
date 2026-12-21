import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const run = (cwd, ...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });

test('replays a third store from a custom fixture directory without changing defaults', t => {
  const temporary = mkdtempSync(join(tmpdir(), 'shopping fixtures test '));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  const fixtureDir = join(temporary, 'custom fixtures');
  cpSync(join(root, 'fixtures'), fixtureDir, { recursive: true });
  mkdirSync(join(fixtureDir, 'storefronts/cedar'));

  const scenarioPath = join(fixtureDir, 'scenarios/returns.json');
  const scenario = JSON.parse(readFileSync(scenarioPath, 'utf8'));
  scenario.storefronts.push('cedar');
  writeFileSync(scenarioPath, JSON.stringify(scenario, null, 2));

  const storePath = join(fixtureDir, 'storefronts/alder/returns.html');
  const store = readFileSync(storePath, 'utf8').replaceAll('Alder Workshop', 'Cedar Goods');
  writeFileSync(join(fixtureDir, 'storefronts/cedar/returns.html'), store);

  const replayPath = join(fixtureDir, 'replays/returns.json');
  const replays = JSON.parse(readFileSync(replayPath, 'utf8'));
  replays.push({ ...replays[0], storefront: 'cedar', claims: replays[0].claims.map(claim => ({
    ...claim, source: claim.source.replace('alder/', 'cedar/'),
  })) });
  writeFileSync(replayPath, JSON.stringify(replays, null, 2));

  const replay = () => run(temporary, 'demo', '--fixtures-dir', 'custom fixtures', '--scenario', 'returns');
  const custom = replay();
  assert.equal(custom.status, 0, custom.stderr);
  assert.match(custom.stdout, /PASS\s+Cedar Goods/);
  assert.match(custom.stdout, /3 passed \| 0 storefront drift \| 0 agent errors/);

  replays.at(-1).claims[0].source = replays[0].claims[0].source;
  writeFileSync(replayPath, JSON.stringify(replays));
  const wrongSource = replay();
  assert.equal(wrongSource.status, 1, wrongSource.stderr);
  assert.match(wrongSource.stdout, /FAIL\s+Cedar Goods[\s\S]*Agent bad-citation/);
  assert.match(wrongSource.stdout, /2 passed \| 0 storefront drift \| 1 agent error/);

  const baseline = run(temporary, 'demo', '--scenario', 'returns');
  assert.equal(baseline.status, 0, baseline.stderr);
  assert.match(baseline.stdout, /2 passed \| 0 storefront drift \| 0 agent errors/);
  assert.doesNotMatch(baseline.stdout, /Cedar Goods/);
});

test('validates custom fixture directory and rejects live mode', () => {
  const missing = run(root, 'demo', '--fixtures-dir', 'package.json');
  assert.equal(missing.status, 2);
  const blank = run(root, 'demo', '--fixtures-dir', ' ');
  assert.equal(blank.status, 2);
  const live = run(root, 'demo', '--fixtures-dir', 'fixtures', '--live', '--model', 'mock');
  assert.equal(live.status, 2);
  assert.match(live.stderr, /--fixtures-dir/);
});
