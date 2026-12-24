import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_VERIFY_URL,
  OilPriceAPI,
  OilPriceAPIError,
  clearJwksCache,
  extractSignatureReceipt,
  verifyOilPriceResponse,
  type Ed25519Jwk,
} from "../src/index.js";

function createTestKeyPair(kid: string) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const exported = publicKey.export({ format: "jwk" }) as {
    kty: "OKP";
    crv: "Ed25519";
    x: string;
  };
  const jwk: Ed25519Jwk = {
    kty: "OKP",
    crv: "Ed25519",
    alg: "EdDSA",
    use: "sig",
    kid,
    x: exported.x,
  };
  return { jwk, privateKey };
}

function signBody(
  rawBody: Buffer | string,
  privateKey: ReturnType<typeof generateKeyPairSync>["privateKey"],
  kid: string,
  timestamp = "1798079735",
  verifyUrl = DEFAULT_VERIFY_URL,
) {
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");
  const sha256Hex = createHash("sha256").update(bodyBuf).digest("hex");
  const canonical = Buffer.from(`${timestamp}.${sha256Hex}`, "utf8");
  const sigBytes = sign(null, canonical, privateKey);
  const signature = `v1=${sigBytes.toString("base64url")}`;
  const headers = new Headers({
    "content-type": "application/json",
    "X-OilPriceAPI-Key-Id": kid,
    "X-OilPriceAPI-Signature-Algorithm": "Ed25519",
    "X-OilPriceAPI-Signature-Timestamp": timestamp,
    "X-OilPriceAPI-Content-SHA256": sha256Hex,
    "X-OilPriceAPI-Signature": signature,
    "X-OilPriceAPI-Verify-URL": verifyUrl,
  });
  return { bodyBuf, sha256Hex, signature, timestamp, headers };
}

describe("Ed25519 zero-dependency offline signature verification", () => {
  beforeEach(() => {
    clearJwksCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearJwksCache();
  });

  it("verifies a real Ed25519 signed response offline with raw bytes", async () => {
    const { jwk, privateKey } = createTestKeyPair("opa-ed25519-2026-v1");
    // Deliberately non-canonical JSON formatting + Unicode to prove raw bytes are hashed verbatim
    const rawBody = Buffer.from(
      '{\n  "status" : "success",\n  "data": { "code": "BRENT_CRUDE_USD", "price": 90.45, "note": "café — €" }\n}',
      "utf8",
    );
    const { headers, sha256Hex, signature } = signBody(rawBody, privateKey, jwk.kid);

    const receipt = await verifyOilPriceResponse(rawBody, headers, {
      jwks: { keys: [jwk] },
    });

    expect(receipt.verified).toBe(true);
    expect(receipt.keyId).toBe("opa-ed25519-2026-v1");
    expect(receipt.algorithm).toBe("Ed25519");
    expect(receipt.contentSha256).toBe(sha256Hex);
    expect(receipt.computedSha256).toBe(sha256Hex);
    expect(receipt.signature).toBe(signature);
    expect(receipt.verifyUrl).toBe(DEFAULT_VERIFY_URL);
    expect(receipt.reason).toBeUndefined();
    expect(receipt.verifiedAt).toBeTruthy();
  });

  it("supports case-insensitive plain-object and Map headers", async () => {
    const { jwk, privateKey } = createTestKeyPair("opa-ed25519-case");
    const rawBody = '{"status":"success","data":{"price":75.25}}';
    const { sha256Hex, signature, timestamp } = signBody(rawBody, privateKey, jwk.kid);

    const plainHeaders = {
      "x-oilpriceapi-key-id": jwk.kid,
      "X-OILPRICEAPI-SIGNATURE-ALGORITHM": "Ed25519",
      "X-OilPriceAPI-Signature-Timestamp": timestamp,
      "x-oilpriceapi-content-sha256": sha256Hex.toUpperCase(),
      "X-OilPriceAPI-Signature": signature,
    };
    const fromPlain = await verifyOilPriceResponse(rawBody, plainHeaders, { publicKeyJwk: jwk });
    expect(fromPlain.verified).toBe(true);

    const mapHeaders = new Map(Object.entries(plainHeaders));
    const fromMap = await verifyOilPriceResponse(rawBody, mapHeaders, { publicKeyJwk: jwk });
    expect(fromMap.verified).toBe(true);
  });

  it("fails on a 1-byte body tamper (SHA-256 mismatch)", async () => {
    const { jwk, privateKey } = createTestKeyPair("opa-ed25519-tamper");
    const rawBody = Buffer.from('{"status":"success","data":{"price":90.45}}', "utf8");
    const { headers } = signBody(rawBody, privateKey, jwk.kid);

    // Flip 1 byte: 90.45 -> 90.46
    const tampered = Buffer.from(rawBody);
    const idx = tampered.indexOf("5");
    tampered[idx] = "6".charCodeAt(0);

    const receipt = await verifyOilPriceResponse(tampered, headers, { jwks: [jwk] });
    expect(receipt.verified).toBe(false);
    expect(receipt.reason).toMatch(/SHA-256 mismatch/i);
    expect(receipt.computedSha256).not.toBe(receipt.contentSha256);
  });

  it("fails when the timestamp or signature is tampered", async () => {
    const { jwk, privateKey } = createTestKeyPair("opa-ed25519-sig-tamper");
    const rawBody = '{"status":"success","data":{"price":88.10}}';
    const { headers } = signBody(rawBody, privateKey, jwk.kid, "1798079735");

    // Mutate timestamp without re-signing
    headers.set("X-OilPriceAPI-Signature-Timestamp", "1798079736");
    const receipt = await verifyOilPriceResponse(rawBody, headers, { jwks: [jwk] });
    expect(receipt.verified).toBe(false);
    expect(receipt.reason).toMatch(/Ed25519 signature verification failed/i);

    await expect(
      verifyOilPriceResponse(rawBody, headers, { jwks: [jwk], throwOnFailure: true }),
    ).rejects.toMatchObject({
      code: "SIGNATURE_VERIFICATION_FAILED",
    });
  });

  it("caches JWKS in memory (1h TTL) and auto-refreshes when an unknown kid arrives during key rotation", async () => {
    const keyV1 = createTestKeyPair("opa-ed25519-2026-v1");
    const keyV2 = createTestKeyPair("opa-ed25519-2026-v2");
    const jwksUrl = "https://jwks.example.test/.well-known/jwks.json";

    let jwksFetchCount = 0;
    const mockFetch = vi.fn(async (input: unknown) => {
      expect(String(input)).toBe(jwksUrl);
      jwksFetchCount++;
      const keys = jwksFetchCount === 1 ? [keyV1.jwk] : [keyV1.jwk, keyV2.jwk];
      return new Response(JSON.stringify({ keys }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const body1 = '{"status":"success","data":{"price":80.0}}';
    const signed1 = signBody(body1, keyV1.privateKey, keyV1.jwk.kid);

    // First verify fetches JWKS
    const res1 = await verifyOilPriceResponse(body1, signed1.headers, {
      jwksUrl,
      fetch: mockFetch,
    });
    expect(res1.verified).toBe(true);
    expect(jwksFetchCount).toBe(1);

    // Second verify with same kid hits memory cache (no extra fetch)
    const res2 = await verifyOilPriceResponse(body1, signed1.headers, {
      jwksUrl,
      fetch: mockFetch,
    });
    expect(res2.verified).toBe(true);
    expect(jwksFetchCount).toBe(1);

    // Key rotation: unknown kid triggers automatic JWKS refresh even before TTL expires
    const body2 = '{"status":"success","data":{"price":81.25}}';
    const signed2 = signBody(body2, keyV2.privateKey, keyV2.jwk.kid);
    const res3 = await verifyOilPriceResponse(body2, signed2.headers, {
      jwksUrl,
      fetch: mockFetch,
    });
    expect(res3.verified).toBe(true);
    expect(res3.keyId).toBe("opa-ed25519-2026-v2");
    expect(jwksFetchCount).toBe(2);

    // Subsequent verify with rotated kid hits refreshed cache
    const res4 = await verifyOilPriceResponse(body2, signed2.headers, {
      jwksUrl,
      fetch: mockFetch,
    });
    expect(res4.verified).toBe(true);
    expect(jwksFetchCount).toBe(2);
  });

  it("extracts client.lastSignatureReceipt and supports automatic verifySignatures + online verifyReceipt", async () => {
    const { jwk, privateKey } = createTestKeyPair("opa-ed25519-client");
    const jwksUrl = "https://api.oilpriceapi.com/.well-known/jwks.json";
    const payload = JSON.stringify({
      status: "success",
      data: { code: "WTI_USD", price: 74.5, currency: "USD", unit: "barrel", created_at: "2026-12-24T00:00:00Z", type: "spot_price", source: "internal" },
    });
    const signed = signBody(payload, privateKey, jwk.kid);

    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation((async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url === jwksUrl) {
        return new Response(JSON.stringify({ keys: [jwk] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/v1/verify")) {
        const sent = JSON.parse(String(init?.body)) as Record<string, string>;
        expect(sent.timestamp).toBe(signed.timestamp);
        expect(sent.signature).toBe(signed.signature);
        expect(sent.content_sha256).toBe(signed.sha256Hex);
        expect(sent.key_id).toBe(jwk.kid);
        expect(sent.body).toBe(payload);
        return new Response(
          JSON.stringify({
            status: "success",
            data: {
              valid: true,
              key_id: jwk.kid,
              algorithm: "Ed25519",
              content_sha256: signed.sha256Hex,
              timestamp: signed.timestamp,
              verified_at: "2026-12-24T02:35:45Z",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(payload, { status: 200, headers: signed.headers });
    }) as unknown as typeof fetch);

    const client = new OilPriceAPI({
      apiKey: "fixture_key_not_a_real_credential",
      retries: 0,
      verifySignatures: true,
      jwksUrl,
    });

    const [price] = await client.getLatestPrices({ commodity: "WTI_USD" });
    expect(price.price).toBe(74.5);
    expect(client.lastSignatureReceipt?.verified).toBe(true);
    expect(client.lastSignatureReceipt?.keyId).toBe(jwk.kid);

    // Online fallback via POST /v1/verify defaults to client.lastSignatureReceipt
    const online = await client.verifyReceipt();
    expect(online.valid).toBe(true);
    expect(online.key_id).toBe(jwk.kid);
    expect(fetchSpy).toHaveBeenCalledTimes(3); // prices + jwks + /v1/verify
  });

  it("throws OilPriceAPIError when verifySignatures is enabled and body was tampered in transit", async () => {
    const { jwk, privateKey } = createTestKeyPair("opa-ed25519-auto-fail");
    const jwksUrl = "https://api.oilpriceapi.com/.well-known/jwks.json";
    const original = JSON.stringify({ status: "success", data: { code: "WTI_USD", price: 74.5 } });
    const tampered = JSON.stringify({ status: "success", data: { code: "WTI_USD", price: 99.5 } });
    const signed = signBody(original, privateKey, jwk.kid);

    vi.spyOn(global, "fetch").mockImplementation((async (input: unknown) => {
      if (String(input) === jwksUrl) {
        return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
      }
      return new Response(tampered, { status: 200, headers: signed.headers });
    }) as unknown as typeof fetch);

    const client = new OilPriceAPI({
      apiKey: "fixture_key_not_a_real_credential",
      retries: 0,
      verifySignatures: true,
      jwksUrl,
    });

    await expect(client.getLatestPrices({ commodity: "WTI_USD" })).rejects.toSatisfy(
      (err: unknown) => {
        expect(err).toBeInstanceOf(OilPriceAPIError);
        expect((err as OilPriceAPIError).code).toBe("SIGNATURE_VERIFICATION_FAILED");
        return true;
      },
    );
  });

  it("returns null from extractSignatureReceipt when no signature headers exist", () => {
    expect(extractSignatureReceipt(new Headers({ "content-type": "application/json" }))).toBeNull();
  });
});
