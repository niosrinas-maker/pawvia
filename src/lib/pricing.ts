import { STORE_CONFIG, type DeliveryOptionType } from "@/lib/config";

export interface PricingLineItem {
  productId: string;
  unitPriceKwd: number;
  quantity: number;
  bundleWith?: string[];
  bundleDiscountPercent?: number;
}

export interface AppliedBundle {
  primaryProductId: string;
  partnerProductId: string;
  discountPercent: number;
  discountKwd: number;
}

export interface CouponInput {
  code: string;
  type: "percent" | "fixed";
  value: number;
  minOrderKwd?: number;
}

export interface OrderPricingSummary {
  subtotalKwd: number;
  bundleDiscountKwd: number;
  appliedBundles: AppliedBundle[];
  couponDiscountKwd: number;
  totalDiscountKwd: number;
  netMerchandiseKwd: number;
  deliveryFeeKwd: number;
  creditUsedKwd: number;
  totalKwd: number;
  amountForFreeDeliveryKwd: number;
  freeDeliveryProgressPercent: number;
  qualifiesForFreeDelivery: boolean;
}

export function roundKwd(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

/**
 * Mirrors the server-side matched-pair bundle rule in SQL:
 * When a product and at least one of its bundle_with partners are both in the cart,
 * apply bundle_discount_percent (default 15%) off the combined price of one matched pair.
 */
export function calculateBundleDiscount(lines: PricingLineItem[]): {
  bundleDiscountKwd: number;
  appliedBundles: AppliedBundle[];
} {
  const productMap = new Map<
    string,
    {
      productId: string;
      unitPriceKwd: number;
      remaining: number;
      bundleWith: string[];
      discountPercent: number;
    }
  >();

  for (const line of lines) {
    if (line.quantity <= 0) continue;
    const existing = productMap.get(line.productId);
    if (existing) {
      existing.remaining += line.quantity;
    } else {
      productMap.set(line.productId, {
        productId: line.productId,
        unitPriceKwd: line.unitPriceKwd,
        remaining: line.quantity,
        bundleWith: line.bundleWith ?? [],
        discountPercent:
          line.bundleDiscountPercent ?? STORE_CONFIG.defaultBundleDiscountPercent,
      });
    }
  }

  const ordered = Array.from(productMap.values());
  const appliedBundles: AppliedBundle[] = [];
  let bundleDiscountKwd = 0;

  for (const primary of ordered) {
    if (primary.remaining <= 0 || primary.bundleWith.length === 0) continue;

    for (const partnerId of primary.bundleWith) {
      if (partnerId === primary.productId) continue;
      const partner = productMap.get(partnerId);
      if (!partner || partner.remaining <= 0) continue;

      const combined = primary.unitPriceKwd + partner.unitPriceKwd;
      const discount = roundKwd((combined * primary.discountPercent) / 100);
      bundleDiscountKwd = roundKwd(bundleDiscountKwd + discount);
      primary.remaining -= 1;
      partner.remaining -= 1;

      appliedBundles.push({
        primaryProductId: primary.productId,
        partnerProductId: partner.productId,
        discountPercent: primary.discountPercent,
        discountKwd: discount,
      });
      break;
    }
  }

  return { bundleDiscountKwd, appliedBundles };
}

export function calculateCouponDiscount(
  coupon: CouponInput | null | undefined,
  netAfterBundleKwd: number,
): number {
  if (!coupon || netAfterBundleKwd <= 0) return 0;
  if (typeof coupon.minOrderKwd === "number" && netAfterBundleKwd < coupon.minOrderKwd) {
    return 0;
  }

  const rawDiscount =
    coupon.type === "percent" ? (netAfterBundleKwd * coupon.value) / 100 : coupon.value;
  return Math.min(netAfterBundleKwd, Math.max(0, roundKwd(rawDiscount)));
}

export function calculateDeliveryFee(
  deliveryType: DeliveryOptionType,
  netMerchandiseKwd: number,
): number {
  if (deliveryType === "express") {
    return STORE_CONFIG.expressDeliveryFeeKwd;
  }
  if (netMerchandiseKwd <= 0) {
    return 0;
  }
  return netMerchandiseKwd >= STORE_CONFIG.freeDeliveryThresholdKwd
    ? 0
    : STORE_CONFIG.standardDeliveryFeeKwd;
}

export function calculateOrderTotals(params: {
  lines: PricingLineItem[];
  deliveryType?: DeliveryOptionType;
  coupon?: CouponInput | null;
  creditRequestedKwd?: number;
  availableCreditKwd?: number;
}): OrderPricingSummary {
  const deliveryType = params.deliveryType ?? "standard";
  const subtotalKwd = roundKwd(
    params.lines.reduce(
      (sum, item) => sum + Math.max(0, item.unitPriceKwd) * Math.max(0, item.quantity),
      0,
    ),
  );

  const { bundleDiscountKwd, appliedBundles } = calculateBundleDiscount(params.lines);
  const afterBundle = Math.max(0, roundKwd(subtotalKwd - bundleDiscountKwd));
  const couponDiscountKwd = calculateCouponDiscount(params.coupon, afterBundle);
  const totalDiscountKwd = Math.min(subtotalKwd, roundKwd(bundleDiscountKwd + couponDiscountKwd));
  const netMerchandiseKwd = Math.max(0, roundKwd(subtotalKwd - totalDiscountKwd));
  const deliveryFeeKwd = calculateDeliveryFee(deliveryType, netMerchandiseKwd);

  const maxCreditAllowed = Math.max(0, roundKwd(netMerchandiseKwd + deliveryFeeKwd));
  const requestedCredit = Math.max(0, roundKwd(params.creditRequestedKwd ?? 0));
  const availableCredit = Math.max(0, roundKwd(params.availableCreditKwd ?? 0));
  const creditUsedKwd = Math.min(requestedCredit, availableCredit, maxCreditAllowed);

  const totalKwd = Math.max(
    0,
    roundKwd(netMerchandiseKwd + deliveryFeeKwd - creditUsedKwd),
  );

  const threshold = STORE_CONFIG.freeDeliveryThresholdKwd;
  const amountForFreeDeliveryKwd = Math.max(0, roundKwd(threshold - netMerchandiseKwd));
  const freeDeliveryProgressPercent = Math.min(
    100,
    Math.round((netMerchandiseKwd / threshold) * 100),
  );

  return {
    subtotalKwd,
    bundleDiscountKwd,
    appliedBundles,
    couponDiscountKwd,
    totalDiscountKwd,
    netMerchandiseKwd,
    deliveryFeeKwd,
    creditUsedKwd,
    totalKwd,
    amountForFreeDeliveryKwd,
    freeDeliveryProgressPercent,
    qualifiesForFreeDelivery: netMerchandiseKwd >= threshold && netMerchandiseKwd > 0,
  };
}
