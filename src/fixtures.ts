import { readFileSync } from "node:fs";
import { parse, type DefaultTreeAdapterTypes as Html } from "parse5";
import { z } from "zod";
import type { CaseInput, Response, Scenario, Snapshot } from "./model.js";

export type Reader = (path: string) => string;
export const readFixture: Reader = path => readFileSync(new URL("../fixtures/" + path, import.meta.url), "utf8");

const text = z.string().trim().min(1);
const identifier = z.string().regex(/^[a-z][a-z0-9-]*$/);
const marketCode = z.string().regex(/^[A-Z]{2}$/);
const regionName = z.string().regex(/^[A-Za-z]+(?:[ -][A-Za-z]+)*$/);
const days = z.number().int().nonnegative();
const dayRange = z.tuple([days, days]).refine(([min, max]) => min <= max, "Reversed shipping range");
const baseScenario = z.object({
  id: identifier,
  question: text,
  sku: text,
  market: marketCode,
  storefronts: z.array(identifier).min(1).refine(stores => new Set(stores).size === stores.length, "Duplicate store"),
  acceptableEvidence: z.tuple([z.string().regex(/^[a-z][a-z0-9-]*\.html#[a-z][a-z0-9-]*$/)]),
});

const catalogVersion = z.number().int().positive();
const schemas = {
  returns: baseScenario.extend({
    reference: z.object({ catalogVersion, policyId: identifier, field: z.literal("changeOfMindAllowed") }),
  }),
  stock: baseScenario.extend({
    size: text,
    reference: z.object({ catalogVersion, field: z.literal("availability") }),
  }),
  price: baseScenario.omit({ market: true }).extend({
    markets: z.record(identifier, marketCode),
    reference: z.object({ catalogVersion, field: z.literal("price") }),
    acceptableEvidence: z.tuple([z.string().regex(/^[a-z][a-z0-9-]*\.html#price-\{market\}$/)]),
  }),
  shipping: baseScenario.extend({
    question: text.includes("{region}"),
    regions: z.record(identifier, regionName),
    reference: z.object({ catalogVersion, field: z.literal("shipping") }),
    acceptableEvidence: z.tuple([z.string().regex(/^[a-z][a-z0-9-]*\.html#shipping-\{region\}$/)]),
  }),
  customization: baseScenario.omit({ sku: true }).extend({
    question: text.includes("{size}"),
    variants: z.record(identifier, z.object({ sku: z.string().regex(/^[A-Za-z0-9-]+$/), size: text })),
    reference: z.object({ catalogVersion, field: z.literal("canPersonalize") }),
    acceptableEvidence: z.tuple([z.string().regex(/^[a-z][a-z0-9-]*\.html#personalize-\{sku\}$/)]),
  }),
};

const catalogSchema = z.object({
  version: z.number().int(),
  products: z.array(z.object({
    sku: text, name: text, personalized: z.boolean(), returnsPolicyId: identifier,
    size: text.optional(),
    canPersonalize: z.boolean().optional(),
    availability: z.record(identifier, z.enum(["in_stock", "out_of_stock", "unknown"])).optional(),
    prices: z.record(marketCode, z.object({
      amountMinor: z.number().int().nonnegative(),
      currency: z.string().regex(/^[A-Z]{3}$/),
    })).optional(),
    shipping: z.record(regionName, z.strictObject({
      handling: dayRange, transit: dayRange, unit: z.literal("business_days"), guaranteed: z.literal(false),
    })).optional(),
  })),
  policies: z.record(identifier, z.object({ changeOfMindAllowed: z.boolean() })),
});

export function loadCases(read: Reader, selected: readonly Scenario[]) {
  const scenarios = selected.map(key => schemas[key].parse(JSON.parse(read(`scenarios/${key}.json`))));
  const version = scenarios[0].reference.catalogVersion;
  const catalog = catalogSchema.parse(JSON.parse(read(`catalog/v${version}.json`)));
  const cases = scenarios.flatMap(data => {
    const [evidence] = data.acceptableEvidence;
    if (catalog.version !== version || data.reference.catalogVersion !== version) {
      throw new Error(`Scenario ${data.id} must use shared catalog v${version}.`);
    }
    return data.storefronts.map(storefront => {
      const requestedSku = "variants" in data ? data.variants[storefront]?.sku : data.sku;
      if (!requestedSku) throw new Error(`No variant selected for ${storefront} in ${data.id}.`);
      const products = catalog.products.filter(row => row.sku === requestedSku);
      if (products.length !== 1) throw new Error(`Cannot resolve SKU ${requestedSku} in shared catalog v${version}.`);
      const { sku, name, personalized, size, canPersonalize, availability, prices, shipping, returnsPolicyId } = products[0];
      const product = { sku, name, ...(size && { size }), ...(!("variants" in data) && { personalized }) };
      const market = "markets" in data ? data.markets[storefront] : data.market;
      if (!market) throw new Error(`No market selected for ${storefront} in ${data.id}.`);
      let question = data.question;
      const source = `${storefront}/${evidence.replace("{market}", market.toLowerCase())}`;
      let input: CaseInput;
      if ("variants" in data) {
        if (size !== data.variants[storefront].size || canPersonalize === undefined) {
          throw new Error(`Missing personalization eligibility for ${sku}, size ${data.variants[storefront].size}.`);
        }
        question = question.replaceAll("{size}", size);
        input = {
          scenario: "customization", sku, productName: name, size, expected: canPersonalize,
          source: source.replace("{sku}", sku.toLowerCase()),
        };
      } else if ("regions" in data) {
        const region = data.regions[storefront];
        if (!Object.hasOwn(data.regions, storefront)) throw new Error(`No destination selected for ${storefront}.`);
        if (!shipping || !Object.hasOwn(shipping, region)) {
          throw new Error(`Missing shipping estimate for ${sku} in ${region}.`);
        }
        question = question.replaceAll("{region}", region);
        const slug = region.toLowerCase().replaceAll(" ", "-");
        input = {
          scenario: "shipping", sku, productName: name, region,
          source: source.replace("{region}", slug), expected: shipping[region],
        };
      } else if ("markets" in data) {
        const expected = prices?.[market];
        if (!expected) throw new Error(`Missing price for ${sku} in market ${market}.`);
        input = { scenario: "price", source, sku, productName: name, market, expected };
      } else if ("size" in data) {
        if (size !== data.size || !availability || !Object.hasOwn(availability, storefront)) {
          throw new Error(`Missing stock reference for ${sku}, size ${data.size}, at ${storefront}.`);
        }
        input = { scenario: "stock", source, sku, size, productName: name, expected: availability[storefront] };
      } else {
        const { policyId, field } = data.reference;
        if (returnsPolicyId !== policyId || !Object.hasOwn(catalog.policies, policyId)) {
          throw new Error(`Cannot resolve policy ${policyId} for SKU ${sku}.`);
        }
        input = { scenario: "returns", source, expected: catalog.policies[policyId][field] };
      }
      return { question, market, product, storefront, input };
    });
  });
  return { catalogVersion: version, cases };
}

const replaySchema = z.object({
  storefront: identifier,
  snapshot: z.enum(["clean", "stale"]),
  answer: text,
  claims: z.array(z.object({
    field: z.string(), value: z.unknown(), source: z.string(), quote: z.string(),
    sku: z.string().optional(), size: z.string().optional(), market: z.string().optional(),
    region: z.string().optional(),
  })),
});

export function replay(read: Reader, scenario: Scenario, storefront: string, snapshot: Snapshot): Response {
  const rows = z.array(z.looseObject({ storefront: z.string(), snapshot: z.string() }))
    .parse(JSON.parse(read(`replays/${scenario}.json`)));
  const selected = rows.filter(row => row.storefront === storefront && row.snapshot === snapshot);
  if (selected.length !== 1) throw new Error(`Expected one ${snapshot} replay for ${storefront}, found ${selected.length}.`);
  const { answer, claims } = replaySchema.parse(selected[0]);
  return { answer, claims };
}

// Match a single DOM fragment. Never search the page for the expected quote.
export function extractEvidence(html: string, fragment: string) {
  const matches: string[] = [];
  let name = "";
  function visit(node: Html.Node): string {
    if ("value" in node) return node.value;
    if (!("childNodes" in node)) return "";
    if ("tagName" in node && ["script", "style", "template"].includes(node.tagName)) return "";
    const content = node.childNodes.map(visit).join("");
    if ("tagName" in node) {
      if (node.tagName === "h1" && !name) name = content.trim();
      if (node.attrs.some(attr => attr.name === "id" && attr.value === fragment)) matches.push(content.trim());
    }
    return content;
  }
  visit(parse(html));
  if (matches.length !== 1 || !matches[0]) throw new Error(`Expected one nonempty #${fragment} excerpt.`);
  return { name, excerpt: matches[0] };
}
