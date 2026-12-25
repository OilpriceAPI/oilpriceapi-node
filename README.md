# OilPriceAPI Node.js SDK

Official Node.js and TypeScript client for source-timestamped OilPriceAPI energy
data. It provides typed resources, bounded retries, explicit errors, raw response
access, and executable example manifests.

[![npm version](https://img.shields.io/npm/v/oilpriceapi)](https://www.npmjs.com/package/oilpriceapi)
[![Tests](https://github.com/OilpriceAPI/oilpriceapi-node/actions/workflows/test.yml/badge.svg)](https://github.com/OilpriceAPI/oilpriceapi-node/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE)

Mutable offer, catalog, freshness, entitlement, and data-rights wording is
governed by the reviewed
[`product-facts.json`](https://api.oilpriceapi.com/product-facts.json) contract.
Latest available values include source timestamps; cadence, history depth, and
access vary by source, market hours, dataset, and account entitlement.

## Install

```bash
npm install oilpriceapi
```

The SDK requires Node.js 18 or newer. An installed resource helper does not
imply that every dataset or workflow is enabled for an account; confirm access
in the current API response and documentation.

## Authenticate

Create an API key in the [OilPriceAPI dashboard](https://www.oilpriceapi.com/auth/signup?utm_source=node_sdk&utm_medium=sdk)
and provide it through the environment. Do not put a key in source code, a URL,
logs, screenshots, generated artifacts, or issue text.

```bash
export OILPRICEAPI_KEY="your-key-from-the-dashboard"
```

The API authentication header is `Authorization: Token YOUR_API_KEY`.

## First Request With Source Context

The canonical first request is
`GET /v1/prices/latest?by_code=BRENT_CRUDE_USD`. This TypeScript example fails
closed if the response omits the context needed to interpret the value:

```typescript
import { OilPriceAPI } from "oilpriceapi";

const client = new OilPriceAPI({
  apiKey: process.env.OILPRICEAPI_KEY,
  retries: 0,
  timeout: 30_000,
});

const [record] = await client.getLatestPrices({
  commodity: "BRENT_CRUDE_USD",
});

const timestampFields = [
  "as_of",
  "source_timestamp",
  "created_at",
  "updated_at",
] as const;
const timestampField = timestampFields.find(
  (field) => typeof record?.[field] === "string" && record[field].trim(),
);

if (
  !record ||
  !Number.isFinite(record.price) ||
  typeof record.code !== "string" ||
  typeof record.currency !== "string" ||
  typeof record.unit !== "string" ||
  typeof record.source !== "string" ||
  !timestampField
) {
  throw new Error("MALFORMED_RESPONSE: source context is incomplete");
}

console.log({
  code: record.code,
  price: record.price,
  currency: record.currency,
  unit: record.unit,
  source: record.source,
  apiTimestampField: timestampField,
  apiTimestamp: record[timestampField],
  freshness: record.data_status,
});
```

The reviewed standalone form is
[`examples/snippets/latest-price.ts`](examples/snippets/latest-price.ts). CI
type-checks and executes it against production-shaped fixtures, then publishes
its exact code and checksum in the release snippet manifest.

## Several Prices In One Request

`by_code` accepts up to **20 comma-separated commodity codes**, and the whole call
counts as **one request** — not one per code. Batching is the cheapest way to make
an allowance go further: twenty codes in one call stretches it twenty times.

```typescript
const prices = await client.getLatestPrices({
  commodity: "BRENT_CRUDE_USD,WTI_USD,NATURAL_GAS_USD",
});

for (const p of prices) {
  console.log(p.code, p.price, p.currency);
}
```

Asking for more than 20 codes returns `400 Too many commodity codes requested
(max: 20, requested: N)`. An unrecognised code also returns `400`, with a "did you
mean" suggestion — so validate your code list once rather than on every poll.

For current plan allowances and the polling interval that fits them, see
[Rate Limiting](https://docs.oilpriceapi.com/guides/rate-limiting#how-often-to-poll).


## Permit To Production

Well-level production coverage is narrower than permit coverage. Check the live
coverage response before following a permit into monthly production history:

```typescript
const summary = await client.wellProduction.summary();
if (!summary.coverage) {
  throw new Error("MALFORMED_RESPONSE: well-production coverage is missing");
}
const coveredStates = new Set(summary.coverage.well_level_states_with_data ?? []);
const permits = await client.ei.wellPermits.searchLatest({
  states: "TX",
  well_name: "Eagle",
});

for (const permit of permits) {
  if (!coveredStates.has(permit.state_code) || !/^\d{14}$/.test(permit.api_number ?? "")) {
    continue;
  }

  const production = await client.wellProduction.wellDetail(permit.api_number!);
  console.log(permit.well.name, production.data);
}
```

An empty search or history is a valid data state. Do not infer nationwide
well-level coverage from the presence of permit data or an SDK method.

## Watches

`client.subscriptions` manages watches: server-side evaluations of a set of
commodity codes on a fixed interval, read back through a cursor poll. A watch is
not a billing subscription, and pausing or deleting one changes nothing you are
charged.

```typescript
const watch = await client.subscriptions.create({
  name: "Crude desk",
  codes: ["BRENT_CRUDE_USD", "WTI_USD"],
  interval: "1h",
});

await client.subscriptions.pause(watch.id);
await client.subscriptions.update(watch.id, { codes: ["BRENT_CRUDE_USD"], interval: "15m" });
await client.subscriptions.resume(watch.id);

const { events, cursor } = await client.subscriptions.events({ since: 0 });

await client.subscriptions.delete(watch.id);
```

The plan's watch count and minimum interval are enforced by the API. A create
over either limit fails with HTTP 402 and the upgrade details on `rawBody`; an
update below the minimum interval, or with an unknown code, fails with HTTP 422
and the per-field reasons on `rawBody.data.details`. A PATCH that times out is
not replayed and carries `ambiguousWrite: true`, so check with `get()` before
resending.

## CommonJS

```javascript
const { OilPriceAPI } = require("oilpriceapi");

const client = new OilPriceAPI({ apiKey: process.env.OILPRICEAPI_KEY });
const [price] = await client.getLatestPrices({
  commodity: "BRENT_CRUDE_USD",
});
console.log(price.code, price.price, price.currency, price.unit, price.created_at);
```

## UK NBP Gas And Irish Power Settlements

```typescript
const curve = await client.futures.nbpGas().curve("2026-12-23");
const history = await client.futures.irishPower().historical("2027-Q1");
```

NBP is quoted in pence per therm (`currency` is `"GBp"`, not pounds); its
quarters, seasons and years are averages derived from the monthly contracts and
are marked `derived`. Irish power is quoted in EUR per MWh and is thinly traded,
so a settlement may be an exchange estimate. Both are end-of-day values, one per trading date. The UK
day-ahead price is the ordinary code `NATURAL_GAS_NBP_DAY_AHEAD_GBP`, also in
pence per therm.

## Carrier Fuel Surcharges

`client.fuelSurcharge` reads published LTL and parcel carrier fuel surcharges.
Each rate keeps the carrier's `effective_date`, the `source` page it was read
from and `retrieved_at`, so a stale rate is visible rather than looking current.

```typescript
const odfl = await client.fuelSurcharge.ltl.latest("odfl");
console.log(odfl.surcharge_percent, odfl.effective_date, odfl.source);

const history = await client.fuelSurcharge.ltl.history("odfl", { perPage: 52 });
console.log(`${history.history.length} of ${history.meta.total_count} rows`);

const ground = await client.fuelSurcharge.parcel.latest("ups", { serviceLevel: "ground" });
const upsHistory = await client.fuelSurcharge.parcel.history("ups", { serviceLevel: "ground" });
```

An unknown carrier, or a covered carrier with no retrieved rate yet, returns
`404` with `covered_carriers` on `rawBody.data`; it is never reported as a zero
surcharge. Parcel history requires `serviceLevel`. See
[`examples/fuel-surcharge.ts`](examples/fuel-surcharge.ts).

## Cryptographic Response Verification (Ed25519)

OilPriceAPI signs HTTP responses with Ed25519 keys published at
`https://api.oilpriceapi.com/.well-known/jwks.json`. The SDK verifies signatures
offline using Node's built-in `node:crypto` (zero added runtime dependencies),
caches the JWKS in memory for 1 hour, and refreshes automatically when a new
`kid` arrives during key rotation.

```typescript
import { OilPriceAPI, verifyOilPriceResponse } from "oilpriceapi";

// Automatic offline verification on every signed response
const client = new OilPriceAPI({
  apiKey: process.env.OILPRICEAPI_KEY,
  verifySignatures: true,
});

const [brent] = await client.getLatestPrices({ commodity: "BRENT_CRUDE_USD" });
console.log(brent.price, client.lastSignatureReceipt?.verified, client.lastSignatureReceipt?.verifyUrl);

// Standalone offline verification on raw HTTP bytes (never re-serialize JSON)
const raw = await client.raw.getLatestPrices({ commodity: "WTI_USD" });
const receipt = await verifyOilPriceResponse(raw.rawBody!, raw.headers);
if (!receipt.verified) throw new Error(receipt.reason);

// Online verification fallback (POST /v1/verify)
const online = await client.verifyReceipt();
console.log(online.valid, online.key_id);
```

## Maritime & Freight Polling: ETag 304, 402 Recovery & Audit-Ready Fuel Surcharge

GET requests automatically send `If-None-Match` using a bounded in-memory ETag
LRU cache (default 256 entries; opt out with `etagCache: false`) and reuse the
cached payload on HTTP `304 Not Modified`, avoiding redundant transfers while
polling. Proactive billing warnings (`X-OilPriceAPI-Billing-Status` /
`X-OilPriceAPI-Billing-Action`) surface via `onBillingWarning` and
`client.lastBillingWarning`, and HTTP `402` errors expose typed self-serve
recovery links (`creditPackCheckoutUrl`, `checkoutUrl`, `upgradeUrl`,
`portalUrl`).

```typescript
import {
  OilPriceAPI,
  PaymentRequiredError,
  calculateFuelSurcharge,
} from "oilpriceapi";

const client = new OilPriceAPI({
  apiKey: process.env.OILPRICEAPI_KEY,
  etagCache: true, // default: true (bounded 256-entry LRU)
  onBillingWarning: (warning) => {
    console.warn(`Billing status: ${warning.status} -> ${warning.action ?? ""}`);
  },
});

try {
  const [diesel] = await client.getLatestPrices({ commodity: "DIESEL_USD" });

  // Pure, zero-dependency audit-ready FSC receipt for freight/maritime invoices
  const fsc = calculateFuelSurcharge({
    fuelPrice: diesel.price,
    basePrice: 1.25,
    mpg: 6.0,
    miles: 450,
    commodityCode: diesel.code,
    sourceTimestamp: diesel.source_timestamp ?? diesel.created_at,
    signatureReceipt: client.lastSignatureReceipt,
  });

  console.log({
    fscPercent: fsc.fscPercent,
    perMileRate: fsc.perMileRate,
    totalSurcharge: fsc.totalSurcharge,
    verifyUrl: fsc.verifyUrl,
  });
} catch (error) {
  if (error instanceof PaymentRequiredError) {
    console.error("Resolve billing:", {
      creditPack: error.creditPackCheckoutUrl,
      checkout: error.checkoutUrl,
      upgrade: error.upgradeUrl,
      portal: error.portalUrl,
    });
  } else {
    throw error;
  }
}
```

## AI Agent Grounding

Pair `getMarketBrief()` with offline Ed25519 verification so autonomous agents
attach source timestamps, freshness metadata, and verifiable provenance receipts
to every energy-market citation:

```typescript
const agentClient = new OilPriceAPI({
  apiKey: process.env.OILPRICEAPI_KEY,
  verifySignatures: true,
});

const brief = await agentClient.getMarketBrief(["BRENT_CRUDE_USD", "WTI_USD", "NATURAL_GAS_USD"]);
const receipt = agentClient.lastSignatureReceipt;

console.log({
  commodities: brief.commodities,
  signedKeyId: receipt?.keyId,
  contentSha256: receipt?.contentSha256,
  verified: receipt?.verified,
  verifyUrl: receipt?.verifyUrl,
});
```

## Recovery

The package exposes typed errors for customer-recoverable boundaries:

```typescript
import {
  AuthenticationError,
  OilPriceAPI,
  OilPriceAPIError,
  RateLimitError,
  TimeoutError,
  isEntitlementError,
  isQuotaError,
} from "oilpriceapi";

const client = new OilPriceAPI({ apiKey: process.env.OILPRICEAPI_KEY });

try {
  await client.getLatestPrices({ commodity: "BRENT_CRUDE_USD" });
} catch (error) {
  if (error instanceof AuthenticationError) {
    console.error("Replace the missing, expired, or revoked API key.");
  } else if (error instanceof RateLimitError) {
    console.error("Wait for the API-provided reset window.");
  } else if (error instanceof TimeoutError) {
    console.error("Retry once, then check https://status.oilpriceapi.com.");
  } else if (isQuotaError(error)) {
    console.error(
      `Request quota exhausted; ${error.remediationUrl ?? "follow the API-provided recovery details"}.`,
    );
  } else if (isEntitlementError(error)) {
    console.error(`This dataset needs the ${error.requiredPlan ?? "required"} plan.`);
  } else if (error instanceof OilPriceAPIError) {
    console.error(error.requestId ? `Request ID: ${error.requestId}` : "Unexpected API error.");
  } else {
    throw error;
  }
}
```

Executable recovery examples cover 401, 403, 429, and timeout responses under
[`examples/snippets/`](examples/snippets/). Empty or malformed successful
responses should stop processing rather than inventing a price, unit, currency,
source, or timestamp.

All HTTP failures expose `statusCode`, `code`, `requestId`, recovery links and
plan metadata when the API supplies them. `rawBody` and `headers` are retained
for diagnostics; the configured API key is redacted before either is exposed.

## Capabilities

The client includes resources for latest and historical values plus additional
dataset and workflow families. Availability is determined by the live API and
account entitlement, not by the presence of a method or exported type.

- Use [API documentation](https://docs.oilpriceapi.com) for current paths and parameters.
- Use the [commodity catalog](https://www.oilpriceapi.com/commodities) to inspect codes.
- Use [pricing](https://www.oilpriceapi.com/pricing) to review current account options.
- Use the [data usage policy](https://www.oilpriceapi.com/legal/data-usage) before redistributing data.

Standard plans provide API access, normalization, monitoring, and delivery;
they do not transfer ownership of underlying source data or unrestricted raw
data redistribution rights.

## Raw Responses

`client.raw` returns response data together with HTTP status and response
headers when the application needs request IDs, rate-limit metadata, or an
unwrapped payload. Do not log authorization headers or mutable account data.

```typescript
const response = await client.raw.getLatestPrices({
  commodity: "BRENT_CRUDE_USD",
});
console.log(response.status, response.headers.get("x-request-id"), response.data);
```

## Reproducible Examples

Website and documentation snippets are maintained in `examples/snippets/`.
Every release attaches a versioned manifest containing the package version,
minimum runtime, source commit, expected response shape, exact code, and SHA-256
for each example.

```bash
npm run snippets:check
npm run snippets:build -- --source-commit "$(git rev-parse HEAD)"
```

## Development

```bash
npm ci
npm run storefront:check
npm run check:secrets
npm run lint
npm test
npm run build
npm pack --dry-run
```

Live tests require an explicitly supplied non-customer test credential. Unit
and snippet tests use local fixtures and do not print or persist credentials.

## Benchmarks & Provider Comparison (Brent & WTI)

For developers evaluating Brent (`BRENT_CRUDE_USD`) and WTI (`WTI_USD`) crude
oil price APIs across dedicated energy feeds, multi-asset vendors (Twelve Data),
institutional exchange feeds (Databento, ICE, CME, Barchart), and U.S. EIA open
data:

- [Oil Price API Benchmark 2026](https://www.oilpriceapi.com/benchmarks/oil-price-api) — honest trade-off matrix and methodology
- [Open-source benchmark harness](https://github.com/OilpriceAPI/oil-price-api-benchmark) — zero-dependency Python & Node.js runner
- [Crude Oil Price API (WTI & Brent)](https://www.oilpriceapi.com/crude-oil-price-api) — canonical codes and single-call REST JSON access
- Hosted MCP server for AI agents: `https://mcp.oilpriceapi.com/mcp` (`npx -y oilpriceapi-mcp`)

## Support

- [API documentation](https://docs.oilpriceapi.com)
- [Service status](https://status.oilpriceapi.com)
- [Product facts](https://api.oilpriceapi.com/product-facts.json)
- [GitHub issues](https://github.com/OilpriceAPI/oilpriceapi-node/issues)

Licensed under the [MIT License](LICENSE).
