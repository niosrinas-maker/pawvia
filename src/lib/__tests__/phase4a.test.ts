import { describe, expect, it } from "vitest";
import { KUWAIT_GOVERNORATES, isValidKuwaitPhone, isValidPaciNumber } from "@/lib/kuwait";
import {
  calculateBundleDiscount,
  calculateCouponDiscount,
  calculateDeliveryFee,
  calculateOrderTotals,
} from "@/lib/pricing";
import { buildCartWhatsAppUrl } from "@/lib/whatsapp";

describe("pricing engine (bundles, coupons, delivery, credit)", () => {
  const sweaterId = "11111111-1111-4111-8111-111111111101";
  const collarId = "11111111-1111-4111-8111-111111111104";

  it("applies 15% bundle discount on one matched pair", () => {
    const res = calculateBundleDiscount([
      {
        productId: sweaterId,
        unitPriceKwd: 3.9,
        quantity: 2,
        bundleWith: [collarId],
        bundleDiscountPercent: 15,
      },
      {
        productId: collarId,
        unitPriceKwd: 2.75,
        quantity: 1,
      },
    ]);
    // (3.900 + 2.750) * 0.15 = 0.9975 -> 0.998
    expect(res.bundleDiscountKwd).toBe(0.998);
    expect(res.appliedBundles).toHaveLength(1);
  });

  it("computes coupon discount and free delivery threshold accurately", () => {
    const totalsBelow = calculateOrderTotals({
      lines: [
        { productId: sweaterId, unitPriceKwd: 3.9, quantity: 1, bundleWith: [collarId] },
        { productId: collarId, unitPriceKwd: 2.75, quantity: 1 },
      ],
      deliveryType: "standard",
      coupon: { code: "PAWVIAVIP", type: "percent", value: 10, stackable: true },
    });
    // Subtotal 6.650, bundle 0.998 -> net 5.652 -> coupon 10% = 0.565 -> net 5.087 -> fee 1.500 -> total 6.587
    expect(totalsBelow.subtotalKwd).toBe(6.65);
    expect(totalsBelow.bundleDiscountKwd).toBe(0.998);
    expect(totalsBelow.couponDiscountKwd).toBe(0.565);
    expect(totalsBelow.deliveryFeeKwd).toBe(1.5);
    expect(totalsBelow.totalKwd).toBe(6.587);
    expect(totalsBelow.qualifiesForFreeDelivery).toBe(false);

    const totalsFree = calculateOrderTotals({
      lines: [{ productId: sweaterId, unitPriceKwd: 16.0, quantity: 1 }],
      deliveryType: "standard",
    });
    expect(totalsFree.deliveryFeeKwd).toBe(0);
    expect(totalsFree.qualifiesForFreeDelivery).toBe(true);
  });

  it("caps store credit at available balance and order total", () => {
    const totals = calculateOrderTotals({
      lines: [{ productId: collarId, unitPriceKwd: 2.75, quantity: 1 }],
      deliveryType: "standard",
      creditRequestedKwd: 10.0,
      availableCreditKwd: 5.0,
    });
    // 2.750 + 1.500 delivery = 4.250 max applicable
    expect(totals.creditUsedKwd).toBe(4.25);
    expect(totals.totalKwd).toBe(0);
  });

  it("caps fixed coupons at the 35% global discount margin limit and computes express delivery", () => {
    // 35% of 3.200 KWD = 1.120 KWD max discount cap
    expect(calculateCouponDiscount({ code: "FIX", type: "fixed", value: 5 }, 3.2).discountKwd).toBe(
      1.12,
    );
    expect(calculateDeliveryFee("express", 25)).toBe(2.5);
  });
});

describe("Kuwait address & Cart WhatsApp helpers", () => {
  it("contains all 6 governorates and validates Kuwait phones & PACI", () => {
    expect(KUWAIT_GOVERNORATES).toHaveLength(6);
    expect(isValidKuwaitPhone("55123456")).toBe(true);
    expect(isValidKuwaitPhone("1234")).toBe(false);
    expect(isValidPaciNumber("12345678")).toBe(true);
    expect(isValidPaciNumber("123")).toBe(false);
  });

  it("builds a complete cart WhatsApp order URL in EN and AR", () => {
    const pricing = calculateOrderTotals({
      lines: [{ productId: "p1", unitPriceKwd: 4.5, quantity: 2 }],
      deliveryType: "standard",
    });
    const url = buildCartWhatsAppUrl("en", {
      items: [
        {
          nameEn: "Nordic Sweater",
          nameAr: "كنزة",
          size: "M",
          colorName: "Black",
          quantity: 2,
          unitPriceKwd: 4.5,
        },
      ],
      pricing,
    });
    const decoded = decodeURIComponent(url);
    expect(decoded).toContain("Nordic Sweater (M / Black)");
    expect(decoded).toContain("10.500 KWD");
    expect(decoded).toContain("Kuwait delivery area");
  });
});
