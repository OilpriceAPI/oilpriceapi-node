import { beforeEach, describe, expect, it, vi } from "vitest";
import { OilPriceAPI } from "../../src/client.js";
import { ValidationError } from "../../src/errors.js";
import { SettlementCurveFamily } from "../../src/index.js";

/**
 * UK NBP gas and Irish power have two routes only: the base route (whole curve
 * for one trading date) and /historical (one contract). Rows carry `settlement`,
 * not `last_price`, and NBP currency is "GBp" (pence).
 */
describe("settlement-curve futures families", () => {
  let client: OilPriceAPI;

  beforeEach(() => {
    client = new OilPriceAPI({ apiKey: "test_key_123" });
  });

  const stub = (value: unknown) =>
    vi.spyOn(client as any, "request").mockResolvedValue(value);

  it.each([
    ["nbpGas", "nbp-gas"],
    ["irishPower", "irish-power"],
  ] as const)("futures.%s() reads the base route", async (method, slug) => {
    const body = {
      currency: "GBp",
      unit: "pence per therm",
      trade_date: "2026-12-23",
      contracts: [{ contract: "2027-Q1", period: "quarter", settlement: 161.73, derived: true }],
    };
    const spy = stub(body);
    const family = client.futures[method]();

    expect(family).toBeInstanceOf(SettlementCurveFamily);
    expect(await family.curve()).toEqual(body);
    expect(spy).toHaveBeenLastCalledWith(`/v1/futures/${slug}`, {});

    await family.curve("2026-12-23");
    expect(spy).toHaveBeenLastCalledWith(`/v1/futures/${slug}`, { date: "2026-12-23" });
  });

  it("history sends contract, start_date and end_date", async () => {
    const body = { contract: "2027-Q1", settlements: [{ trade_date: "2026-12-23", settlement: 1 }] };
    const spy = stub(body);

    const history = await client.futures
      .nbpGas()
      .historical("2027-Q1", { startDate: "2026-12-01", endDate: "2026-12-23" });

    expect(history).toEqual(body);
    expect(spy).toHaveBeenCalledWith("/v1/futures/nbp-gas/historical", {
      contract: "2027-Q1",
      start_date: "2026-12-01",
      end_date: "2026-12-23",
    });
  });

  it("history refuses a blank contract before any request", async () => {
    const spy = stub({});
    await expect(client.futures.nbpGas().historical(" ")).rejects.toThrow(ValidationError);
    expect(spy).not.toHaveBeenCalled();
  });

  it.each(["latest", "curve", "historical", "ohlc", "intraday"] as const)(
    "futures.%s() points NBP and Irish power callers to the typed helper",
    async (method) => {
      const spy = stub({});
      for (const [input, helper] of [
        ["nbp-gas", "nbpGas()"],
        ["NBP", "nbpGas()"],
        ["irish-power", "irishPower()"],
        ["isem", "irishPower()"],
      ]) {
        const call = client.futures[method](input);
        await expect(call).rejects.toThrow(ValidationError);
        await expect(call).rejects.toThrow(helper);
      }
      expect(spy).not.toHaveBeenCalled();
    },
  );
});
