import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_VERIFY_URL,
  OilPriceAPI,
  ValidationError,
  calculateFuelSurcharge,
  type Ed25519Jwk,
  type SignatureReceipt,
} from "../src/index.js";

describe("Fuel Surcharge & Audit-Ready Signed Receipt helper", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calculates per-mile rate, DOE bracket FSC %, and total surcharge for mileage basis", () => {
    const receipt: SignatureReceipt = {
      verified: true,
      keyId: "opa-ed25519-2026-v1",
      algorithm: "Ed25519",
      timestamp: "1798079735",
      contentSha256: "a".repeat(64),
      signature: "v1=fake",
      verifyUrl: DEFAULT_VERIFY_URL,
    };

    const result = calculateFuelSurcharge({
      fuelPrice: 3.85,
      basePrice: 1.25,
      mpg: 6.0,
      miles: 450,
      commodityCode: "DIESEL_USD",
      sourceTimestamp: "2026-12-24T02:00:00Z",
      signatureReceipt: receipt,
    });

    expect(result.priceAboveBase).toBe(2.6);
    expect(result.perMileRate).toBe(0.4333);
    expect(result.fscPercent).toBe(43);
    expect(result.totalSurcharge).toBe(195);
    expect(result.basis).toBe("per_mile");
    expect(result.commodityCode).toBe("DIESEL_USD");
    expect(result.sourceTimestamp).toBe("2026-12-24T02:00:00Z");
    expect(result.signatureReceipt).toEqual(receipt);
    expect(result.verifyUrl).toBe(DEFAULT_VERIFY_URL);
  });

  it("calculates percent-of-freight total surcharge using explicit carrier surchargePercent", () => {
    const result = calculateFuelSurcharge({
      fuelPrice: 3.92,
      surchargePercent: 46.32,
      baseFreightCost: 1200,
      commodityCode: "DIESEL_USD",
    });

    expect(result.fscPercent).toBe(46.32);
    expect(result.totalSurcharge).toBe(555.84);
    expect(result.basis).toBe("percent_of_freight");
    expect(result.signatureReceipt).toBeNull();
    expect(result.verifyUrl).toBe(DEFAULT_VERIFY_URL);
  });

  it("clamps surcharge to zero when fuel price is at or below baseline peg", () => {
    const result = calculateFuelSurcharge({
      fuelPrice: 1.1,
      basePrice: 1.25,
      miles: 300,
    });

    expect(result.priceAboveBase).toBe(0);
    expect(result.perMileRate).toBe(0);
    expect(result.fscPercent).toBe(0);
    expect(result.totalSurcharge).toBe(0);
  });

  it("rejects invalid numeric inputs with ValidationError", () => {
    expect(() => calculateFuelSurcharge({ fuelPrice: -1 })).toThrow(ValidationError);
    expect(() => calculateFuelSurcharge({ fuelPrice: 3.5, mpg: 0 })).toThrow(ValidationError);
    expect(() => calculateFuelSurcharge({ fuelPrice: Number.NaN })).toThrow(ValidationError);
    expect(() => calculateFuelSurcharge({ fuelPrice: 3.5, increment: -0.05 })).toThrow(ValidationError);
  });

  it("fetches latest diesel price, verifies Ed25519 receipt offline, and returns an audit-ready receipt", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const exported = publicKey.export({ format: "jwk" }) as { kty: "OKP"; crv: "Ed25519"; x: string };
    const jwk: Ed25519Jwk = { kty: "OKP", crv: "Ed25519", kid: "opa-fsc-key-1", x: exported.x };

    const body = JSON.stringify({
      status: "success",
      data: {
        code: "DIESEL_USD",
        price: 3.85,
        formatted: "$3.85",
        currency: "USD",
        unit: "gallon",
        created_at: "2026-12-24T01:00:00Z",
        source_timestamp: "2026-12-24T00:45:00Z",
        type: "spot_price",
        source: "eia",
      },
    });
    const sha = createHash("sha256").update(body, "utf8").digest("hex");
    const ts = "1798079735";
    const sig = `v1=${sign(null, Buffer.from(`${ts}.${sha}`, "utf8"), privateKey).toString("base64url")}`;

    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(body, {
        status: 200,
        headers: {
          "content-type": "application/json",
          "X-OilPriceAPI-Key-Id": jwk.kid,
          "X-OilPriceAPI-Signature-Algorithm": "Ed25519",
          "X-OilPriceAPI-Signature-Timestamp": ts,
          "X-OilPriceAPI-Content-SHA256": sha,
          "X-OilPriceAPI-Signature": sig,
          "X-OilPriceAPI-Verify-URL": "https://www.oilpriceapi.com/verify",
        },
      }),
    );

    const client = new OilPriceAPI({
      apiKey: "fixture_key_not_a_real_credential",
      retries: 0,
    });

    const fsc = await client.fuelSurcharge.calculateFromLatestPrice({
      commodity: "DIESEL_USD",
      basePrice: 1.25,
      mpg: 6.0,
      miles: 600,
      verify: true,
      verifyOptions: { jwks: [jwk] },
    });

    expect(fsc.fuelPrice).toBe(3.85);
    expect(fsc.perMileRate).toBe(0.4333);
    expect(fsc.totalSurcharge).toBe(260);
    expect(fsc.sourceTimestamp).toBe("2026-12-24T00:45:00Z");
    expect(fsc.signatureReceipt?.verified).toBe(true);
    expect(fsc.signatureReceipt?.keyId).toBe("opa-fsc-key-1");
    expect(fsc.verifyUrl).toBe("https://www.oilpriceapi.com/verify");
  });
});
