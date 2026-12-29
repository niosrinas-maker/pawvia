// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import {
  buildCartItemPayload,
  calculateOrderTotals,
  calculateSubscriptionUnitPrice,
  roundCodTotalKwd,
  roundKwd,
  validateExpressEligibility,
} from "@/lib/pricing";
import { DEFAULT_STORE_SETTINGS } from "@/lib/settings-defaults";
import { useShopStore } from "@/store/shop";
import type { ProductWithVariants, StoreSettingsBundle } from "@/types/db";

const pushMock = vi.fn();

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn(), refresh: vi.fn() }),
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => React.createElement("a", { href, ...rest }, children),
}));

vi.mock("next/image", () => ({
  default: ({ src, alt, ...rest }: { src: string; alt: string; [key: string]: unknown }) =>
    React.createElement("img", { src, alt, ...rest }),
}));

function makeTestProduct(overrides: Partial<ProductWithVariants> = {}): ProductWithVariants {
  const base = structuredClone(DEMO_PRODUCTS[0]!);
  return {
    ...base,
    price_kwd: 10.0,
    sale_price_kwd: 8.5,
    express_eligible: true,
    is_subscribable: true,
    subscription_discount_percent: 15,
    reward_points: 25,
    bundle_with: [],
    bundle_discount_percent: 15,
    ...overrides,
  };
}

function mirrorCreateOrderSqlTotals(params: {
  items: Array<{
    product: ProductWithVariants;
    variant: ProductWithVariants["product_variants"][number];
    qty: number;
    purchaseType: "one_time" | "subscription";
    intervalWeeks?: 2 | 4 | 6;
  }>;
  isSignedIn: boolean;
  storeSettings: StoreSettingsBundle;
  deliveryType: "standard" | "express";
  paymentMethod: "knet" | "cod";
}) {
  // Mirrors supabase/migrations/0013_v2_pdp.sql create_order math verbatim
  let subtotal = 0;
  let allExpress = true;
  const prodIds: string[] = [];
  const prodPrices: number[] = [];
  const prodRem: number[] = [];
  const prodBundles = new Map<string, string[]>();
  const prodDiscounts = new Map<string, number>();

  for (const line of params.items) {
    if (!line.product.express_eligible) allExpress = false;
    const effBase = line.variant.price_kwd ?? line.product.price_kwd;
    const effSale =
      line.variant.sale_price_kwd ??
      (line.variant.price_kwd == null ? line.product.sale_price_kwd : null);
    let unitPrice = effSale !== null && effSale < effBase ? effSale : effBase;

    if (
      line.purchaseType === "subscription" &&
      line.product.is_subscribable &&
      params.storeSettings.subscription.enabled &&
      params.isSignedIn &&
      line.intervalWeeks &&
      params.storeSettings.subscription.intervals.includes(line.intervalWeeks)
    ) {
      const pct =
        line.product.subscription_discount_percent ??
        params.storeSettings.subscription.default_discount_percent;
      if (pct > 0) {
        unitPrice = roundKwd(unitPrice * (1 - pct / 100));
      }
    }

    const lineTotal = roundKwd(unitPrice * line.qty);
    subtotal = roundKwd(subtotal + lineTotal);

    const idx = prodIds.indexOf(line.product.id);
    if (idx === -1) {
      prodIds.push(line.product.id);
      prodPrices.push(unitPrice);
      prodRem.push(line.qty);
      prodBundles.set(line.product.id, line.product.bundle_with);
      prodDiscounts.set(line.product.id, line.product.bundle_discount_percent);
    } else {
      prodRem[idx] = prodRem[idx]! + line.qty;
    }
  }

  let bundleDiscount = 0;
  for (let i = 0; i < prodIds.length; i++) {
    const pid = prodIds[i]!;
    const bundles = prodBundles.get(pid) ?? [];
    if (prodRem[i]! > 0 && bundles.length > 0) {
      for (let j = 0; j < prodIds.length; j++) {
        if (i !== j && prodRem[j]! > 0 && bundles.includes(prodIds[j]!)) {
          const discPct = prodDiscounts.get(pid) ?? 15;
          bundleDiscount = roundKwd(
            bundleDiscount + roundKwd(((prodPrices[i]! + prodPrices[j]!) * discPct) / 100),
          );
          prodRem[i] = prodRem[i]! - 1;
          prodRem[j] = prodRem[j]! - 1;
          break;
        }
      }
    }
  }

  const maxGlobal = roundKwd(subtotal * 0.35);
  bundleDiscount = Math.min(bundleDiscount, maxGlobal);
  const netMerch = Math.max(0, roundKwd(subtotal - bundleDiscount));

  const deliveryFee =
    params.deliveryType === "express" && params.storeSettings.express.enabled && allExpress
      ? params.storeSettings.express.fee_kwd
      : netMerch >= params.storeSettings.delivery.free_threshold_kwd
        ? 0
        : params.storeSettings.delivery.standard_fee_kwd;

  let total = Math.max(0, roundKwd(netMerch + deliveryFee));
  if (params.paymentMethod === "cod") total = roundCodTotalKwd(total);

  return { subtotal, bundleDiscount, netMerch, deliveryFee, total };
}

describe("Cart, Pricing & Checkout Regression Tests", () => {
  beforeEach(() => {
    pushMock.mockReset();
    Element.prototype.scrollIntoView = vi.fn();
    useShopStore.setState({
      cart: [],
      wishlistIds: [],
      appliedCoupon: null,
      deliveryPreference: "standard",
      cartDrawerOpen: false,
      pdpStickyBarVisible: false,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("Quick Add callers (ProductCard, PortalZoomSection, BundleSpotlight, PDP & Complete the Look) all build identical cart payloads via buildCartItemPayload", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const callers = [
      "src/components/ui/ProductCard.tsx",
      "src/components/home/PortalZoomSection.tsx",
      "src/components/home/BundleSpotlight.tsx",
      "src/components/product/ProductDetailClient.tsx",
    ];
    for (const rel of callers) {
      const src = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(src, `${rel} must call buildCartItemPayload`).toContain("buildCartItemPayload(");
    }

    const product = makeTestProduct();
    const variant = {
      ...product.product_variants[0]!,
      price_kwd: 12.0,
      sale_price_kwd: 9.25,
      dimension_label: "45 x 35 cm",
    };

    const pdpPayload = buildCartItemPayload({
      product,
      variant,
      imageUrl: "/demo/crops/nordic-front.webp",
      purchaseType: "subscription",
      intervalWeeks: 4,
    });
    const quickAddPayload = buildCartItemPayload({
      product,
      variant,
      imageUrl: "/demo/crops/nordic-front.webp",
      purchaseType: "one_time",
    });

    // Shared variant/metadata fields match identically across Quick Add and PDP
    expect(quickAddPayload.unitPriceKwd).toBe(pdpPayload.unitPriceKwd);
    expect(quickAddPayload.unitPriceKwd).toBe(9.25);
    expect(quickAddPayload.expressEligible).toBe(true);
    expect(quickAddPayload.rewardPointsOverride).toBe(25);
    expect(quickAddPayload.dimensionLabel).toBe("45 x 35 cm");
    expect(quickAddPayload.isSubscribable).toBe(true);
    expect(quickAddPayload.subscriptionDiscountPercent).toBe(15);

    // Subscription fields apply cleanly when selected on PDP
    expect(pdpPayload.purchaseType).toBe("subscription");
    expect(pdpPayload.intervalWeeks).toBe(4);
    expect(calculateSubscriptionUnitPrice(pdpPayload.unitPriceKwd, 15).unitPriceKwd).toBe(7.863);
  });

  it("matches cart subtotal/discount/delivery/total with create_order SQL for mixed cart (variant override + subscription + bundle)", () => {
    const storeSettings: StoreSettingsBundle = {
      ...DEFAULT_STORE_SETTINGS,
      delivery: { standard_fee_kwd: 1.5, free_threshold_kwd: 25.0 },
      express: {
        enabled: true,
        fee_kwd: 2.5,
        cutoff_time: "23:59",
        service_hours: "00:00-23:59",
        area_slugs: [],
        promise_minutes: null,
      },
      subscription: { enabled: true, intervals: [2, 4, 6], default_discount_percent: 10 },
      rewards: { enabled: true, points_per_kwd: 2, kwd_per_100_points: 1 },
    };

    const prodA = makeTestProduct({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      bundle_with: ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2"],
      bundle_discount_percent: 15,
      is_subscribable: true,
      subscription_discount_percent: 10,
      express_eligible: true,
    });
    const varA = {
      ...prodA.product_variants[0]!,
      id: "11111111-1111-4111-8111-111111111111",
      price_kwd: 12.0,
      sale_price_kwd: 10.5, // variant override sale price
    };

    const prodB = makeTestProduct({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
      price_kwd: 6.0,
      sale_price_kwd: null,
      bundle_with: [],
      is_subscribable: false,
      express_eligible: true,
    });
    const varB = {
      ...prodB.product_variants[0]!,
      id: "22222222-2222-4222-8222-222222222222",
      price_kwd: null,
      sale_price_kwd: null,
    };

    const payloadA = buildCartItemPayload({
      product: prodA,
      variant: varA,
      purchaseType: "subscription",
      intervalWeeks: 4,
    });
    const payloadB = buildCartItemPayload({ product: prodB, variant: varB });

    const clientTotals = calculateOrderTotals({
      lines: [
        { ...payloadA, quantity: 1 },
        { ...payloadB, quantity: 1 },
      ],
      deliveryType: "standard",
      paymentMethod: "cod",
      isSignedIn: true,
      deliverySettings: storeSettings.delivery,
      expressSettings: storeSettings.express,
      rewardsSettings: storeSettings.rewards,
      subscriptionSettings: storeSettings.subscription,
    });

    const sqlTotals = mirrorCreateOrderSqlTotals({
      items: [
        { product: prodA, variant: varA, qty: 1, purchaseType: "subscription", intervalWeeks: 4 },
        { product: prodB, variant: varB, qty: 1, purchaseType: "one_time" },
      ],
      isSignedIn: true,
      storeSettings,
      deliveryType: "standard",
      paymentMethod: "cod",
    });

    expect(clientTotals.subtotalKwd).toBe(sqlTotals.subtotal);
    expect(clientTotals.bundleDiscountKwd).toBe(sqlTotals.bundleDiscount);
    expect(clientTotals.netMerchandiseKwd).toBe(sqlTotals.netMerch);
    expect(clientTotals.deliveryFeeKwd).toBe(sqlTotals.deliveryFee);
    expect(clientTotals.totalKwd).toBe(sqlTotals.total);
  });

  it("ExpressDeliveryToggle renders only when express enabled and product eligible, and Checkout disables express for ineligible carts", async () => {
    const { ExpressDeliveryToggle } = await import("@/components/product/ExpressDeliveryToggle");
    const enabledExpress = {
      enabled: true,
      fee_kwd: 2.0,
      cutoff_time: "23:00",
      service_hours: "00:00-23:59",
      area_slugs: [],
      promise_minutes: null,
    };

    const { rerender } = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ExpressDeliveryToggle
          product={{ express_eligible: false }}
          expressSettings={enabledExpress}
          locale="en"
        />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByTestId("express-delivery-toggle")).toBeNull();

    rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ExpressDeliveryToggle
          product={{ express_eligible: true }}
          expressSettings={enabledExpress}
          locale="en"
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId("express-delivery-toggle")).toBeTruthy();

    expect(
      validateExpressEligibility({
        expressSettings: enabledExpress,
        allItemsExpressEligible: false,
        kuwaitNowHHMM: "12:00",
      }).eligible,
    ).toBe(false);
    expect(
      validateExpressEligibility({
        expressSettings: enabledExpress,
        allItemsExpressEligible: true,
        kuwaitNowHHMM: "12:00",
      }).eligible,
    ).toBe(true);
  });

  it("Checkout renders at most ONE #cod-otp-code and completes COD both below and above OTP threshold with mock OTP", async () => {
    const { CheckoutClient } = await import("@/components/checkout/CheckoutClient");

    const seedCart = (unitPriceKwd: number) => {
      useShopStore.setState({
        cart: [
          {
            productId: "11111111-1111-4111-8111-111111111101",
            variantId: "22222222-2222-4222-8222-222222222201",
            slug: "nordic-fair-isle-knit-sweater",
            nameEn: "Nordic Fair Isle Knit Sweater",
            nameAr: "كنزة",
            unitPriceKwd,
            quantity: 1,
            imageUrl: "",
            size: "M",
            colorName: "Black",
            maxStock: 5,
            bundleWith: [],
            bundleDiscountPercent: 15,
            expressEligible: false,
          },
        ],
      });
    };

    const fillRequiredCheckoutFields = () => {
      fireEvent.change(document.getElementById("chk-name")!, { target: { value: "Noura Ali" } });
      fireEvent.change(document.getElementById("chk-phone")!, { target: { value: "99112233" } });
      fireEvent.change(document.getElementById("chk-block")!, { target: { value: "3" } });
      fireEvent.change(document.getElementById("chk-street")!, { target: { value: "12" } });
      fireEvent.change(document.getElementById("chk-house")!, { target: { value: "15" } });
      fireEvent.click(screen.getByRole("radio", { name: /Cash on Delivery/i }));
      fireEvent.click(screen.getByRole("checkbox", { name: /Terms & Conditions/i }));
    };

    // 1. Below OTP threshold: direct COD success
    seedCart(5.0);
    const belowFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          order: { order_number: "PV-20261228-0001", total_kwd: 6.5, public_token: "TOK-LOW" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", belowFetch);

    const view1 = render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <CheckoutClient locale="en" onlinePaymentsAvailable={false} />
      </NextIntlClientProvider>,
    );
    fillRequiredCheckoutFields();
    fireEvent.click(screen.getByRole("button", { name: /Place Order/i }));
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/orders/PV-20261228-0001?token=TOK-LOW");
    });
    expect(document.querySelectorAll("#cod-otp-code")).toHaveLength(0);
    view1.unmount();

    // 2. Above OTP threshold: triggers OTP challenge with EXACTLY ONE #cod-otp-code, verifies, and completes COD
    pushMock.mockReset();
    seedCart(28.0);
    let orderCall = 0;
    const aboveFetch = vi.fn(async (url: string) => {
      if (url.includes("/api/cod/otp")) {
        const callArgs = aboveFetch.mock.calls.at(-1) as unknown as [string, RequestInit];
        const body = JSON.parse(String(callArgs[1]?.body ?? "{}")) as { action?: string };
        if (body.action === "send") {
          return new Response(
            JSON.stringify({ sent: true, challengeToken: "CHAL-1", devHintCode: "123456" }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ verified: true, verifiedToken: "VER-TOK-1" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      orderCall += 1;
      if (orderCall === 1) {
        return new Response(
          JSON.stringify({ code: "cod_otp_required", error: "OTP required" }),
          { status: 403, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          order: { order_number: "PV-20261228-0002", total_kwd: 28.0, public_token: "TOK-HIGH" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", aboveFetch);

    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <CheckoutClient locale="en" onlinePaymentsAvailable={false} />
      </NextIntlClientProvider>,
    );
    fillRequiredCheckoutFields();
    fireEvent.click(screen.getByRole("button", { name: /Place Order/i }));

    await waitFor(() => {
      expect(document.querySelectorAll("#cod-otp-code")).toHaveLength(1);
    });

    fireEvent.change(document.getElementById("cod-otp-code")!, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify/i }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/orders/PV-20261228-0002?token=TOK-HIGH");
    });
  }, 15_000);
});
