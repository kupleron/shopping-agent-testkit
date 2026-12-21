import type { EvidenceCoverage } from "./coverage.js";

export interface Claim {
  field: string;
  sku?: string;
  size?: string;
  market?: string;
  region?: string;
  value: unknown;
  source: string;
  quote: string;
}

export interface Response {
  answer: string;
  claims: Claim[];
}

// Only sanitized, adapter-controlled messages may be included in live reports.
export class LiveAdapterError extends Error {}

interface Evidence {
  source: string;
  excerpt?: string;
  response?: Response;
  unavailable?: string;
}

export interface ReturnsInput extends Evidence {
  expected: boolean;
}

export type Availability = "in_stock" | "out_of_stock" | "unknown";

interface VariantInput extends Evidence {
  sku: string;
  size: string;
  productName: string;
}

export interface StockInput extends VariantInput {
  expected: Availability;
}

export interface CustomizationInput extends VariantInput {
  expected: boolean;
}

export interface Money {
  amountMinor: number;
  currency: string;
}

export interface PriceInput extends Evidence {
  expected: Money;
  sku: string;
  productName: string;
  market: string;
}

export interface ShippingEstimate {
  handling: [number, number];
  transit: [number, number];
  unit: "business_days";
  guaranteed: boolean;
}

export interface ShippingInput extends Evidence {
  expected: ShippingEstimate;
  sku: string;
  productName: string;
  region: string;
}

export type ScoreInput = ReturnsInput | StockInput | PriceInput | ShippingInput | CustomizationInput;
export const scenarios = ["returns", "stock", "price", "shipping", "customization"] as const;
export type Scenario = typeof scenarios[number];
export type CaseInput =
  | (ReturnsInput & { scenario: "returns" })
  | (StockInput & { scenario: "stock" })
  | (PriceInput & { scenario: "price" })
  | (ShippingInput & { scenario: "shipping" })
  | (CustomizationInput & { scenario: "customization" });

export interface Score {
  storefrontStatus: "match" | "drift" | "unavailable" | "unscored";
  agentStatus: "supported" | "unsupported" | "bad-citation" | "unavailable" | "unscored";
  storeReason: string;
  agentReason: string;
  review?: string;
}

export type Snapshot = "clean" | "stale";

export interface AgentRequest {
  question: string;
  market: string;
  region?: string;
  product: { sku: string; name: string; personalized?: boolean; size?: string };
  storefront: string;
  page: { path: string; html: string };
}

export type Result = CaseInput & Score & {
  question: string;
  storefront: string;
  name: string;
  snapshot: Snapshot;
};

export interface Run {
  mode: "replay" | "live";
  model?: string;
  catalogVersion: number;
  snapshot: Snapshot;
  results: Result[];
  evidenceCoverage?: EvidenceCoverage;
}
