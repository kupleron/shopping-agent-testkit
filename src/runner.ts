import { extractEvidence, loadCases, readFixture, replay, type Reader } from "./fixtures.js";
import { scenarios, type AgentRequest, type CaseInput, type Response, type Result, type Run, type Scenario, type Snapshot } from "./model.js";
import { scoreCustomization, scorePrice, scoreReturns, scoreShipping, scoreStock } from "./scorer.js";

interface Options {
  scenario?: Scenario;
  read?: Reader;
  adapter?: (request: AgentRequest) => Response;
}

export function passed(result: Result): boolean {
  return result.storefrontStatus === "match" && result.agentStatus === "supported" && !result.review;
}

function detail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function evaluate(input: CaseInput) {
  switch (input.scenario) {
    case "returns": return scoreReturns(input);
    case "stock": return scoreStock(input);
    case "price": return scorePrice(input);
    case "shipping": return scoreShipping(input);
    case "customization": return scoreCustomization(input);
  }
}

export function runDemo(snapshot: Snapshot = "clean", options: Options = {}): Run {
  const { read = readFixture, adapter } = options;
  const { catalogVersion, cases } = loadCases(read, options.scenario ? [options.scenario] : scenarios);
  const results = cases.map(({ question, market, product, storefront, input }): Result => {
    const { scenario } = input;
    // Only Brook's returns page changes. A missing override must not fall back to a clean page.
    const stale = snapshot === "stale" && scenario === "returns" && storefront === "brook";
    const selected = stale ? "stale" : "clean";
    const [pagePath, fragment] = input.source.split("#");
    let name = storefront;
    let html: string | undefined;
    try {
      html = read(`${stale ? "overrides/stale" : "storefronts"}/${pagePath}`);
      const page = extractEvidence(html, fragment);
      name = page.name || name;
      input.excerpt = page.excerpt;
    } catch (error) {
      input.unavailable = `Evidence unavailable for ${input.source}. ${detail(error)}`;
    }

    if (html !== undefined && input.excerpt !== undefined) {
      try {
        input.response = adapter
          ? adapter({
              question, market, product: { ...product }, storefront, page: { path: pagePath, html },
              ...(input.scenario === "shipping" && { region: input.region }),
            })
          : replay(read, scenario, storefront, selected);
      } catch (error) {
        input.unavailable = `Adapter unavailable. ${detail(error)}`;
      }
    }
    return { question, storefront, name, snapshot: selected, ...input, ...evaluate(input) };
  });

  return { catalogVersion, snapshot, results };
}
