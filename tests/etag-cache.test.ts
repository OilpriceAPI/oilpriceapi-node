import { afterEach, describe, expect, it, vi } from "vitest";
import { EtagCache, OilPriceAPI, type BillingWarning } from "../src/index.js";

const KEY = "fixture_key_not_a_real_credential";

describe("Automatic ETag / If-None-Match (304 Not Modified) conditional caching", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("caches GET responses with ETag, sends If-None-Match, and returns cached data on HTTP 304", async () => {
    const warnings: BillingWarning[] = [];
    const seenIfNoneMatch: Array<string | undefined> = [];

    const payload = {
      status: "success",
      data: {
        code: "BRENT_CRUDE_USD",
        price: 90.45,
        formatted: "$90.45",
        currency: "USD",
        unit: "barrel",
        created_at: "2026-12-24T02:00:00Z",
        type: "spot_price",
        source: "internal",
      },
    };

    let call = 0;
    vi.spyOn(global, "fetch").mockImplementation((async (_url: unknown, init?: RequestInit) => {
      call++;
      const reqHeaders = (init?.headers ?? {}) as Record<string, string>;
      seenIfNoneMatch.push(reqHeaders["If-None-Match"]);

      if (call === 1) {
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: {
            "content-type": "application/json",
            ETag: 'W/"brent-9045"',
          },
        });
      }

      return new Response(null, {
        status: 304,
        statusText: "Not Modified",
        headers: {
          ETag: 'W/"brent-9045"',
          "X-Request-Id": "req_304_hit",
          "X-OilPriceAPI-Billing-Status": "past_due",
          "X-OilPriceAPI-Billing-Action": "https://billing.stripe.com/p/session/update",
        },
      });
    }) as unknown as typeof fetch);

    const client = new OilPriceAPI({
      apiKey: KEY,
      retries: 0,
      onBillingWarning: (w) => warnings.push(w),
    });

    const first = await client.getLatestPrices({ commodity: "BRENT_CRUDE_USD" });
    expect(first[0].price).toBe(90.45);
    expect(seenIfNoneMatch[0]).toBeUndefined();

    // Mutate returned object to prove cache hands out fresh parsed instances
    first[0].price = 9999;

    // Second request via client.raw exposes 304 status + merged headers + uncorrupted cached data
    const second = await client.raw.getLatestPrices({ commodity: "BRENT_CRUDE_USD" });
    expect(seenIfNoneMatch[1]).toBe('W/"brent-9045"');
    expect(second.status).toBe(304);
    expect(second.data[0].price).toBe(90.45);
    expect(second.headers.get("x-request-id")).toBe("req_304_hit");
    expect(warnings).toHaveLength(1);
    expect(warnings[0].status).toBe("past_due");
  });

  it("can be opted out via etagCache: false", async () => {
    const seenIfNoneMatch: Array<string | undefined> = [];
    vi.spyOn(global, "fetch").mockImplementation((async (_url: unknown, init?: RequestInit) => {
      const reqHeaders = (init?.headers ?? {}) as Record<string, string>;
      seenIfNoneMatch.push(reqHeaders["If-None-Match"]);
      return new Response(JSON.stringify({ status: "success", data: { code: "WTI_USD", price: 72.0 } }), {
        status: 200,
        headers: { "content-type": "application/json", ETag: '"wti-1"' },
      });
    }) as unknown as typeof fetch);

    const client = new OilPriceAPI({ apiKey: KEY, retries: 0, etagCache: false });
    await client.getLatestPrices({ commodity: "WTI_USD" });
    await client.getLatestPrices({ commodity: "WTI_USD" });

    expect(seenIfNoneMatch).toEqual([undefined, undefined]);
  });

  it("evicts least-recently-used entries when etagCacheMaxEntries is exceeded", async () => {
    const seenHeaders: Array<{ url: string; inm?: string }> = [];
    vi.spyOn(global, "fetch").mockImplementation((async (url: unknown, init?: RequestInit) => {
      const reqHeaders = (init?.headers ?? {}) as Record<string, string>;
      seenHeaders.push({ url: String(url), inm: reqHeaders["If-None-Match"] });
      return new Response(JSON.stringify({ status: "success", data: { code: "X", price: 1 } }), {
        status: 200,
        headers: { "content-type": "application/json", ETag: `"etag-${String(url)}"` },
      });
    }) as unknown as typeof fetch);

    const client = new OilPriceAPI({ apiKey: KEY, retries: 0, etagCacheMaxEntries: 2 });

    await client.getLatestPrices({ commodity: "A" }); // cache: [A]
    await client.getLatestPrices({ commodity: "B" }); // cache: [A, B]
    await client.getLatestPrices({ commodity: "A" }); // touch A -> cache: [B, A]
    await client.getLatestPrices({ commodity: "C" }); // evict B -> cache: [A, C]
    await client.getLatestPrices({ commodity: "B" }); // B was evicted -> no If-None-Match
    await client.getLatestPrices({ commodity: "C" }); // C still cached -> has If-None-Match

    expect(seenHeaders[2].inm).toContain("by_code=A");
    expect(seenHeaders[4].inm).toBeUndefined();
    expect(seenHeaders[5].inm).toContain("by_code=C");

    client.clearEtagCache();
    await client.getLatestPrices({ commodity: "C" });
    expect(seenHeaders[6].inm).toBeUndefined();
  });

  it("supports ETag 304 caching on the keyless demo endpoint", async () => {
    let call = 0;
    const seenIfNoneMatch: Array<string | undefined> = [];
    vi.spyOn(global, "fetch").mockImplementation((async (_url: unknown, init?: RequestInit) => {
      call++;
      const reqHeaders = (init?.headers ?? {}) as Record<string, string>;
      seenIfNoneMatch.push(reqHeaders["If-None-Match"]);
      if (call === 1) {
        return new Response(
          JSON.stringify({
            status: "success",
            data: { prices: [{ code: "BRENT_CRUDE_USD", price: 90.45 }], meta: { demo_mode: true } },
          }),
          { status: 200, headers: { ETag: 'W/"demo-1"' } },
        );
      }
      return new Response(null, { status: 304, headers: { ETag: 'W/"demo-1"' } });
    }) as unknown as typeof fetch);

    const client = new OilPriceAPI({ apiKey: "", retries: 0 });
    const first = await client.getDemoPrices();
    const second = await client.getDemoPrices();

    expect(first.prices[0].price).toBe(90.45);
    expect(second.prices[0].price).toBe(90.45);
    expect(seenIfNoneMatch).toEqual([undefined, 'W/"demo-1"']);
  });

  it("enforces bounded LRU invariants directly in EtagCache", () => {
    const cache = new EtagCache(2);
    const makeEntry = (etag: string) => ({
      etag,
      rawBody: Buffer.from("{}"),
      text: "{}",
      headers: {},
      status: 200,
    });

    cache.set("k1", makeEntry('"1"'));
    cache.set("k2", makeEntry('"2"'));
    expect(cache.get("k1")?.etag).toBe('"1"');
    cache.set("k3", makeEntry('"3"'));
    expect(cache.size).toBe(2);
    expect(cache.get("k2")).toBeUndefined();
    expect(cache.get("k1")?.etag).toBe('"1"');
    expect(cache.get("k3")?.etag).toBe('"3"');
  });
});
