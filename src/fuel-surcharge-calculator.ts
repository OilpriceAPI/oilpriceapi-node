/**
 * Pure, zero-dependency Fuel Surcharge & Audit-Ready Signed Receipt helper.
 *
 * Computes freight / maritime fuel surcharge percentages, per-mile rates, and
 * invoice totals while attaching the underlying source timestamp and Ed25519
 * {@link SignatureReceipt} for independent invoice audits.
 */

import { ValidationError } from "./errors.js";
import { DEFAULT_VERIFY_URL, type SignatureReceipt } from "./verification.js";

/** Default DOE baseline diesel peg ($1.25/gallon). */
export const DEFAULT_FSC_BASE_PRICE = 1.25;

/** Default fleet fuel efficiency (6.0 miles per gallon). */
export const DEFAULT_FSC_MPG = 6.0;

/** Default DOE diesel bracket increment ($0.06/gallon per 1% FSC step). */
export const DEFAULT_FSC_INCREMENT = 0.06;

/** Default percentage-point increase per DOE bracket increment. */
export const DEFAULT_FSC_PERCENT_PER_INCREMENT = 1.0;

/** Input parameters for {@link calculateFuelSurcharge}. */
export interface FuelSurchargeCalculationInput {
  /** Current diesel or bunker fuel price (e.g. USD/gallon or USD/MT). */
  fuelPrice: number;
  /** Baseline / peg fuel price where the surcharge starts (default: 1.25). */
  basePrice?: number;
  /** Fleet fuel efficiency in miles per gallon for per-mile rate calculation (default: 6.0). */
  mpg?: number;
  /**
   * Price step increment used to compute bracketed FSC % above `basePrice`
   * (default: 0.06). Ignored when `surchargePercent` is explicitly provided.
   */
  increment?: number;
  /**
   * Percentage points added per `increment` step above `basePrice` (default: 1.0).
   * Ignored when `surchargePercent` is explicitly provided.
   */
  percentPerIncrement?: number;
  /**
   * Explicit fuel surcharge percentage (e.g. from `client.fuelSurcharge.ltl.latest(...)`).
   * When supplied, overrides the bracket calculation for `fscPercent`.
   */
  surchargePercent?: number;
  /** Shipment distance in miles; computes `totalSurcharge = perMileRate * miles`. */
  miles?: number;
  /** Base freight/linehaul cost; computes `totalSurcharge = baseFreightCost * (fscPercent / 100)` when `miles` is omitted. */
  baseFreightCost?: number;
  /** Commodity code used (e.g. `DIESEL_USD`, `VLSFO_USD`). */
  commodityCode?: string;
  /** Currency code (default: `"USD"`). */
  currency?: string;
  /** Fuel unit (default: `"gallon"`). */
  unit?: string;
  /** Source timestamp of the price observation used for the calculation. */
  sourceTimestamp?: string;
  /** Attached Ed25519 signature receipt from the API response, if available. */
  signatureReceipt?: SignatureReceipt | null;
  /** Public verification URL for independent invoice audits. */
  verifyUrl?: string;
}

/** Audit-ready fuel surcharge calculation result with attached provenance. */
export interface FuelSurchargeCalculation {
  /** Fuel price used in the calculation. */
  fuelPrice: number;
  /** Baseline / peg fuel price. */
  basePrice: number;
  /** Non-negative price delta above baseline (`max(0, fuelPrice - basePrice)`). */
  priceAboveBase: number;
  /** Fleet MPG used for per-mile surcharge rate. */
  mpg: number;
  /** Fuel surcharge percentage (rounded to 2 decimal places). */
  fscPercent: number;
  /** Per-mile fuel surcharge rate (`max(0, (fuelPrice - basePrice) / mpg)`, rounded to 4 decimals). */
  perMileRate: number;
  /** Total invoice fuel surcharge (rounded to 2 decimals) when `miles` or `baseFreightCost` is provided; otherwise `null`. */
  totalSurcharge: number | null;
  /** Distance in miles, when provided. */
  miles?: number;
  /** Base freight cost, when provided. */
  baseFreightCost?: number;
  /** Basis used for `totalSurcharge`. */
  basis: "per_mile" | "percent_of_freight" | "rate_only";
  /** Commodity code associated with `fuelPrice`, when provided. */
  commodityCode?: string;
  /** Currency code (default: `"USD"`). */
  currency: string;
  /** Fuel unit (default: `"gallon"`). */
  unit: string;
  /** Source timestamp from the underlying price observation. */
  sourceTimestamp?: string;
  /** Attached Ed25519 signature receipt for audit verification, or `null` if unavailable. */
  signatureReceipt: SignatureReceipt | null;
  /** Public verification URL for independent invoice audits. */
  verifyUrl: string;
  /** ISO 8601 timestamp when this calculation was generated. */
  calculatedAt: string;
}

function assertNonNegativeFinite(value: number, name: string): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new ValidationError(`${name} must be a finite non-negative number`);
  }
}

function assertPositiveFinite(value: number, name: string): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new ValidationError(`${name} must be a finite positive number`);
  }
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Pure, zero-dependency fuel surcharge calculation with audit-ready signed receipt attachment.
 *
 * @example
 * ```typescript
 * import { OilPriceAPI, calculateFuelSurcharge } from "oilpriceapi";
 *
 * const client = new OilPriceAPI({ apiKey: process.env.OILPRICEAPI_KEY });
 * const [diesel] = await client.getLatestPrices({ commodity: "DIESEL_USD" });
 *
 * const fsc = calculateFuelSurcharge({
 *   fuelPrice: diesel.price,
 *   basePrice: 1.25,
 *   mpg: 6.0,
 *   miles: 450,
 *   commodityCode: diesel.code,
 *   sourceTimestamp: diesel.source_timestamp ?? diesel.created_at,
 *   signatureReceipt: client.lastSignatureReceipt,
 * });
 * ```
 */
export function calculateFuelSurcharge(
  input: FuelSurchargeCalculationInput,
): FuelSurchargeCalculation {
  assertNonNegativeFinite(input.fuelPrice, "fuelPrice");

  const basePrice = input.basePrice ?? DEFAULT_FSC_BASE_PRICE;
  assertNonNegativeFinite(basePrice, "basePrice");

  const mpg = input.mpg ?? DEFAULT_FSC_MPG;
  assertPositiveFinite(mpg, "mpg");

  const increment = input.increment ?? DEFAULT_FSC_INCREMENT;
  assertPositiveFinite(increment, "increment");

  const percentPerIncrement = input.percentPerIncrement ?? DEFAULT_FSC_PERCENT_PER_INCREMENT;
  assertNonNegativeFinite(percentPerIncrement, "percentPerIncrement");

  if (input.surchargePercent !== undefined) {
    assertNonNegativeFinite(input.surchargePercent, "surchargePercent");
  }
  if (input.miles !== undefined) {
    assertNonNegativeFinite(input.miles, "miles");
  }
  if (input.baseFreightCost !== undefined) {
    assertNonNegativeFinite(input.baseFreightCost, "baseFreightCost");
  }

  const priceAboveBaseRaw = Math.max(0, input.fuelPrice - basePrice);
  const priceAboveBase = roundTo(priceAboveBaseRaw, 4);
  const perMileRaw = priceAboveBaseRaw / mpg;
  const perMileRate = roundTo(perMileRaw, 4);

  let fscPercent: number;
  if (input.surchargePercent !== undefined) {
    fscPercent = roundTo(input.surchargePercent, 2);
  } else if (priceAboveBaseRaw === 0) {
    fscPercent = 0;
  } else {
    const steps = Math.floor((priceAboveBaseRaw + 1e-9) / increment);
    fscPercent = roundTo(steps * percentPerIncrement, 2);
  }

  let totalSurcharge: number | null = null;
  let basis: FuelSurchargeCalculation["basis"] = "rate_only";

  if (input.miles !== undefined) {
    basis = "per_mile";
    totalSurcharge = roundTo(perMileRaw * input.miles, 2);
  } else if (input.baseFreightCost !== undefined) {
    basis = "percent_of_freight";
    totalSurcharge = roundTo(input.baseFreightCost * (fscPercent / 100), 2);
  }

  const signatureReceipt = input.signatureReceipt ?? null;
  const verifyUrl = input.verifyUrl ?? signatureReceipt?.verifyUrl ?? DEFAULT_VERIFY_URL;

  const result: FuelSurchargeCalculation = {
    fuelPrice: input.fuelPrice,
    basePrice,
    priceAboveBase,
    mpg,
    fscPercent,
    perMileRate,
    totalSurcharge,
    basis,
    currency: input.currency ?? "USD",
    unit: input.unit ?? "gallon",
    signatureReceipt,
    verifyUrl,
    calculatedAt: new Date().toISOString(),
  };

  if (input.miles !== undefined) result.miles = input.miles;
  if (input.baseFreightCost !== undefined) result.baseFreightCost = input.baseFreightCost;
  if (input.commodityCode !== undefined) result.commodityCode = input.commodityCode;
  if (input.sourceTimestamp !== undefined) result.sourceTimestamp = input.sourceTimestamp;

  return result;
}
