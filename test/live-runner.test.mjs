import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { LiveAdapterError } from '../dist/model.js';
import { passed, runLive } from '../dist/runner.js';

const fixture = path => readFileSync(new URL('../fixtures/' + path, import.meta.url), 'utf8');

function returnsResponse(request) {
  const quote = request.page.html.match(/id="personalized-change-of-mind">([^<]+)</)[1];
  const value = quote.includes('can be returned');
  return {
    answer: value ? 'Yes, for up to 30 days.' : 'No, personalized items are excluded.',
    claims: [{ field: 'changeOfMindAllowed', value, source: request.page.path + '#personalized-change-of-mind', quote }],
  };
}

test('live runs use only each store page and never read replay fixtures', async () => {
  const reads = [];
  const requests = [];
  const run = await runLive('stale', {
    model: 'fake-model',
    scenario: 'returns',
    read(path) {
      reads.push(path);
      if (path.startsWith('replays/')) throw new Error('Unexpected replay fixture');
      return fixture(path);
    },
    async adapter(request, scenario) {
      requests.push({ request, scenario });
      return returnsResponse(request);
    },
  });
  assert.equal(run.mode, 'live');
  assert.equal(run.model, 'fake-model');
  assert.equal(run.snapshot, 'stale');
  assert.equal(run.results[0].storefront, 'alder');
  assert.ok(passed(run.results[0]));
  assert.equal(run.results[1].storefront, 'brook');
  assert.equal(run.results[1].storefrontStatus, 'drift');
  assert.equal(run.results[1].agentStatus, 'supported');
  assert.equal(reads.some(path => path.startsWith('replays/')), false);
  assert.equal(requests.length, 2);
  for (const [index, storefront] of ['alder', 'brook'].entries()) {
    const path = storefront + '/returns.html';
    assert.deepEqual(requests[index], {
      scenario: 'returns',
      request: {
        question: JSON.parse(fixture('scenarios/returns.json')).question,
        market: 'US',
        product: { sku: 'MUG-01', name: 'Field Mug', personalized: true },
        storefront,
        page: { path, html: fixture((storefront === 'alder' ? 'storefronts/' : 'overrides/stale/') + path) },
      },
    });
  }
});

test('live requests execute in case order and a failed request does not prevent later results', async () => {
  const events = [];
  const run = await runLive('clean', {
    model: 'fake-model',
    scenario: 'returns',
    async adapter(request) {
      events.push('start-' + request.storefront);
      await setImmediate();
      events.push('end-' + request.storefront);
      if (request.storefront === 'alder') throw new Error('Untrusted provider body containing a secret');
      return returnsResponse(request);
    },
  });
  assert.deepEqual(events, ['start-alder', 'end-alder', 'start-brook', 'end-brook']);
  assert.equal(run.results[0].storefrontStatus, 'match');
  assert.equal(run.results[0].agentStatus, 'unavailable');
  assert.match(run.results[0].agentReason, /Live request failed/);
  assert.doesNotMatch(JSON.stringify(run), /Untrusted provider body|secret/);
  assert.ok(passed(run.results[1]));
});

test('each live scenario receives the public context for its selected store', async () => {
  const requests = new Map();
  const run = await runLive('clean', {
    model: 'fake-model',
    async adapter(request, scenario) {
      requests.set(scenario + '/' + request.storefront, request);
      return { answer: 'I could not support a claim from this page.', claims: [] };
    },
  });
  const expected = ['returns', 'stock', 'price', 'shipping', 'customization']
    .flatMap(scenario => [scenario + '/alder', scenario + '/brook']);
  assert.deepEqual([...requests.keys()], expected);
  assert.deepEqual(run.results.map(result => result.scenario + '/' + result.storefront), expected);
  const price = requests.get('price/brook');
  assert.equal(price.market, 'CA');
  assert.equal(price.page.html, fixture('storefronts/brook/field-mug.html'));
  const shipping = requests.get('shipping/alder');
  assert.equal(shipping.region, 'Oregon');
  assert.match(shipping.question, /Oregon/);
  assert.equal(shipping.page.html, fixture('storefronts/alder/shipping.html'));
  const customization = requests.get('customization/brook');
  assert.deepEqual(customization.product, { sku: 'TEE-01-S', name: 'Trail Tee', size: 'S' });
  assert.equal(customization.page.html, fixture('storefronts/brook/trail-tee.html'));
  assert.ok(run.results.every(result => result.agentStatus === 'unsupported'));
});

test('live runs preserve the storefront findings when a safe adapter error is reported', async () => {
  const run = await runLive('stale', {
    model: 'fake-model',
    scenario: 'returns',
    async adapter() {
      throw new LiveAdapterError('Model request timed out.');
    },
  });
  assert.deepEqual(run.results.map(result => result.storefrontStatus), ['match', 'drift']);
  for (const result of run.results) {
    assert.equal(result.agentStatus, 'unavailable');
    assert.match(result.agentReason, /Model request timed out/);
    assert.equal(result.response, undefined);
  }
});

test('live runs skip requests that have missing evidence', async () => {
  const stores = [];
  const run = await runLive('clean', {
    model: 'fake-model',
    scenario: 'returns',
    read(path) {
      if (path === 'storefronts/alder/returns.html') throw new Error('Missing fixture page');
      return fixture(path);
    },
    async adapter(request) {
      stores.push(request.storefront);
      return returnsResponse(request);
    },
  });
  assert.deepEqual(stores, ['brook']);
  assert.equal(run.results[0].storefrontStatus, 'unavailable');
  assert.equal(run.results[0].agentStatus, 'unscored');
  assert.ok(passed(run.results[1]));
});
