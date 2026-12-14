import { describe, it, expect, afterEach, vi } from "vitest";
import { OilPriceAPI, ValidationError } from "../../src/index.js";

const KEY = "fixture_key_not_a_real_credential";

interface Wire {
  method: string;
  pathname: string;
  params: Record<string, string>;
}

function serve(body: unknown, status = 200): Wire[] {
  const wire: Wire[] = [];
  vi.spyOn(global, "fetch").mockImplementation((async (input: unknown, init: RequestInit) => {
    const url = new URL(String(input));
    wire.push({
      method: (init?.method ?? "GET").toUpperCase(),
      pathname: url.pathname,
      params: Object.fromEntries(url.searchParams),
    });
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof fetch);
  return wire;
}

const client = () => new OilPriceAPI({ apiKey: KEY, retries: 0 });

const FULL_SPARK = {
  status: "success",
  data: {
    zone: "de_lu",
    name: "Germany / Luxembourg (DE-LU)",
    region: "ENTSO-E DE-LU / TTF + EU ETS",
    market: "eu",
    currency: "EUR",
    unit: "EUR/MWh",
    derived_metric: true,
    components_included: true,
    spark_spread: 24.15,
    clean_spark_spread: -2.42,
    srmc: 94.62,
    fuel_cost_per_mwh: 68.05,
    carbon_cost_per_mwh: 26.57,
    carbon_intensity_tco2_per_mwh: 0.388,
    implied_market_heat_rate_mmbtu_per_mwh: 8.89,
    breakeven_efficiency_pct: 54.02,
    dispatch_signal: "out_of_the_money",
    plant: {
      heat_rate_mmbtu_per_mwh: 6.56,
      thermal_efficiency_pct: 52.0,
      default_benchmark_used: true,
      carbon_included: true,
      chp_thermal_efficiency_pct: 35.0,
    },
    chp_thermal_credit_per_mwh: 14.58,
    chp_effective_spread: 12.16,
    fleet_economics: {
      capacity_mw: 50,
      currency: "EUR",
      effective_margin_per_mwh: 12.16,
      hourly_margin: 608,
      daily_margin_24h: 14592,
      annualized_margin_at_100pct_cf: 5326080,
      btm_self_gen_advantage_per_mwh: 12.16,
    },
    historical_context: {
      window_days: 90,
      observations: 64,
      mean: 1.15,
      std: 8.42,
      z_score: -0.42,
      percentile: 34,
      regime: "normal",
      unit: "EUR/MWh",
    },
    components: {
      power: {
        code: "POWER_DE_LU_EUR",
        price: 92.2,
        unit: "EUR/MWh",
        as_of: "2026-12-14T10:00:00Z",
        collected_at: "2026-12-14T10:05:00Z",
        source: "ENTSO-E",
      },
      gas: {
        code: "DUTCH_TTF_EUR",
        price: 35.39,
        unit: "EUR/MWh_th",
        raw_price: 35.39,
        raw_unit: "EUR/MWh_th",
        as_of: "2026-12-14T09:00:00Z",
        collected_at: "2026-12-14T09:05:00Z",
      },
      carbon: {
        code: "EU_CARBON_EUR",
        price: 68.4,
        unit: "EUR/tCO2",
      },
    },
    methodology: {
      formula: "Power (EUR/MWh) - (Gas_EUR_MWh_th + 0.202 * EUA) / Efficiency",
      emission_factor: "0.202 tCO2/MWh_th (NCV)",
    },
    timestamp: "2026-12-14T10:00:00Z",
  },
};

const DERIVED_ONLY_SPARK = {
  status: "success",
  data: {
    zone: "houston",
    name: "ERCOT Houston",
    region: "ERCOT / Houston Ship Channel",
    market: "us",
    currency: "USD",
    unit: "USD/MWh",
    derived_metric: true,
    components_included: false,
    spark_spread: 18.4,
    clean_spark_spread: 18.4,
    dispatch_signal: "in_the_money",
    plant: {
      heat_rate_mmbtu_per_mwh: 7.0,
      thermal_efficiency_pct: 48.74,
      default_benchmark_used: true,
      carbon_included: false,
    },
    historical_context: {
      window_days: 90,
      observations: 75,
      mean: 11.2,
      std: 4.5,
      z_score: 1.6,
      percentile: 92,
      regime: "wide_margin",
      unit: "USD/MWh",
    },
    methodology: {
      formula: "Power ($/MWh) - (Gas ($/MMBtu) * HeatRate) - OptionalCarbon",
      emission_factor: "0.05306 tCO2/MMBtu (EPA HHV)",
    },
    timestamp: "2026-12-14T10:00:00Z",
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("spreads.spark()", () => {
  it("sends programmable plant and CHP options and returns full typed payload", async () => {
    const wire = serve(FULL_SPARK);
    const res = await client().spreads.spark({
      zone: "de_lu",
      efficiency: 52,
      carbonPrice: 68.4,
      chpThermalEfficiency: 35,
      capacityMw: 50,
      includeComponents: true,
    });

    expect(wire[0].pathname).toBe("/v1/spreads/spark");
    expect(wire[0].params).toEqual({
      zone: "de_lu",
      efficiency: "52",
      carbon_price: "68.4",
      chp_thermal_efficiency: "35",
      capacity_mw: "50",
      include_components: "true",
    });
    expect(res.clean_spark_spread).toBe(-2.42);
    expect(res.chp_effective_spread).toBe(12.16);
    expect(res.fleet_economics?.hourly_margin).toBe(608);
    expect(res.historical_context?.z_score).toBe(-0.42);
    expect(res.components?.power.code).toBe("POWER_DE_LU_EUR");
  });

  it("supports derived-only mode (includeComponents: false)", async () => {
    const wire = serve(DERIVED_ONLY_SPARK);
    const res = await client().spreads.spark({
      zone: "houston",
      heatRate: 7.0,
      includeComponents: false,
    });

    expect(wire[0].params).toEqual({
      zone: "houston",
      heat_rate: "7",
      include_components: "false",
    });
    expect(res.components_included).toBe(false);
    expect(res.components).toBeUndefined();
    expect(res.srmc).toBeUndefined();
    expect(res.historical_context?.regime).toBe("wide_margin");
  });

  it("rejects conflicting or out-of-range parameters locally", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    await expect(client().spreads.spark({ heatRate: 7, efficiency: 52 })).rejects.toThrow(
      ValidationError,
    );
    await expect(client().spreads.spark({ heatRate: 2 })).rejects.toThrow(ValidationError);
    await expect(client().spreads.spark({ efficiency: 95 })).rejects.toThrow(ValidationError);
    await expect(client().spreads.spark({ capacityMw: 0.01 })).rejects.toThrow(ValidationError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("spreads.sparkAll()", () => {
  it("returns the typed spark spread matrix and validates market", async () => {
    const wire = serve({
      status: "success",
      data: {
        market: "us",
        derived_metric: true,
        components_included: false,
        zones_requested: 10,
        zones_available: 1,
        spreads: [DERIVED_ONLY_SPARK.data],
      },
    });
    const res = await client().spreads.sparkAll({ market: "us", includeComponents: false });

    expect(wire[0].pathname).toBe("/v1/spreads/spark/all");
    expect(wire[0].params).toEqual({ market: "us", include_components: "false" });
    expect(res.zones_requested).toBe(10);
    expect(res.spreads[0].zone).toBe("houston");

    // @ts-expect-error testing runtime rejection of invalid market
    await expect(client().spreads.sparkAll({ market: "apac" })).rejects.toThrow(ValidationError);
  });
});

describe("spreads.sparkHistorical()", () => {
  it("sends date window and plant params and returns typed history", async () => {
    const wire = serve({
      status: "success",
      data: {
        zone: "de_lu",
        name: "Germany / Luxembourg (DE-LU)",
        market: "eu",
        currency: "EUR",
        unit: "EUR/MWh",
        period: { start: "2026-12-01", end: "2026-12-14" },
        coverage: { from: "2026-12-01", to: "2026-12-14", observations: 1, complete: true },
        data_revised_at: "2026-12-14T00:05:00Z",
        count: 1,
        data: [
          {
            date: "2026-12-14",
            spark_spread: 24.15,
            clean_spark_spread: -2.42,
            srmc: 94.62,
            power_price: 92.2,
            gas_price: 35.39,
            carbon_price: 68.4,
            implied_market_heat_rate_mmbtu_per_mwh: 8.89,
          },
        ],
      },
    });

    const res = await client().spreads.sparkHistorical({
      zone: "de_lu",
      efficiency: 0.52,
      startDate: "2026-12-01",
      endDate: "2026-12-14",
    });

    expect(wire[0].pathname).toBe("/v1/spreads/spark/historical");
    expect(wire[0].params).toEqual({
      zone: "de_lu",
      efficiency: "0.52",
      start_date: "2026-12-01",
      end_date: "2026-12-14",
    });
    expect(res.count).toBe(1);
    expect(res.data[0].clean_spark_spread).toBe(-2.42);
  });
});
