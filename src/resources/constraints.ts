/**
 * Energy Supply Constraints Resource
 *
 * Access OilPriceAPI's Energy Supply Constraints endpoints:
 * - `GET /v1/constraints/monitors`: source-attributed catalog of public-agency
 *   Global & North American supply constraint monitors (all plans).
 * - `GET /v1/constraints/us`: U.S. national seasonal supply-pressure index
 *   (beta, Starter+ plans).
 * - `GET /v1/constraints/padd/:padd`: PADD 1–5 regional seasonal supply-pressure
 *   index (beta, Starter+ plans).
 */

import type { OilPriceAPI } from "../client.js";
import { ValidationError } from "../errors.js";

export type ConstraintMonitorRegion = "north_america" | "europe" | "global";
export type ConstraintMonitorCategory =
  | "infrastructure"
  | "power_grid"
  | "waterways_weather"
  | "maritime"
  | "compliance_positioning";
export type ConstraintMonitorApiStatus = "live_beta" | "web_monitor";
export type ConstraintPadd = 1 | 2 | 3 | 4 | 5;

const ALLOWED_REGIONS: ReadonlySet<string> = new Set([
  "north_america",
  "europe",
  "global",
]);
const ALLOWED_CATEGORIES: ReadonlySet<string> = new Set([
  "infrastructure",
  "power_grid",
  "waterways_weather",
  "maritime",
  "compliance_positioning",
]);

export interface ConstraintMonitor {
  id: string;
  name: string;
  region: ConstraintMonitorRegion;
  category: ConstraintMonitorCategory;
  agency_source: string;
  update_cadence: string;
  web_url: string;
  api_status: ConstraintMonitorApiStatus;
  api_endpoint: string | null;
  related_commodity_codes: string[];
}

export interface ConstraintMonitorsFilters {
  region: ConstraintMonitorRegion | null;
  category: ConstraintMonitorCategory | null;
  available_regions: ConstraintMonitorRegion[];
  available_categories: ConstraintMonitorCategory[];
}

export interface ConstraintMonitorsResponse {
  monitors: ConstraintMonitor[];
  total: number;
  filters: ConstraintMonitorsFilters;
}

export interface ConstraintMonitorsOptions {
  region?: ConstraintMonitorRegion | (string & {});
  category?: ConstraintMonitorCategory | (string & {});
}

export interface ConstraintComponentSource {
  agency: string;
  series_id?: string;
  [key: string]: unknown;
}

export interface ConstraintComponent {
  source: ConstraintComponentSource;
  [key: string]: unknown;
}

export interface ConstraintRegionSnapshot {
  region: string;
  beta: boolean;
  schema_version: string;
  generated_at: string;
  source_collected_at: string;
  next_release?: string | null;
  components: Record<string, ConstraintComponent>;
  warnings: string[];
  [key: string]: unknown;
}

function normalizeFilter(
  value: string | undefined,
  allowed: ReadonlySet<string>,
  name: string,
): string | undefined {
  if (value === undefined) return undefined;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return undefined;
  if (!allowed.has(normalized)) {
    throw new ValidationError(
      `Invalid ${name} filter '${value}'. Allowed values: ${[...allowed].join(", ")}.`,
    );
  }
  return normalized;
}

function normalizePadd(padd: ConstraintPadd | number | string): ConstraintPadd {
  let num: number;
  if (typeof padd === "number") {
    if (!Number.isInteger(padd)) {
      throw new ValidationError(`Invalid padd '${padd}'. Use 1 through 5.`);
    }
    num = padd;
  } else if (typeof padd === "string") {
    const cleaned = padd.trim().toLowerCase().replace(/^padd\s*/, "");
    if (!/^[1-5]$/.test(cleaned)) {
      throw new ValidationError(
        `Invalid padd '${padd}'. Use 1 through 5 (or 'padd1'..'padd5').`,
      );
    }
    num = Number(cleaned);
  } else {
    throw new ValidationError("padd must be an integer 1 through 5");
  }
  if (num < 1 || num > 5) {
    throw new ValidationError(`Invalid padd '${padd}'. Use 1 through 5.`);
  }
  return num as ConstraintPadd;
}

export class ConstraintsResource {
  constructor(private client: OilPriceAPI) {}

  /**
   * List OilPriceAPI's source-attributed Energy Supply Constraint monitors.
   *
   * Calls `GET /v1/constraints/monitors`.
   */
  async monitors(options?: ConstraintMonitorsOptions): Promise<ConstraintMonitorsResponse> {
    const params: Record<string, string> = {};
    const region = normalizeFilter(options?.region, ALLOWED_REGIONS, "region");
    const category = normalizeFilter(options?.category, ALLOWED_CATEGORIES, "category");
    if (region) params.region = region;
    if (category) params.category = category;

    return this.client["request"]<ConstraintMonitorsResponse>("/v1/constraints/monitors", params);
  }

  /**
   * Get the U.S. national Energy Supply Constraints index (beta).
   *
   * Calls `GET /v1/constraints/us`.
   */
  async us(): Promise<ConstraintRegionSnapshot> {
    return this.client["request"]<ConstraintRegionSnapshot>("/v1/constraints/us", {});
  }

  /**
   * Get a PADD 1–5 regional Energy Supply Constraints index (beta).
   *
   * Calls `GET /v1/constraints/padd/{padd}`.
   */
  async padd(padd: ConstraintPadd | number | string): Promise<ConstraintRegionSnapshot> {
    const num = normalizePadd(padd);
    return this.client["request"]<ConstraintRegionSnapshot>(
      `/v1/constraints/padd/${encodeURIComponent(String(num))}`,
      {},
    );
  }
}
