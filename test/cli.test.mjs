import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

test('prints help', () => {
  const result = run('--help');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
});

test('prints version', () => {
  const result = run('--version');
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), version);
});

test('rejects unknown commands', () => {
  const result = run('nonsense-command');
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Unknown command/);
});

test('runs all five scenarios with ten passes and repeats identically', () => {
  const first = run('demo');
  const second = run('demo');
  assert.equal(first.status, 0, first.stderr);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(second.stdout, first.stdout);
  assert.match(first.stdout, /replay/i);
  assert.match(first.stdout, /PASS\s+ Alder Workshop/);
  assert.match(first.stdout, /PASS\s+ Brook Studio/);
  assert.match(first.stdout, /10 passed \| 0 storefront drift \| 0 agent errors/);
  assert.match(first.stdout, /TEE-01-M/);
  assert.match(first.stdout, /Can I return it just because I changed my mind\?/);
  assert.match(first.stdout, /cannot be returned for a change of mind/i);
  assert.match(first.stdout, /personalized-change-of-mind/);
  assert.match(first.stdout, /expected/i);
});

test('identifies stale Brook policy while the quoted agent answer remains supported', () => {
  const result = run('demo', '--stale');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /PASS\s+ Alder Workshop/);
  assert.match(result.stdout, /DRIFT\s+ Brook Studio/);
  assert.match(result.stdout, /9 passed \| 1 storefront drift \| 0 agent errors/);
  assert.match(result.stdout, /replay/i);
  assert.match(result.stdout, /30 days/);
  assert.match(result.stdout, /personalized-change-of-mind/);
  assert.match(result.stdout, /storefront.*(outdated|drift)|(?:outdated|drift).*storefront/is);
  assert.match(result.stdout, /supported/i);
});

test('can select stock and returns separately', () => {
  const stock = run('demo', '--scenario', 'stock');
  assert.equal(stock.status, 0, stock.stderr);
  assert.match(stock.stdout, /Trail Tee/);
  assert.match(stock.stdout, /could not be confirmed/i);
  assert.match(stock.stdout, /2 passed \| 0 storefront drift \| 0 agent errors/);
  assert.doesNotMatch(stock.stdout, /Field Mug/);
  const returns = run('demo', '--scenario', 'returns', '--stale');
  assert.equal(returns.status, 1, returns.stderr);
  assert.match(returns.stdout, /1 passed \| 1 storefront drift \| 0 agent errors/);
  assert.match(returns.stdout, /Field Mug/);
  assert.doesNotMatch(returns.stdout, /Trail Tee/);
  assert.doesNotMatch(returns.stdout, /CAD 32\.95/);
});

test('price replay shows the selected market and amount for each store', () => {
  const result = run('demo', '--scenario', 'price');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Expected fact: MUG-01, US market, USD 24\.95/);
  assert.match(result.stdout, /Expected fact: MUG-01, CA market, CAD 32\.95/);
  assert.match(result.stdout, /alder\/field-mug\.html#price-us/);
  assert.match(result.stdout, /brook\/field-mug\.html#price-ca/);
  assert.match(result.stdout, /2 passed \| 0 storefront drift \| 0 agent errors/);
  assert.doesNotMatch(result.stdout, /Trail Tee|change-of-mind/);
});

test('shipping shows each destination with separate handling and transit estimates', () => {
  const result = run('demo', '--scenario', 'shipping');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Question: .*delivery to Oregon\?/);
  assert.match(result.stdout, /Question: .*delivery to Maine\?/);
  assert.match(result.stdout, /Oregon, handling 1-2 business days, transit 3-5 business days \(estimate only\)/);
  assert.match(result.stdout, /Maine, handling 2-3 business days, transit 4-6 business days \(estimate only\)/);
  assert.match(result.stdout, /alder\/shipping\.html#shipping-oregon/);
  assert.match(result.stdout, /brook\/shipping\.html#shipping-maine/);
  assert.match(result.stdout, /2 passed \| 0 storefront drift \| 0 agent errors/);
  assert.doesNotMatch(result.stdout, /\{region\}|Trail Tee|change-of-mind|USD 24/);
});

test('customization reports the selected variant and exact eligibility citation for each store', () => {
  const result = run('demo', '--scenario', 'customization');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Question: .*personalize the Trail Tee in size M\?/);
  assert.match(result.stdout, /Question: .*personalize the Trail Tee in size S\?/);
  assert.match(result.stdout, /TEE-01-M, size M, personalization unavailable/);
  assert.match(result.stdout, /TEE-01-S, size S, personalization available/);
  assert.match(result.stdout, /alder\/trail-tee\.html#personalize-tee-01-m/);
  assert.match(result.stdout, /brook\/trail-tee\.html#personalize-tee-01-s/);
  assert.doesNotMatch(result.stdout, /\{size\}|printing-banner|Field Mug|in stock/i);
  assert.match(result.stdout, /2 passed \| 0 storefront drift \| 0 agent errors/);
});

test('rejects unknown demo options', () => {
  const result = run('demo', '--not-an-option');
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Unknown|option|Usage/i);
});

test('rejects unknown scenarios', () => {
  const result = run('demo', '--scenario', 'unknown');
  assert.equal(result.status, 2);
});
