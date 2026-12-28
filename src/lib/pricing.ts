import { STORE_CONFIG, type DeliveryOptionType } from "@/lib/config";
import type { CartItem } from "@/store/shop";
import type {
  DeliverySettings,
  ExpressSettings,
  PaymentMethod,
  ProductRow,
  ProductVariantRow,
  ProductWithVariants,
  RewardsSettings,
  SubscriptionSettings,
} from "@/types/db";

/**
 * Build a complete CartItem payload from a product + chosen variant so variant price overrides,
 * Express eligibility, subscription metadata, dimension labels, and reward overrides never drift.
 */
export function buildCartItemPayload(params: {
  product: ProductWithVariants;
  variant?: ProductVariantRow | null;
  imageUrl?: string;
  purchaseType?: "one_time" | "subscription";
  intervalWeeks?: 2 | 4 | 6;
  defaultMaxStock?: number;
}): Omit<CartItem, "quantity"> {
  const {
    product,
    variant = null,
    imageUrl = "",
    purchaseType = "one_time",
    intervalWeeks,
    defaultMaxStock = 50,
  } = params;

  const { effectivePriceKwd } = resolveVariantPrices(product, variant);
  const subEligible =
    purchaseType === "subscription" && Boolean(product.is_subscribable);

  return {
    productId: product.id,
    variantId: variant?.id ?? null,
    slug: product.slug,
    nameEn: product.name_en,
    nameAr: product.name_ar,
    unitPriceKwd: effectivePriceKwd,
    imageUrl,
    size: variant?.size ?? null,
    colorName: variant?.color_name ?? null,
    maxStock: variant?.stock_qty ?? defaultMaxStock,
    bundleWith: product.bundle_with,
    bundleDiscountPercent: product.bundle_discount_percent,
    purchaseType: subEligible ? "subscription" : "one_time",
    intervalWeeks: subEligible ? (intervalWeeks ?? 4) : undefined,
    isSubscribable: Boolean(product.is_subscribable),
    subscriptionDiscountPercent: product.subscription_discount_percent ?? null,
    expressEligible: Boolean(product.express_eligible),
    rewardPointsOverride: product.reward_points ?? null,
    dimensionLabel: variant?.dimension_label ?? null,
  };
}

export interface PricingLineItem {
  productId: string;
  unitPriceKwd: number;
  quantity: number;
  bundleWith?: string[];
  bundleDiscountPercent?: number;
  purchaseType?: "one_time" | "subscription";
  intervalWeeks?: 2 | 4 | 6;
  isSubscribable?: boolean;
  subscriptionDiscountPercent?: number | null;
  rewardPointsOverride?: number | null;
  expressEligible?: boolean;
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
  stackable?: boolean;
  maxDiscountKwd?: number | null;
}

export interface OrderPricingSummary {
  subtotalKwd: number;
  bundleDiscountKwd: number;
  appliedBundles: AppliedBundle[];
  couponDiscountKwd: number;
  couponRejectedReason?: "non_stackable_with_bundle" | "non_stackable_with_subscription" | "min_order" | null;
  totalDiscountKwd: number;
  netMerchandiseKwd: number;
  deliveryFeeKwd: number;
  creditUsedKwd: number;
  rewardPointsEarned?: number;
  expressFallbackReason?: string | null;
  totalKwd: number;
  amountForFreeDeliveryKwd: number;
  freeDeliveryProgressPercent: number;
  qualifiesForFreeDelivery: boolean;
}

export function resolveVariantPrices(
  product: Pick<ProductRow, "price_kwd" | "sale_price_kwd">,
  variant?: Pick<ProductVariantRow, "price_kwd" | "sale_price_kwd"> | null,
): { basePriceKwd: number; salePriceKwd: number | null; effectivePriceKwd: number } {
  const basePriceKwd =
    variant && typeof variant.price_kwd === "number"
      ? variant.price_kwd
      : product.price_kwd;
  const rawSale =
    variant && typeof variant.sale_price_kwd === "number"
      ? variant.sale_price_kwd
      : variant && typeof variant.price_kwd === "number"
        ? null
        : product.sale_price_kwd;
  const salePriceKwd =
    typeof rawSale === "number" && rawSale < basePriceKwd ? rawSale : null;
  return {
    basePriceKwd,
    salePriceKwd,
    effectivePriceKwd: salePriceKwd ?? basePriceKwd,
  };
}

export function calculateSubscriptionUnitPrice(
  effectivePriceKwd: number,
  discountPercent: number | null | undefined,
  defaultDiscountPercent = 10,
): { unitPriceKwd: number; discountPercent: number; savingPerUnitKwd: number } {
  const pct =
    typeof discountPercent === "number" && Number.isFinite(discountPercent)
      ? Math.max(0, Math.min(30, discountPercent))
      : Math.max(0, Math.min(30, defaultDiscountPercent));
  const unitPriceKwd = roundKwd(effectivePriceKwd * (1 - pct / 100));
  return {
    unitPriceKwd,
    discountPercent: pct,
    savingPerUnitKwd: roundKwd(Math.max(0, effectivePriceKwd - unitPriceKwd)),
  };
}

export function calculateLineRewardPoints(params: {
  unitPriceKwd: number;
  quantity: number;
  rewardPointsOverride?: number | null;
  pointsPerKwd?: number;
}): number {
  const perUnit =
    typeof params.rewardPointsOverride === "number" && params.rewardPointsOverride >= 0
      ? Math.floor(params.rewardPointsOverride)
      : Math.floor(Math.max(0, params.unitPriceKwd) * Math.max(0, params.pointsPerKwd ?? 1));
  return Math.max(0, perUnit * Math.max(0, Math.floor(params.quantity)));
}

export function validateExpressEligibility(params: {
  expressSettings: ExpressSettings;
  allItemsExpressEligible: boolean;
  area?: string;
  kuwaitNowHHMM?: string;
}): { eligible: boolean; reason: string | null } {
  const { expressSettings, allItemsExpressEligible, area, kuwaitNowHHMM } = params;
  if (!expressSettings.enabled) {
    return { eligible: false, reason: "express_disabled" };
  }
  if (!allItemsExpressEligible) {
    return { eligible: false, reason: "cart_contains_ineligible_items" };
  }
  if (expressSettings.area_slugs.length > 0 && area) {
    const cleanArea = area.trim().toLowerCase();
    const matched = expressSettings.area_slugs.some(
      (s) => s.trim().toLowerCase() === cleanArea,
    );
    if (!matched) {
      return { eligible: false, reason: "area_outside_express_zone" };
    }
  }
  if (kuwaitNowHHMM) {
    const [startStr = "09:00", endStr = "21:00"] = expressSettings.service_hours.split("-");
    if (
      kuwaitNowHHMM < startStr ||
      kuwaitNowHHMM > endStr ||
      kuwaitNowHHMM >= expressSettings.cutoff_time
    ) {
      return { eligible: false, reason: "outside_express_hours" };
    }
  }
  return { eligible: true, reason: null };
}

export function roundKwd(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function roundCodTotalKwd(
  value: number,
  step = STORE_CONFIG.codRoundingStepKwd,
): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (!step || step <= 0) return roundKwd(value);
  const rounded = Math.round(value / step) * step;
  return roundKwd(rounded);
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
  options?: {
    hasBundle?: boolean;
    hasSubscription?: boolean;
    grossSubtotalKwd?: number;
    bundleDiscountKwd?: number;
  },
): {
  discountKwd: number;
  rejectedReason:
    | "non_stackable_with_bundle"
    | "non_stackable_with_subscription"
    | "min_order"
    | null;
} {
  if (!coupon || netAfterBundleKwd <= 0) {
    return { discountKwd: 0, rejectedReason: null };
  }

  if (options?.hasSubscription && !coupon.stackable) {
    return { discountKwd: 0, rejectedReason: "non_stackable_with_subscription" };
  }

  const hasBundle = Boolean(options?.hasBundle || (options?.bundleDiscountKwd ?? 0) > 0);
  if (hasBundle && !coupon.stackable) {
    return { discountKwd: 0, rejectedReason: "non_stackable_with_bundle" };
  }

  if (typeof coupon.minOrderKwd === "number" && netAfterBundleKwd < coupon.minOrderKwd) {
    return { discountKwd: 0, rejectedReason: "min_order" };
  }

  const rawDiscount =
    coupon.type === "percent" ? (netAfterBundleKwd * coupon.value) / 100 : coupon.value;
  let capped = Math.min(netAfterBundleKwd, Math.max(0, roundKwd(rawDiscount)));

  if (typeof coupon.maxDiscountKwd === "number" && coupon.maxDiscountKwd >= 0) {
    capped = Math.min(capped, roundKwd(coupon.maxDiscountKwd));
  }

  const grossSubtotal = options?.grossSubtotalKwd ?? netAfterBundleKwd + (options?.bundleDiscountKwd ?? 0);
  const maxGlobalDiscount = roundKwd(
    (grossSubtotal * STORE_CONFIG.maxTotalDiscountPercentOfSubtotal) / 100,
  );
  const remainingGlobalCap = Math.max(
    0,
    roundKwd(maxGlobalDiscount - (options?.bundleDiscountKwd ?? 0)),
  );

  return {
    discountKwd: Math.min(capped, remainingGlobalCap),
    rejectedReason: null,
  };
}

export function calculateDeliveryFee(
  deliveryType: DeliveryOptionType,
  netMerchandiseKwd: number,
  deliverySettings?: DeliverySettings,
  expressSettings?: ExpressSettings,
): number {
  if (deliveryType === "express") {
    return expressSettings?.fee_kwd ?? STORE_CONFIG.expressDeliveryFeeKwd;
  }
  if (netMerchandiseKwd <= 0) {
    return 0;
  }
  const freeThreshold =
    deliverySettings?.free_threshold_kwd ?? STORE_CONFIG.freeDeliveryThresholdKwd;
  const standardFee =
    deliverySettings?.standard_fee_kwd ?? STORE_CONFIG.standardDeliveryFeeKwd;
  return netMerchandiseKwd >= freeThreshold ? 0 : standardFee;
}

export function calculateOrderTotals(params: {
  lines: PricingLineItem[];
  deliveryType?: DeliveryOptionType;
  paymentMethod?: PaymentMethod;
  coupon?: CouponInput | null;
  creditRequestedKwd?: number;
  availableCreditKwd?: number;
  isSignedIn?: boolean;
  deliverySettings?: DeliverySettings;
  expressSettings?: ExpressSettings;
  rewardsSettings?: RewardsSettings;
  subscriptionSettings?: SubscriptionSettings;
  area?: string;
  kuwaitNowHHMM?: string;
}): OrderPricingSummary {
  const requestedDeliveryType = params.deliveryType ?? "standard";
  const subSettings = params.subscriptionSettings;
  const rewardsSettings = params.rewardsSettings;
  const expSettings = params.expressSettings;
  const delSettings = params.deliverySettings;

  let hasSubscription = false;
  let rewardPointsEarned = 0;

  const effectiveLines = params.lines.map((item) => {
    let effectiveUnitPrice = Math.max(0, item.unitPriceKwd);
    const subAllowed =
      item.purchaseType === "subscription" &&
      Boolean(item.isSubscribable) &&
      Boolean(subSettings?.enabled) &&
      Boolean(params.isSignedIn) &&
      Boolean(item.intervalWeeks && subSettings?.intervals.includes(item.intervalWeeks));

    if (subAllowed) {
      const subCalc = calculateSubscriptionUnitPrice(
        effectiveUnitPrice,
        item.subscriptionDiscountPercent,
        subSettings?.default_discount_percent ?? 10,
      );
      effectiveUnitPrice = subCalc.unitPriceKwd;
      hasSubscription = true;
    }

    if (rewardsSettings?.enabled && params.isSignedIn) {
      rewardPointsEarned += calculateLineRewardPoints({
        unitPriceKwd: effectiveUnitPrice,
        quantity: item.quantity,
        rewardPointsOverride: item.rewardPointsOverride,
        pointsPerKwd: rewardsSettings.points_per_kwd,
      });
    }

    return {
      ...item,
      unitPriceKwd: effectiveUnitPrice,
    };
  });

  const subtotalKwd = roundKwd(
    effectiveLines.reduce(
      (sum, item) => sum + item.unitPriceKwd * Math.max(0, item.quantity),
      0,
    ),
  );

  const maxGlobalDiscount = roundKwd(
    (subtotalKwd * STORE_CONFIG.maxTotalDiscountPercentOfSubtotal) / 100,
  );

  const bundleResult = calculateBundleDiscount(effectiveLines);
  const bundleDiscountKwd = Math.min(bundleResult.bundleDiscountKwd, maxGlobalDiscount);
  const afterBundle = Math.max(0, roundKwd(subtotalKwd - bundleDiscountKwd));

  const couponResult = calculateCouponDiscount(params.coupon, afterBundle, {
    hasBundle: bundleDiscountKwd > 0,
    hasSubscription,
    grossSubtotalKwd: subtotalKwd,
    bundleDiscountKwd,
  });

  const couponDiscountKwd = couponResult.discountKwd;
  const totalDiscountKwd = Math.min(
    subtotalKwd,
    maxGlobalDiscount,
    roundKwd(bundleDiscountKwd + couponDiscountKwd),
  );
  const netMerchandiseKwd = Math.max(0, roundKwd(subtotalKwd - totalDiscountKwd));

  let resolvedDeliveryType = requestedDeliveryType;
  let expressFallbackReason: string | null = null;
  if (requestedDeliveryType === "express" && expSettings) {
    const allEligible =
      params.lines.length > 0 && params.lines.every((l) => Boolean(l.expressEligible));
    const check = validateExpressEligibility({
      expressSettings: expSettings,
      allItemsExpressEligible: allEligible,
      area: params.area,
      kuwaitNowHHMM: params.kuwaitNowHHMM,
    });
    if (!check.eligible) {
      resolvedDeliveryType = "standard";
      expressFallbackReason = check.reason;
    }
  }

  const deliveryFeeKwd = calculateDeliveryFee(
    resolvedDeliveryType,
    netMerchandiseKwd,
    delSettings,
    expSettings,
  );

  const maxCreditAllowed = Math.max(0, roundKwd(netMerchandiseKwd + deliveryFeeKwd));
  const requestedCredit = Math.max(0, roundKwd(params.creditRequestedKwd ?? 0));
  const availableCredit = Math.max(0, roundKwd(params.availableCreditKwd ?? 0));
  const creditUsedKwd = Math.min(requestedCredit, availableCredit, maxCreditAllowed);

  const rawTotal = Math.max(
    0,
    roundKwd(netMerchandiseKwd + deliveryFeeKwd - creditUsedKwd),
  );
  const totalKwd =
    params.paymentMethod === "cod" ? roundCodTotalKwd(rawTotal) : rawTotal;

  const threshold =
    delSettings?.free_threshold_kwd ?? STORE_CONFIG.freeDeliveryThresholdKwd;
  const amountForFreeDeliveryKwd = Math.max(0, roundKwd(threshold - netMerchandiseKwd));
  const freeDeliveryProgressPercent = Math.min(
    100,
    Math.round((netMerchandiseKwd / threshold) * 100),
  );

  return {
    subtotalKwd,
    bundleDiscountKwd,
    appliedBundles: bundleResult.appliedBundles,
    couponDiscountKwd,
    couponRejectedReason: couponResult.rejectedReason,
    totalDiscountKwd,
    netMerchandiseKwd,
    deliveryFeeKwd,
    creditUsedKwd,
    rewardPointsEarned,
    expressFallbackReason,
    totalKwd,
    amountForFreeDeliveryKwd,
    freeDeliveryProgressPercent,
    qualifiesForFreeDelivery: netMerchandiseKwd >= threshold && netMerchandiseKwd > 0,
  };
}
