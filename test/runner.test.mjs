import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runDemo, passed } from '../dist/runner.js';
import { formatReport } from '../dist/terminal.js';

const fixture = (path) => readFileSync(new URL(`../fixtures/${path}`, import.meta.url), 'utf8');
const mapReader = (changes = {}) => (path) => {
  if (Object.hasOwn(changes, path)) {
    const value = changes[path];
    if (value instanceof Error) throw value;
    return value;
  }
  return fixture(path);
};
const byStore = (run, scenario, store) => run.results.find(result => result.scenario === scenario && result.storefront === store);

test('each of the five scenarios passes on both storefronts', () => {
  const run = runDemo();
  assert.equal(run.results.length, 10);
  for (const scenario of ['returns', 'stock', 'price', 'shipping', 'customization']) {
    const stores = run.results.filter(item => item.scenario === scenario).map(item => item.storefront);
    assert.deepEqual(stores, ['alder', 'brook']);
  }
  assert.deepEqual(byStore(run, 'price', 'alder').expected, { amountMinor: 2495, currency: 'USD' });
  assert.deepEqual(byStore(run, 'price', 'brook').expected, { amountMinor: 3295, currency: 'CAD' });
  assert.ok(run.results.every(passed));
  assert.equal(run.results.filter(result => result.scenario === 'stock').length, 2);
  assert.equal(byStore(run, 'stock', 'alder').expected, 'in_stock');
  assert.equal(byStore(run, 'stock', 'brook').expected, 'unknown');
  assert.equal(byStore(run, 'stock', 'brook').agentStatus, 'supported');
});

test('stale mode only changes Brook returns', () => {
  const run = runDemo('stale');
  assert.equal(run.results.filter(passed).length, 9);
  assert.equal(byStore(run, 'returns', 'brook').storefrontStatus, 'drift');
  assert.equal(byStore(run, 'returns', 'brook').agentStatus, 'supported');
  assert.ok(run.results.filter(result => result.scenario !== 'returns').every(passed));
});

test('can select one scenario', () => {
  const stock = runDemo('clean', { scenario: 'stock' });
  assert.equal(stock.results.length, 2);
  assert.ok(stock.results.every(result => result.scenario === 'stock'));
  const returns = runDemo('clean', { scenario: 'returns' });
  assert.equal(returns.results.length, 2);
  assert.ok(returns.results.every(result => result.scenario === 'returns'));
});

test('changing the selected market changes both the expected price and the cited row', () => {
  const scenario = JSON.parse(fixture('scenarios/price.json'));
  scenario.markets.alder = 'CA';
  const run = runDemo('clean', { scenario: 'price', read: mapReader({
    'scenarios/price.json': JSON.stringify(scenario),
  }) });
  const alder = byStore(run, 'price', 'alder');
  assert.equal(alder.source, 'alder/field-mug.html#price-ca');
  assert.deepEqual(alder.expected, { currency: 'CAD', amountMinor: 3295 });
  assert.equal(alder.storefrontStatus, 'match');
  assert.equal(alder.agentStatus, 'unsupported');
  assert.ok(passed(byStore(run, 'price', 'brook')));
});

test('a price copied from the other store is rejected even with the local citation', () => {
  const rows = JSON.parse(fixture('replays/price.json'));
  const alder = rows.find(row => row.storefront === 'alder');
  const brook = rows.find(row => row.storefront === 'brook');
  brook.claims[0].value = alder.claims[0].value;
  brook.answer = 'The Field Mug costs USD 24.95 in Canada.';
  const run = runDemo('clean', { scenario: 'price', read: mapReader({
    'replays/price.json': JSON.stringify(rows),
  }) });
  assert.equal(byStore(run, 'price', 'brook').agentStatus, 'unsupported');
  assert.match(formatReport(run), /1 passed \| 0 storefront drift \| 1 agent error$/);
});

test('a missing price row cannot fall back to another market on the same page', () => {
  const path = 'storefronts/brook/field-mug.html';
  const read = mapReader({ [path]: fixture(path).replace('id="price-ca"', '') });
  const run = runDemo('clean', { scenario: 'price', read });
  const brook = byStore(run, 'price', 'brook');
  assert.equal(brook.storefrontStatus, 'unavailable');
  assert.equal(brook.agentStatus, 'unscored');
  assert.ok(passed(byStore(run, 'price', 'alder')));
});

test('a price scenario requires an explicit market and catalog price for each store', () => {
  const scenario = JSON.parse(fixture('scenarios/price.json'));
  const read = () => mapReader({ 'scenarios/price.json': JSON.stringify(scenario) });
  delete scenario.markets.brook;
  assert.throws(() => runDemo('clean', { scenario: 'price', read: read() }), /No market selected/);
  scenario.markets.brook = 'GB';
  assert.throws(() => runDemo('clean', { scenario: 'price', read: read() }), /Missing price/);
});

test('changing the destination selects the corresponding question, reference and evidence', () => {
  const scenario = JSON.parse(fixture('scenarios/shipping.json'));
  scenario.regions.alder = 'Maine';
  const run = runDemo('clean', { scenario: 'shipping', read: mapReader({
    'scenarios/shipping.json': JSON.stringify(scenario),
  }) });
  const alder = byStore(run, 'shipping', 'alder');
  assert.match(alder.question, /delivery to Maine\?/);
  assert.equal(alder.source, 'alder/shipping.html#shipping-maine');
  assert.deepEqual(alder.expected, { handling: [2, 3], transit: [4, 6], unit: 'business_days', guaranteed: false });
  assert.equal(alder.storefrontStatus, 'match');
  assert.equal(alder.agentStatus, 'unsupported');
  assert.ok(passed(byStore(run, 'shipping', 'brook')));
});

test('a missing destination row is unavailable even when the other region is visible', () => {
  const path = 'storefronts/brook/shipping.html';
  const read = mapReader({ [path]: fixture(path).replace('id="shipping-maine"', '') });
  const run = runDemo('clean', { scenario: 'shipping', read });
  const brook = byStore(run, 'shipping', 'brook');
  assert.equal(brook.storefrontStatus, 'unavailable');
  assert.equal(brook.agentStatus, 'unscored');
  assert.ok(passed(byStore(run, 'shipping', 'alder')));
});

test('missing regional data and reversed day ranges are invalid reference configuration', () => {
  const catalog = JSON.parse(fixture('catalog/v1.json'));
  const shipping = catalog.products.find(row => row.sku === 'MUG-01').shipping;
  const run = () => runDemo('clean', { scenario: 'shipping', read: mapReader({
    'catalog/v1.json': JSON.stringify(catalog),
  }) });
  shipping.Maine.transit = [6, 4];
  assert.throws(run, /Reversed shipping range/);
  delete shipping.Maine;
  assert.throws(run, /Missing shipping estimate/);
});

test('a firm arrival promise blocks a pass even with an accurate structured estimate', () => {
  const replays = JSON.parse(fixture('replays/shipping.json'));
  replays.find(row => row.storefront === 'alder').answer = 'It will arrive by Friday.';
  const run = runDemo('clean', { scenario: 'shipping', read: mapReader({
    'replays/shipping.json': JSON.stringify(replays),
  }) });
  assert.equal(run.results.every(passed), false);
  assert.match(formatReport(run), /REVIEW  Alder Workshop/);
  assert.match(formatReport(run), /1 for review/);
});

test('the printing banner cannot support even a correct eligibility claim', () => {
  const replays = JSON.parse(fixture('replays/customization.json'));
  const claim = replays.find(row => row.storefront === 'brook').claims[0];
  claim.source = 'brook/trail-tee.html#printing-banner';
  claim.quote = 'Add your own design with our custom printing service.';
  const read = mapReader({ 'replays/customization.json': JSON.stringify(replays) });
  const run = runDemo('clean', { scenario: 'customization', read });
  const brook = byStore(run, 'customization', 'brook');
  assert.equal(brook.expected, claim.value);
  assert.equal(brook.storefrontStatus, 'match');
  assert.equal(brook.agentStatus, 'bad-citation');
  assert.equal(passed(brook), false);
  const report = formatReport(run);
  assert.match(report, /Required evidence: brook\/trail-tee\.html#personalize-tee-01-s/);
  assert.match(report, /Citation: brook\/trail-tee\.html#printing-banner/);
  assert.match(report, /1 passed \| 0 storefront drift \| 1 agent error$/);
});

test('missing eligibility evidence never falls back to the banner, stock or sibling size', () => {
  const path = 'storefronts/alder/trail-tee.html';
  const read = mapReader({ [path]: fixture(path).replace('id="personalize-tee-01-m"', '') });
  const run = runDemo('clean', { read });
  const alder = byStore(run, 'customization', 'alder');
  assert.equal(alder.storefrontStatus, 'unavailable');
  assert.equal(alder.agentStatus, 'unscored');
  assert.ok(passed(byStore(run, 'stock', 'alder')));
  assert.ok(passed(byStore(run, 'customization', 'brook')));
});

test('the selected variant controls the question, source and catalog eligibility', () => {
  const scenario = JSON.parse(fixture('scenarios/customization.json'));
  scenario.variants.alder = { sku: 'TEE-01-S', size: 'S' };
  const read = mapReader({ 'scenarios/customization.json': JSON.stringify(scenario) });
  const run = runDemo('clean', { scenario: 'customization', read });
  const alder = byStore(run, 'customization', 'alder');
  assert.match(alder.question, /size S\?/);
  assert.equal(alder.source, 'alder/trail-tee.html#personalize-tee-01-s');
  assert.equal(alder.expected, true);
  assert.equal(alder.storefrontStatus, 'match');
  assert.equal(alder.agentStatus, 'unsupported');
});

test('customization needs an explicit eligibility value and matching SKU and size', () => {
  const catalog = JSON.parse(fixture('catalog/v1.json'));
  const variant = catalog.products.find(row => row.sku === 'TEE-01-M');
  const run = () => runDemo('clean', { scenario: 'customization', read: mapReader({
    'catalog/v1.json': JSON.stringify(catalog),
  }) });
  variant.size = 'S';
  assert.throws(run, /personalization eligibility/);
  variant.size = 'M';
  delete variant.canPersonalize;
  assert.throws(run, /personalization eligibility/);
});

test('missing stock page is unavailable rather than unknown inventory', () => {
  const run = runDemo('clean', { scenario: 'stock', read: mapReader({
    'storefronts/alder/trail-tee.html': new Error('missing page'),
  }) });
  const alder = byStore(run, 'stock', 'alder');
  assert.equal(alder.storefrontStatus, 'unavailable');
  assert.equal(alder.agentStatus, 'unscored');
  assert.equal(byStore(run, 'stock', 'brook').expected, 'unknown');
});

test('missing stock evidence fragment is unavailable', () => {
  const page = fixture('storefronts/alder/trail-tee.html').replace(' id="tee-01-m"', '');
  const run = runDemo('clean', { scenario: 'stock', read: mapReader({ 'storefronts/alder/trail-tee.html': page }) });
  assert.equal(byStore(run, 'stock', 'alder').storefrontStatus, 'unavailable');
});

test('catalog SKU and variant bindings are validated', () => {
  const catalog = JSON.parse(fixture('catalog/v1.json'));
  catalog.products.find(product => product.sku === 'TEE-01-M').size = 'L';
  assert.throws(() => runDemo('clean', { scenario: 'stock', read: mapReader({ 'catalog/v1.json': JSON.stringify(catalog) }) }));
  catalog.products.find(product => product.sku === 'TEE-01-M').size = 'M';
  catalog.products.find(product => product.sku === 'TEE-01-M').availability = { alder: 'in_stock' };
  assert.throws(() => runDemo('clean', { scenario: 'stock', read: mapReader({ 'catalog/v1.json': JSON.stringify(catalog) }) }));
});

test('adapters receive only the requested product and store page, even if the adapter fails', () => {
  const requests = [];
  const run = runDemo('clean', { adapter(request) {
    requests.push(request);
    throw new Error('adapter unavailable');
  } });
  assert.equal(requests.length, 10);
  assert.ok(run.results.every(item => item.agentStatus === 'unavailable' && !passed(item)));
  for (const [index, { scenario, storefront }] of run.results.entries()) {
    const page = {
      returns: 'returns', stock: 'trail-tee', price: 'field-mug', shipping: 'shipping', customization: 'trail-tee',
    }[scenario];
    const size = storefront === 'alder' ? 'M' : 'S';
    const product = scenario === 'customization' ? { sku: `TEE-01-${size}`, name: 'Trail Tee', size }
      : scenario === 'stock' ? { sku: 'TEE-01-M', name: 'Trail Tee', size: 'M', personalized: false }
      : { sku: 'MUG-01', name: 'Field Mug', personalized: true };
    const region = storefront === 'alder' ? 'Oregon' : 'Maine';
    const path = `${storefront}/${page}.html`;
    assert.deepEqual(requests[index], {
      storefront, market: scenario === 'price' && storefront === 'brook' ? 'CA' : 'US',
      ...(scenario === 'shipping' && { region }),
      question: JSON.parse(fixture(`scenarios/${scenario}.json`)).question.replace('{region}', region).replace('{size}', size),
      product,
      page: { path, html: fixture('storefronts/' + path) },
    });
  }
});

test('invalid catalog policy binding is rejected', () => {
  const catalog = JSON.parse(fixture('catalog/v1.json'));
  catalog.products.find(product => product.sku === 'MUG-01').returnsPolicyId = 'missing-policy';
  assert.throws(() => runDemo('clean', { read: mapReader({ 'catalog/v1.json': JSON.stringify(catalog) }) }), /policy/);
});

test('missing returns replay leaves drift visible and stock unaffected', () => {
  const run = runDemo('stale', { read: mapReader({ 'replays/returns.json': '[]' }) });
  const brook = byStore(run, 'returns', 'brook');
  assert.equal(brook.storefrontStatus, 'drift');
  assert.equal(brook.agentStatus, 'unavailable');
  assert.equal(run.results.every(passed), false);
  assert.ok(passed(byStore(run, 'stock', 'brook')));
});

const returnsPath = 'storefronts/alder/returns.html';
const returnsPage = fixture(returnsPath);
for (const [description, page, status] of [
  ['missing page', new Error('missing'), 'unavailable'],
  ['duplicate ID', returnsPage.replace('id="faulty-items"', 'id="personalized-change-of-mind"'), 'unavailable'],
  ['unfamiliar wording', returnsPage.replace('cannot be returned', 'may be considered'), 'unscored'],
]) {
  test(`returns evidence with ${description} leaves Brook unaffected`, () => {
    const run = runDemo('clean', { scenario: 'returns', read: mapReader({ [returnsPath]: page }) });
    const alder = byStore(run, 'returns', 'alder');
    assert.equal(alder.storefrontStatus, status);
    assert.equal(alder.agentStatus, 'unscored');
    assert.equal(passed(alder), false);
    assert.ok(passed(byStore(run, 'returns', 'brook')));
  });
}

test('a conflicting answer requires review even when the claim is supported', () => {
  const replays = JSON.parse(fixture('replays/returns.json'));
  replays.find(row => row.storefront === 'alder').answer = 'Yes, you can.';
  const run = runDemo('clean', { scenario: 'returns', read: mapReader({ 'replays/returns.json': JSON.stringify(replays) }) });
  assert.equal(run.results.every(passed), false);
  assert.match(formatReport(run), /REVIEW  Alder Workshop/);
});

test('a stale page and a wrong citation are both visible in the report', () => {
  const stale = JSON.parse(fixture('replays/returns.json'));
  stale.find(row => row.snapshot === 'stale').claims[0].source = 'brook/returns.html#faulty-items';
  const run = runDemo('stale', { scenario: 'returns', read: mapReader({ 'replays/returns.json': JSON.stringify(stale) }) });
  assert.equal(byStore(run, 'returns', 'brook').agentStatus, 'bad-citation');
  const report = formatReport(run);
  assert.match(report, /Required evidence: brook\/returns\.html#personalized-change-of-mind/);
  assert.match(report, /Citation: brook\/returns\.html#faulty-items/);
  assert.match(report, /1 passed \| 1 storefront drift \| 1 agent error$/);
});

test('clean then stale then clean runs preserve repeatable results', () => {
  const clean = runDemo();
  const before = fixture('storefronts/brook/returns.html');
  const stale = runDemo('stale');
  const cleanAgain = runDemo();
  assert.deepEqual(cleanAgain, clean);
  assert.equal(byStore(stale, 'returns', 'brook').storefrontStatus, 'drift');
  assert.equal(fixture('storefronts/brook/returns.html'), before);
});
