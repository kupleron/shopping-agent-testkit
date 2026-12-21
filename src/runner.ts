import { extractEvidence, loadCases, readFixture, replay, type Reader } from "./fixtures.js";
import { evaluateCoverage } from "./coverage.js";
import {
  LiveAdapterError,
  scenarios,
  type AgentRequest,
  type CaseInput,
  type Response,
  type Result,
  type Run,
  type Scenario,
  type Snapshot,
} from "./model.js";
import { scoreCustomization, scorePrice, scoreReturns, scoreShipping, scoreStock } from "./scorer.js";

interface Options {
  scenario?: Scenario;
  read?: Reader;
}

interface ReplayOptions extends Options {
  adapter?: (request: AgentRequest) => Response;
  evidenceCoverage?: boolean;
}

interface LiveOptions extends Options {
  model: string;
  adapter: (request: AgentRequest, scenario: Scenario) => Promise<Response>;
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

type StorefrontCase = ReturnType<typeof loadCases>["cases"][number];

interface PreparedCase {
  context: Pick<Result, "question" | "storefront" | "name" | "snapshot">;
  input: CaseInput;
  request?: AgentRequest;
}

function prepareCase(
  { question, market, product, storefront, input }: StorefrontCase,
  snapshot: Snapshot,
  read: Reader,
): PreparedCase {
  // Only Brook's returns page changes. A missing override must not fall back to a clean page.
  const stale = snapshot === "stale" && input.scenario === "returns" && storefront === "brook";
  const selected = stale ? "stale" : "clean";
  const [pagePath, fragment] = input.source.split("#");
  try {
    const html = read(`${stale ? "overrides/stale" : "storefronts"}/${pagePath}`);
    const page = extractEvidence(html, fragment);
    return {
      context: { question, storefront, name: page.name || storefront, snapshot: selected },
      input: { ...input, excerpt: page.excerpt },
      request: {
        question, market, product: { ...product }, storefront, page: { path: pagePath, html },
        ...(input.scenario === "shipping" && { region: input.region }),
      },
    };
  } catch (error) {
    return {
      context: { question, storefront, name: storefront, snapshot: selected },
      input: { ...input, unavailable: `Evidence unavailable for ${input.source}. ${detail(error)}` },
    };
  }
}

function scoreCase({ context, input }: PreparedCase): Result {
  return { ...context, ...input, ...evaluate(input) };
}

export function runDemo(snapshot: Snapshot = "clean", options: ReplayOptions = {}): Run {
  const { read = readFixture, scenario, adapter } = options;
  if (options.evidenceCoverage && scenario && scenario !== "price") {
    throw new Error("--evidence-coverage requires the full demo or --scenario price.");
  }
  // These labeled replays are separate from the storefront requests sent to adapters.
  const coverage = options.evidenceCoverage
    ? evaluateCoverage(JSON.parse(read("coverage/variant-price.json")))
    : undefined;
  const { catalogVersion, cases } = loadCases(read, scenario ? [scenario] : scenarios);
  const results = cases.map(item => {
    const prepared = prepareCase(item, snapshot, read);
    const { context, input, request } = prepared;
    if (request) {
      try {
        input.response = adapter
          ? adapter(request)
          : replay(read, input.scenario, context.storefront, context.snapshot);
      } catch (error) {
        input.unavailable = `Adapter unavailable. ${detail(error)}`;
      }
    }
    return scoreCase(prepared);
  });
  return { mode: "replay", catalogVersion, snapshot, results, ...(coverage && { evidenceCoverage: coverage }) };
}

export async function runLive(snapshot: Snapshot, options: LiveOptions): Promise<Run> {
  const { read = readFixture, scenario, model, adapter } = options;
  const { catalogVersion, cases } = loadCases(read, scenario ? [scenario] : scenarios);
  const results: Result[] = [];
  for (const item of cases) {
    const prepared = prepareCase(item, snapshot, read);
    const { input, request } = prepared;
    if (request) {
      try {
        input.response = await adapter(request, input.scenario);
      } catch (error) {
        input.unavailable = error instanceof LiveAdapterError ? error.message : "Live request failed.";
      }
    }
    results.push(scoreCase(prepared));
  }
  return { mode: "live", model, catalogVersion, snapshot, results };
}
