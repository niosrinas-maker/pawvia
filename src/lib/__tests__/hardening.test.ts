// @vitest-environment node
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { classifyOrderFailureReason, logFailedCreateOrder } from "@/lib/monitoring";
import {
  createOtpChallengeToken,
  generateSixDigitOtp,
  verifyOtpChallengeToken,
} from "@/lib/otp";
import { areOnlinePaymentsAvailable, isProductionMockBlocked } from "@/lib/payments";
import { MockPaymentProvider } from "@/lib/payments/mock";
import { processWebhookEvent } from "@/lib/payments/webhook-handler";
import {
  calculateCouponDiscount,
  calculateOrderTotals,
  roundCodTotalKwd,
} from "@/lib/pricing";
import { computeEffectiveVariantStock } from "@/lib/supabase/stock";
import { checkMemoryRateLimit, clearMemoryRateLimits, normalizeKuwaitPhone } from "@/lib/rate-limit";

const mockGetUser = vi.fn();
const mockAdminRpc = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: mockAdminRpc,
  }),
}));

vi.mock("next-intl/middleware", () => ({
  default: () => () => new Response("intl-ok", { status: 200 }),
}));

describe("Margin Matrix: sale + bundle + coupons + global cap + credit + COD rounding", () => {
  const sweaterId = "11111111-1111-4111-8111-111111111101";
  const collarId = "11111111-1111-4111-8111-111111111104";

  it("blocks PAWVIAVIP (non-stackable) when a 15% bundle applies", () => {
    const res = calculateOrderTotals({
      lines: [
        { productId: sweaterId, unitPriceKwd: 3.9, quantity: 1, bundleWith: [collarId] },
        { productId: collarId, unitPriceKwd: 2.75, quantity: 1 },
      ],
      deliveryType: "standard",
      paymentMethod: "knet",
      coupon: { code: "PAWVIAVIP", type: "percent", value: 10, stackable: false },
    });

    expect(res.bundleDiscountKwd).toBe(0.998);
    expect(res.couponDiscountKwd).toBe(0);
    expect(res.couponRejectedReason).toBe("non_stackable_with_bundle");
    // 6.650 - 0.998 = 5.652 + 1.500 = 7.152
    expect(res.totalKwd).toBe(7.152);
  });

  it("enforces max_discount_kwd and global 35% margin cap across stackable bundle + coupon", () => {
    const highCap = calculateOrderTotals({
      lines: [
        { productId: sweaterId, unitPriceKwd: 10.0, quantity: 1, bundleWith: [collarId] },
        { productId: collarId, unitPriceKwd: 10.0, quantity: 1 },
      ],
      deliveryType: "standard",
      paymentMethod: "card",
      // Bundle 15% of 20 = 3.000 KWD (15%). Stackable 50% of remaining 17 = 8.500 KWD,
      // capped by maxDiscountKwd = 6.000, AND further capped by global 35% of 20 (7.000 - 3.000 = 4.000)!
      coupon: {
        code: "STACK50",
        type: "percent",
        value: 50,
        stackable: true,
        maxDiscountKwd: 6.0,
      },
    });

    expect(highCap.bundleDiscountKwd).toBe(3.0);
    expect(highCap.couponDiscountKwd).toBe(4.0);
    expect(highCap.totalDiscountKwd).toBe(7.0); // exactly 35% of 20.000
    expect(highCap.netMerchandiseKwd).toBe(13.0);

    const perCouponCap = calculateCouponDiscount(
      { code: "FIXEDCAP", type: "percent", value: 25, stackable: true, maxDiscountKwd: 1.25 },
      10,
      { hasBundle: false, grossSubtotalKwd: 10, bundleDiscountKwd: 0 },
    );
    expect(perCouponCap.discountKwd).toBe(1.25);
  });

  it("rounds COD totals to nearest 0.005 KWD while preserving 0.001 KWD for online methods", () => {
    expect(roundCodTotalKwd(6.587)).toBe(6.585);
    expect(roundCodTotalKwd(6.588)).toBe(6.59);
    expect(roundCodTotalKwd(10.002)).toBe(10);

    const knetRes = calculateOrderTotals({
      lines: [
        { productId: sweaterId, unitPriceKwd: 3.9, quantity: 1, bundleWith: [collarId] },
        { productId: collarId, unitPriceKwd: 2.75, quantity: 1 },
      ],
      deliveryType: "standard",
      paymentMethod: "knet",
    });
    expect(knetRes.totalKwd).toBe(7.152);

    const codRes = calculateOrderTotals({
      lines: [
        { productId: sweaterId, unitPriceKwd: 3.9, quantity: 1, bundleWith: [collarId] },
        { productId: collarId, unitPriceKwd: 2.75, quantity: 1 },
      ],
      deliveryType: "standard",
      paymentMethod: "cod",
    });
    expect(codRes.totalKwd).toBe(7.15);
  });

  it("combines bundle + stackable coupon + store credit + COD rounding cleanly", () => {
    const res = calculateOrderTotals({
      lines: [
        { productId: sweaterId, unitPriceKwd: 10, quantity: 1, bundleWith: [collarId] },
        { productId: collarId, unitPriceKwd: 10, quantity: 1 },
      ],
      deliveryType: "express",
      paymentMethod: "cod",
      coupon: { code: "VIP10", type: "percent", value: 10, stackable: true },
      creditRequestedKwd: 2.333,
      availableCreditKwd: 5.0,
    });
    // Subtotal 20.000, bundle 3.000 -> afterBundle 17.000
    // Coupon 10% of 17 = 1.700 -> totalDiscount 4.700 (under 35% = 7.000)
    // Net 15.300 + express 2.500 = 17.800 - 2.333 credit = 15.467 -> COD rounded = 15.465
    expect(res.couponDiscountKwd).toBe(1.7);
    expect(res.creditUsedKwd).toBe(2.333);
    expect(res.totalKwd).toBe(15.465);
  });

  it("applies variant pricing, subscription discount, reward points & blocks non-stackable coupon on subscription lines", async () => {
    const { resolveVariantPrices, calculateOrderTotals } = await import("@/lib/pricing");
    const prod = { price_kwd: 5.0, sale_price_kwd: 4.0 };
    const variantOverride = { price_kwd: 8.0, sale_price_kwd: 6.5 };
    const resolved = resolveVariantPrices(prod, variantOverride);
    expect(resolved.effectivePriceKwd).toBe(6.5);

    const inherited = resolveVariantPrices(prod, { price_kwd: null, sale_price_kwd: null });
    expect(inherited.effectivePriceKwd).toBe(4.0);

    const subTotals = calculateOrderTotals({
      lines: [
        {
          productId: sweaterId,
          unitPriceKwd: resolved.effectivePriceKwd, // 6.500
          quantity: 2,
          purchaseType: "subscription",
          intervalWeeks: 4,
          isSubscribable: true,
          subscriptionDiscountPercent: 10, // -> 5.850 per unit -> subtotal 11.700
          expressEligible: true,
        },
      ],
      deliveryType: "express",
      paymentMethod: "knet",
      isSignedIn: true,
      coupon: { code: "PAWVIAVIP", type: "percent", value: 10, stackable: false },
      deliverySettings: { standard_fee_kwd: 1.5, free_threshold_kwd: 15 },
      expressSettings: {
        enabled: true,
        fee_kwd: 2.0,
        cutoff_time: "17:00",
        service_hours: "09:00-21:00",
        area_slugs: ["salmiya"],
        promise_minutes: null,
      },
      rewardsSettings: { enabled: true, points_per_kwd: 2, kwd_per_100_points: 1.0 },
      subscriptionSettings: { enabled: true, intervals: [2, 4, 6], default_discount_percent: 10 },
      area: "salmiya",
      kuwaitNowHHMM: "12:00",
    });

    expect(subTotals.subtotalKwd).toBe(11.7);
    expect(subTotals.couponDiscountKwd).toBe(0);
    expect(subTotals.couponRejectedReason).toBe("non_stackable_with_subscription");
    expect(subTotals.deliveryFeeKwd).toBe(2.0);
    expect(subTotals.expressFallbackReason).toBeNull();
    // 5.850 * 2 = 11 pts per unit? floor(5.85 * 2) = 11 * 2 = 22 points
    expect(subTotals.rewardPointsEarned).toBe(22);
    expect(subTotals.totalKwd).toBe(13.7);

    // Express outside area falls back cleanly to standard fee
    const fallbackTotals = calculateOrderTotals({
      lines: [
        {
          productId: sweaterId,
          unitPriceKwd: 6.5,
          quantity: 1,
          expressEligible: true,
        },
      ],
      deliveryType: "express",
      expressSettings: {
        enabled: true,
        fee_kwd: 2.0,
        cutoff_time: "17:00",
        service_hours: "09:00-21:00",
        area_slugs: ["salmiya"],
        promise_minutes: null,
      },
      deliverySettings: { standard_fee_kwd: 1.5, free_threshold_kwd: 15 },
      area: "jahra",
      kuwaitNowHHMM: "12:00",
    });
    expect(fallbackTotals.expressFallbackReason).toBe("area_outside_express_zone");
    expect(fallbackTotals.deliveryFeeKwd).toBe(1.5);
  });
});

describe("Production mock guard & /api/payments/create", () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const origNodeEnv = mutableEnv.NODE_ENV;
  const origProvider = mutableEnv.PAYMENT_PROVIDER;
  const origTapKey = mutableEnv.TAP_SECRET_KEY;

  afterEach(() => {
    mutableEnv.NODE_ENV = origNodeEnv;
    mutableEnv.PAYMENT_PROVIDER = origProvider;
    mutableEnv.TAP_SECRET_KEY = origTapKey;
  });

  it("blocks mock/unconfigured gateways in production and returns 503", async () => {
    mutableEnv.NODE_ENV = "production";
    mutableEnv.PAYMENT_PROVIDER = "mock";
    mutableEnv.TAP_SECRET_KEY = "";

    expect(isProductionMockBlocked()).toBe(true);
    expect(areOnlinePaymentsAvailable()).toBe(false);

    const { POST } = await import("@/app/api/payments/create/route");
    const req = new NextRequest("http://localhost:3000/api/payments/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderNumber: "PV-20261212-0001",
        token: "tok_test",
        paymentMethod: "knet",
        locale: "en",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(503);
    const json = (await res.json()) as { code?: string };
    expect(json.code).toBe("mock_blocked_in_production");
  });

  it("allows live gateway in production when TAP_SECRET_KEY is configured", () => {
    mutableEnv.NODE_ENV = "production";
    mutableEnv.PAYMENT_PROVIDER = "tap";
    mutableEnv.TAP_SECRET_KEY = "sk_live_example_key";

    expect(isProductionMockBlocked()).toBe(false);
    expect(areOnlinePaymentsAvailable()).toBe(true);
  });
});

describe("Webhook verification fail-closed & mismatch checks", () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const origWebhookSecret = mutableEnv.PAYMENT_WEBHOOK_SECRET;
  const origServiceKey = mutableEnv.SUPABASE_SERVICE_ROLE_KEY;

  afterEach(() => {
    mutableEnv.PAYMENT_WEBHOOK_SECRET = origWebhookSecret;
    mutableEnv.SUPABASE_SERVICE_ROLE_KEY = origServiceKey;
  });

  it("fails closed when PAYMENT_WEBHOOK_SECRET is missing", async () => {
    delete mutableEnv.PAYMENT_WEBHOOK_SECRET;
    const provider = new MockPaymentProvider();
    const rawBody = JSON.stringify({
      orderNumber: "PV-20261212-1001",
      gatewayOrderId: "PV-20261212-1001",
      gatewayRef: "MOCK-1",
      amountKwd: 5.5,
      currency: "KWD",
      outcome: "paid",
    });
    const req = new NextRequest("http://localhost:3000/api/payments/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-pawvia-signature": "anything" },
      body: rawBody,
    });
    const verified = await provider.verifyWebhook(req, rawBody);
    expect(verified.verified).toBe(false);
    expect(verified.reason).toContain("PAYMENT_WEBHOOK_SECRET");

    const res = await processWebhookEvent(provider, verified);
    expect(res.status).toBe(401);
  });

  it("rejects tampered HMAC signatures with timingSafeEqual", async () => {
    mutableEnv.PAYMENT_WEBHOOK_SECRET = "super-secret-hmac-key";
    const provider = new MockPaymentProvider();
    const rawBody = JSON.stringify({
      orderNumber: "PV-20261212-1001",
      gatewayOrderId: "PV-20261212-1001",
      gatewayRef: "MOCK-1",
      amountKwd: 5.5,
      currency: "KWD",
      outcome: "paid",
    });
    const req = new NextRequest("http://localhost:3000/api/payments/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-pawvia-signature": "deadbeef" },
      body: rawBody,
    });
    const verified = await provider.verifyWebhook(req, rawBody);
    expect(verified.verified).toBe(false);
    expect(verified.reason).toBe("Invalid webhook signature");
  });

  it("accepts valid HMAC signature and extracts amount, currency & gatewayOrderId", async () => {
    const secret = "super-secret-hmac-key";
    mutableEnv.PAYMENT_WEBHOOK_SECRET = secret;
    const provider = new MockPaymentProvider();
    const rawBody = JSON.stringify({
      orderNumber: "PV-20261212-1001",
      gatewayOrderId: "PV-20261212-1001",
      gatewayRef: "MOCK-VALID-1",
      amountKwd: 6.587,
      currency: "KWD",
      outcome: "paid",
    });
    const sig = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    const req = new NextRequest("http://localhost:3000/api/payments/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-pawvia-signature": sig },
      body: rawBody,
    });
    const verified = await provider.verifyWebhook(req, rawBody);
    expect(verified.verified).toBe(true);
    expect(verified.orderNumber).toBe("PV-20261212-1001");
    expect(verified.gatewayOrderId).toBe("PV-20261212-1001");
    expect(verified.amountKwd).toBe(6.587);
    expect(verified.currency).toBe("KWD");
  });
});

describe("Next.js 16 proxy admin boundary", () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const origUrl = mutableEnv.NEXT_PUBLIC_SUPABASE_URL;
  const origKey = mutableEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const origWa = mutableEnv.NEXT_PUBLIC_WHATSAPP_NUMBER;

  afterEach(() => {
    mutableEnv.NEXT_PUBLIC_SUPABASE_URL = origUrl;
    mutableEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
    mutableEnv.NEXT_PUBLIC_WHATSAPP_NUMBER = origWa;
    mockGetUser.mockReset();
  });

  it("redirects unauthenticated /admin/products -> /admin/login and non-admin -> /admin/access-denied", async () => {
    mutableEnv.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    mutableEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key-minimum-twenty-chars-long";
    mutableEnv.NEXT_PUBLIC_WHATSAPP_NUMBER = "96555123456";

    const { proxy } = await import("@/proxy");

    // 1. Unauthenticated -> /admin/login?next=%2Fadmin%2Fproducts
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const unauthRes = await proxy(new NextRequest("http://localhost:3000/admin/products"));
    expect(unauthRes.status).toBe(307);
    expect(unauthRes.headers.get("location")).toContain("/admin/login?next=%2Fadmin%2Fproducts");

    // 2. Non-admin customer -> /admin/access-denied
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1", app_metadata: { role: "customer" } } },
    });
    const nonAdminRes = await proxy(new NextRequest("http://localhost:3000/admin/orders"));
    expect(nonAdminRes.status).toBe(307);
    expect(nonAdminRes.headers.get("location")).toContain("/admin/access-denied");

    // 3. Admin user -> allowed through
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "admin-1", app_metadata: { role: "admin" } } },
    });
    const adminRes = await proxy(new NextRequest("http://localhost:3000/admin/orders"));
    expect(adminRes.status).toBe(200);
  });
});

describe("COD OTP, Rate Limits & PII-free telemetry", () => {
  afterEach(() => {
    clearMemoryRateLimits();
  });

  it("generates and verifies 6-digit COD OTP bound to Kuwait phone", () => {
    const code = generateSixDigitOtp();
    expect(code).toMatch(/^\d{6}$/);

    const challenge = createOtpChallengeToken("+965 55123456", code, 120);
    const badCode = verifyOtpChallengeToken(challenge, "55123456", "000000");
    expect(badCode.valid).toBe(false);

    const wrongPhone = verifyOtpChallengeToken(challenge, "99112233", code);
    expect(wrongPhone.valid).toBe(false);

    const ok = verifyOtpChallengeToken(challenge, "55123456", code);
    expect(ok.valid).toBe(true);
    expect(ok.verifiedToken).toBeTruthy();
  });

  it("normalizes Kuwait phones and enforces rate limits", () => {
    expect(normalizeKuwaitPhone("+965 5512-3456")).toBe("55123456");
    expect(checkMemoryRateLimit("test:ip:1", 2, 10_000).allowed).toBe(true);
    expect(checkMemoryRateLimit("test:ip:1", 2, 10_000).allowed).toBe(true);
    const blocked = checkMemoryRateLimit("test:ip:1", 2, 10_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it("logs failed create_order calls with reason codes and zero PII", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const reason = classifyOrderFailureReason("Insufficient stock for one or more selected items");
    expect(reason).toBe("insufficient_stock");

    await logFailedCreateOrder({
      reasonCode: reason,
      httpStatus: 400,
      paymentMethod: "cod",
    });

    expect(errSpy).toHaveBeenCalledTimes(1);
    const serialized = (errSpy.mock.calls[0] ?? []).map(String).join(" ");
    expect(serialized).toContain("insufficient_stock");
    expect(serialized).not.toMatch(/55123456|sarah|@/);
    errSpy.mockRestore();
  });
});

describe("Reliable Stock-Hold Release: cron auth (401/200) & lazy expiry recovery", () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const origCronSecret = mutableEnv.CRON_SECRET;
  const origServiceKey = mutableEnv.SUPABASE_SERVICE_ROLE_KEY;
  const origUrl = mutableEnv.NEXT_PUBLIC_SUPABASE_URL;
  const origKey = mutableEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const origWa = mutableEnv.NEXT_PUBLIC_WHATSAPP_NUMBER;

  afterEach(() => {
    mutableEnv.CRON_SECRET = origCronSecret;
    mutableEnv.SUPABASE_SERVICE_ROLE_KEY = origServiceKey;
    mutableEnv.NEXT_PUBLIC_SUPABASE_URL = origUrl;
    mutableEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
    mutableEnv.NEXT_PUBLIC_WHATSAPP_NUMBER = origWa;
    mockAdminRpc.mockReset();
  });

  it("returns 401 without valid Bearer CRON_SECRET and 200 when authorized", async () => {
    mutableEnv.CRON_SECRET = "test-cron-secret-value";
    mutableEnv.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    mutableEnv.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    mutableEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key-minimum-twenty-chars-long";
    mutableEnv.NEXT_PUBLIC_WHATSAPP_NUMBER = "96555123456";

    const { GET } = await import("@/app/api/cron/release-expired-holds/route");

    // 1. Missing Authorization header -> 401
    const noHeaderRes = await GET(
      new NextRequest("http://localhost:3000/api/cron/release-expired-holds"),
    );
    expect(noHeaderRes.status).toBe(401);

    // 2. Wrong Bearer token -> 401
    const wrongHeaderRes = await GET(
      new NextRequest("http://localhost:3000/api/cron/release-expired-holds", {
        headers: { authorization: "Bearer wrong-secret" },
      }),
    );
    expect(wrongHeaderRes.status).toBe(401);

    // 3. Valid Bearer CRON_SECRET -> calls release_expired_holds() and returns 200
    mockAdminRpc.mockResolvedValueOnce({
      data: { released_count: 1, order_numbers: ["PV-20261213-0042"] },
      error: null,
    });
    const okRes = await GET(
      new NextRequest("http://localhost:3000/api/cron/release-expired-holds", {
        headers: { authorization: "Bearer test-cron-secret-value" },
      }),
    );
    expect(okRes.status).toBe(200);
    expect(mockAdminRpc).toHaveBeenCalledWith("release_expired_holds");
    const body = (await okRes.json()) as {
      ok?: boolean;
      released_count?: number;
      order_numbers?: string[];
    };
    expect(body.ok).toBe(true);
    expect(body.released_count).toBe(1);
    expect(body.order_numbers).toEqual(["PV-20261213-0042"]);
  });

  it("releases expired awaiting_payment stock via both lazy availability and release_expired_holds", async () => {
    // Simulate variant starting with stock_qty = 2, and an awaiting_payment order reserving 2 units
    let persistedVariantStock = 2;
    const holdCreatedAt = new Date("2026-12-13T10:00:00.000Z").getTime();
    const holdOrder = {
      order_number: "PV-20261213-0099",
      variant_id: "11111111-1111-4111-8111-111111111101",
      quantity: 2,
      status: "awaiting_payment",
      payment_status: "pending",
      expires_at: new Date(holdCreatedAt + 15 * 60_000).toISOString(),
    };
    persistedVariantStock -= holdOrder.quantity;
    expect(persistedVariantStock).toBe(0);

    // Before expiry (+5 min): both lazy availability and release_expired_holds see stock = 0
    const beforeExpiryMs = holdCreatedAt + 5 * 60_000;
    expect(computeEffectiveVariantStock(persistedVariantStock, [holdOrder], beforeExpiryMs)).toBe(
      0,
    );

    // Advance past 15-minute expiry (+16 min):
    const afterExpiryMs = holdCreatedAt + 16 * 60_000;

    // 1. Lazy path immediately restores availability on PDP/catalog/cart & before create_order
    expect(computeEffectiveVariantStock(persistedVariantStock, [holdOrder], afterExpiryMs)).toBe(
      2,
    );

    // 2. Scheduled/cron release_expired_holds() marks order cancelled and restores persisted stock
    mutableEnv.CRON_SECRET = "test-cron-secret-value";
    mutableEnv.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
    mutableEnv.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    mutableEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test-key-minimum-twenty-chars-long";
    mutableEnv.NEXT_PUBLIC_WHATSAPP_NUMBER = "96555123456";

    mockAdminRpc.mockImplementation(async (fnName: string) => {
      if (fnName === "release_expired_holds") {
        if (
          holdOrder.status === "awaiting_payment" &&
          new Date(holdOrder.expires_at).getTime() <= afterExpiryMs
        ) {
          persistedVariantStock += holdOrder.quantity;
          holdOrder.status = "cancelled";
          holdOrder.payment_status = "failed";
          return {
            data: { released_count: 1, order_numbers: [holdOrder.order_number] },
            error: null,
          };
        }
        return { data: { released_count: 0, order_numbers: [] }, error: null };
      }
      return { data: null, error: null };
    });

    const { GET } = await import("@/app/api/cron/release-expired-holds/route");
    const cronRes = await GET(
      new NextRequest("http://localhost:3000/api/cron/release-expired-holds", {
        headers: { authorization: "Bearer test-cron-secret-value" },
      }),
    );
    expect(cronRes.status).toBe(200);
    expect(persistedVariantStock).toBe(2);
    expect(holdOrder.status).toBe("cancelled");

    // Re-running release_expired_holds() is idempotent (0 double-counted stock!)
    const cronRepeat = await GET(
      new NextRequest("http://localhost:3000/api/cron/release-expired-holds", {
        headers: { authorization: "Bearer test-cron-secret-value" },
      }),
    );
    expect(cronRepeat.status).toBe(200);
    const repeatJson = (await cronRepeat.json()) as { released_count?: number };
    expect(repeatJson.released_count).toBe(0);
    expect(persistedVariantStock).toBe(2);
  });
});
