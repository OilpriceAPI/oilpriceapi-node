import { describe, it, expect, vi, beforeEach } from "vitest";
import { OilPriceAPI, ValidationError } from "../../src/index.js";

describe("ConstraintsResource", () => {
  let client: OilPriceAPI;

  beforeEach(() => {
    client = new OilPriceAPI({ apiKey: "test-key" });
  });

  it("lists constraint monitors without filters", async () => {
    const payload = {
      monitors: [
        {
          id: "us_energy_constraints",
          name: "U.S. Energy Constraints Index (National & PADD 1-5)",
          region: "north_america",
          category: "infrastructure",
          agency_source: "EIA",
          update_cadence: "Weekly",
          web_url: "https://www.oilpriceapi.com/energy-constraints",
          api_status: "live_beta",
          api_endpoint: "/v1/constraints/us",
          related_commodity_codes: ["WTI_USD", "NATURAL_GAS_USD"],
        },
      ],
      total: 1,
      filters: {
        region: null,
        category: null,
        available_regions: ["north_america", "europe", "global"],
        available_categories: [
          "infrastructure",
          "power_grid",
          "waterways_weather",
          "maritime",
          "compliance_positioning",
        ],
      },
    };
    const requestSpy = vi.spyOn(client as any, "request").mockResolvedValue(payload);

    const result = await client.constraints.monitors();

    expect(requestSpy).toHaveBeenCalledWith("/v1/constraints/monitors", {});
    expect(result.total).toBe(1);
    expect(result.monitors[0].id).toBe("us_energy_constraints");
  });

  it("normalizes region and category filters on monitors()", async () => {
    const requestSpy = vi
      .spyOn(client as any, "request")
      .mockResolvedValue({ monitors: [], total: 0, filters: {} });

    await client.constraints.monitors({
      region: "North_America",
      category: "Power_Grid",
    });

    expect(requestSpy).toHaveBeenCalledWith("/v1/constraints/monitors", {
      region: "north_america",
      category: "power_grid",
    });
  });

  it("rejects invalid region or category filters locally", async () => {
    await expect(client.constraints.monitors({ region: "antarctica" })).rejects.toThrow(
      ValidationError,
    );
    await expect(client.constraints.monitors({ category: "invalid" })).rejects.toThrow(
      ValidationError,
    );
  });

  it("fetches US national constraint snapshot", async () => {
    const snapshot = {
      region: "us",
      beta: true,
      schema_version: "0.2",
      generated_at: "2026-11-29T12:00:00Z",
      source_collected_at: "2026-11-28T15:30:00Z",
      components: {},
      warnings: [],
    };
    const requestSpy = vi.spyOn(client as any, "request").mockResolvedValue(snapshot);

    const result = await client.constraints.us();

    expect(requestSpy).toHaveBeenCalledWith("/v1/constraints/us", {});
    expect(result.region).toBe("us");
    expect(result.beta).toBe(true);
  });

  it.each([
    [1, 1],
    [3, 3],
    ["5", 5],
    ["padd2", 2],
    ["PADD4", 4],
  ])("fetches PADD constraint snapshot for %s -> /v1/constraints/padd/%s", async (input, expected) => {
    const requestSpy = vi
      .spyOn(client as any, "request")
      .mockResolvedValue({ region: `padd${expected}`, beta: true, components: {}, warnings: [] });

    const result = await client.constraints.padd(input);

    expect(requestSpy).toHaveBeenCalledWith(`/v1/constraints/padd/${expected}`, {});
    expect(result.region).toBe(`padd${expected}`);
  });

  it.each([0, 6, -1, 2.5, "padd6", "us", ""])("rejects invalid padd %s", async (bad) => {
    await expect(client.constraints.padd(bad as any)).rejects.toThrow(ValidationError);
  });
});
