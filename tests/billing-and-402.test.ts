import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OilPriceAPI,
  OilPriceAPIError,
  PaymentRequiredError,
  isPaymentRequiredError,
  isQuotaError,
  type BillingWarning,
} from "../src/index.js";

const KEY = "fixture_key_not_a_real_credential";

describe("Self-serve 402 recovery & proactive billing warning headers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("exposes creditPackCheckoutUrl, checkoutUrl, upgradeUrl, portalUrl from top-level 402 payload and includes clickable links in .message", async () => {
    const body = {
      error: "QUOTA_EXCEEDED",
      message: "Request allowance exhausted for current billing period.",
      checkout_url: "https://checkout.stripe.com/c/pay/cs_live_upgrade",
      credit_pack_checkout_url: "https://checkout.stripe.com/c/pay/cs_live_pack",
      upgrade_url: "https://www.oilpriceapi.com/pricing?plan=pro",
      portal_url: "https://billing.stripe.com/p/session/bps_123",
    };

    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(body), {
        status: 402,
        statusText: "Payment Required",
        headers: { "content-type": "application/json", "x-request-id": "req_402_top" },
      }),
    );

    const client = new OilPriceAPI({ apiKey: KEY, retries: 0 });
    await expect(client.getLatestPrices()).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(PaymentRequiredError);
      expect(error).toBeInstanceOf(OilPriceAPIError);
      expect(isPaymentRequiredError(error)).toBe(true);
      expect(isQuotaError(error)).toBe(true);

      const err = error as PaymentRequiredError;
      expect(err.statusCode).toBe(402);
      expect(err.requestId).toBe("req_402_top");
      expect(err.checkoutUrl).toBe(body.checkout_url);
      expect(err.creditPackCheckoutUrl).toBe(body.credit_pack_checkout_url);
      expect(err.upgradeUrl).toBe(body.upgrade_url);
      expect(err.portalUrl).toBe(body.portal_url);

      // Clickable recovery links included in .message
      expect(err.message).toContain(body.credit_pack_checkout_url);
      expect(err.message).toContain(body.checkout_url);
      expect(err.message).toContain(body.upgrade_url);
      expect(err.message).toContain(body.portal_url);
      return true;
    });
  });

  it("parses nested error and nested credit_pack/billing recovery objects on 402", async () => {
    const body = {
      status: "fail",
      error: {
        code: "PAYMENT_PAST_DUE",
        message: "Invoice payment is past due.",
        credit_pack: { checkout_url: "https://checkout.stripe.com/c/pay/nested_pack" },
        checkout: { url: "https://checkout.stripe.com/c/pay/nested_checkout" },
        upgrade: { url: "https://www.oilpriceapi.com/pricing" },
        billing: { portal_url: "https://billing.stripe.com/p/session/nested_portal" },
      },
    };

    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(body), {
        status: 402,
        statusText: "Payment Required",
        headers: { "content-type": "application/json" },
      }),
    );

    const client = new OilPriceAPI({ apiKey: KEY, retries: 0 });
    await expect(client.getLatestPrices()).rejects.toSatisfy((error: unknown) => {
      const err = error as PaymentRequiredError;
      expect(err).toBeInstanceOf(PaymentRequiredError);
      expect(err.code).toBe("PAYMENT_PAST_DUE");
      expect(err.creditPackCheckoutUrl).toBe("https://checkout.stripe.com/c/pay/nested_pack");
      expect(err.checkoutUrl).toBe("https://checkout.stripe.com/c/pay/nested_checkout");
      expect(err.upgradeUrl).toBe("https://www.oilpriceapi.com/pricing");
      expect(err.portalUrl).toBe("https://billing.stripe.com/p/session/nested_portal");
      expect(err.message).toContain("https://checkout.stripe.com/c/pay/nested_pack");
      expect(err.message).toContain("https://billing.stripe.com/p/session/nested_portal");
      return true;
    });
  });

  it("surfaces proactive X-OilPriceAPI-Billing-Status and X-OilPriceAPI-Billing-Action headers on 2xx responses", async () => {
    const warnings: BillingWarning[] = [];
    const client = new OilPriceAPI({
      apiKey: KEY,
      retries: 0,
      etagCache: false,
      onBillingWarning: (warning) => warnings.push(warning),
    });

    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ status: "success", data: { code: "WTI_USD", price: 73.1 } }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
              "X-OilPriceAPI-Billing-Status": "past_due",
              "X-OilPriceAPI-Billing-Action": "https://billing.stripe.com/p/session/fix_now",
            },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ status: "success", data: { code: "WTI_USD", price: 73.2 } }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        ),
      );

    const [first] = await client.getLatestPrices({ commodity: "WTI_USD" });
    expect(first.price).toBe(73.1);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      status: "past_due",
      action: "https://billing.stripe.com/p/session/fix_now",
      statusCode: 200,
      endpoint: "/v1/prices/latest",
    });
    expect(client.lastBillingWarning).toEqual(warnings[0]);

    // Clean subsequent response clears lastBillingWarning
    const [second] = await client.getLatestPrices({ commodity: "WTI_USD" });
    expect(second.price).toBe(73.2);
    expect(client.lastBillingWarning).toBeNull();
    expect(warnings).toHaveLength(1);
  });
});
