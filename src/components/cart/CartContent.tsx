"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/config";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { filterLaunchProducts } from "@/lib/demo-filter";
import { formatKWD } from "@/lib/format/currency";
import { calculateOrderTotals, calculateSubscriptionUnitPrice } from "@/lib/pricing";
import { DEFAULT_STORE_SETTINGS } from "@/lib/settings-defaults";
import { buildCartWhatsAppUrl } from "@/lib/whatsapp";
import { useShopStore, type CartItem } from "@/store/shop";
import type { StoreSettingsBundle } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DeliveryPromiseBlock } from "@/components/ui/DeliveryPromiseBlock";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProductCard } from "@/components/ui/ProductCard";
import { useToast } from "@/components/ui/Toast";

interface CartContentProps {
  locale: AppLocale | string;
  compact?: boolean;
  livePaymentsEnabled?: boolean;
  storeSettings?: StoreSettingsBundle;
  isSignedIn?: boolean;
  onNavigate?: () => void;
}

export function CartContent({
  locale,
  compact = false,
  livePaymentsEnabled = false,
  storeSettings = DEFAULT_STORE_SETTINGS,
  isSignedIn = false,
  onNavigate,
}: CartContentProps) {
  const t = useTranslations("cart");
  const tProduct = useTranslations("product");
  const tPdp = useTranslations("pdp");
  const { toast } = useToast();

  const cart = useShopStore((s) => s.cart);
  const appliedCoupon = useShopStore((s) => s.appliedCoupon);
  const deliveryPreference = useShopStore((s) => s.deliveryPreference);
  const updateQuantity = useShopStore((s) => s.updateQuantity);
  const updateCartItemPurchase = useShopStore((s) => s.updateCartItemPurchase);
  const syncVariantStock = useShopStore((s) => s.syncVariantStock);
  const removeFromCart = useShopStore((s) => s.removeFromCart);
  const toggleWishlist = useShopStore((s) => s.toggleWishlist);
  const setAppliedCoupon = useShopStore((s) => s.setAppliedCoupon);
  const wishlistIds = useShopStore((s) => s.wishlistIds);

  const [couponInput, setCouponInput] = useState(appliedCoupon?.code ?? "");
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  const isArabic = locale === "ar";
  const cartVariantKey = cart
    .map((item) => item.variantId)
    .filter((id): id is string => Boolean(id))
    .sort()
    .join(",");

  useEffect(() => {
    if (!cartVariantKey) return;
    let active = true;
    fetch(`/api/stock?variants=${encodeURIComponent(cartVariantKey)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { availability?: Record<string, number> } | null) => {
        if (active && data?.availability) {
          syncVariantStock(data.availability);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cartVariantKey, syncVariantStock]);

  const pricing = useMemo(
    () =>
      calculateOrderTotals({
        lines: cart.map((item) => ({
          productId: item.productId,
          unitPriceKwd: item.unitPriceKwd,
          quantity: item.quantity,
          bundleWith: item.bundleWith,
          bundleDiscountPercent: item.bundleDiscountPercent,
          purchaseType: item.purchaseType,
          intervalWeeks: item.intervalWeeks,
          isSubscribable: item.isSubscribable,
          subscriptionDiscountPercent: item.subscriptionDiscountPercent,
          expressEligible: item.expressEligible,
          rewardPointsOverride: item.rewardPointsOverride,
        })),
        deliveryType: deliveryPreference === "express" && storeSettings.express.enabled ? "express" : "standard",
        coupon: appliedCoupon,
        isSignedIn,
        deliverySettings: storeSettings.delivery,
        expressSettings: storeSettings.express,
        rewardsSettings: storeSettings.rewards,
        subscriptionSettings: storeSettings.subscription,
      }),
    [cart, appliedCoupon, deliveryPreference, isSignedIn, storeSettings],
  );

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;

    setValidatingCoupon(true);
    try {
      const subtotalAfterBundle = Math.max(
        0,
        pricing.subtotalKwd - pricing.bundleDiscountKwd,
      );
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          subtotal: subtotalAfterBundle,
          hasBundle: pricing.bundleDiscountKwd > 0,
          bundleDiscountKwd: pricing.bundleDiscountKwd,
        }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        code?: string;
        type?: "percent" | "fixed";
        value?: number;
        min_order_kwd?: number;
        stackable?: boolean;
        max_discount_kwd?: number | null;
        reason?: string;
      };

      if (!data.valid || !data.code || !data.type || typeof data.value !== "number") {
        toast(
          data.reason === "non_stackable_with_bundle"
            ? t("couponNonStackable")
            : t("couponInvalid"),
          "error",
        );
        return;
      }

      setAppliedCoupon({
        code: data.code,
        type: data.type,
        value: Number(data.value),
        minOrderKwd: Number(data.min_order_kwd ?? 0),
        stackable: Boolean(data.stackable),
        maxDiscountKwd:
          typeof data.max_discount_kwd === "number" ? Number(data.max_discount_kwd) : null,
      });
      toast(t("couponApplied", { code: data.code }));
    } catch {
      toast(t("couponInvalid"), "error");
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handleMoveToWishlist = (item: CartItem) => {
    if (!wishlistIds.includes(item.productId)) {
      toggleWishlist(item.productId);
    }
    removeFromCart(item.productId, item.variantId);
    toast(t("movedToWishlist"), "info");
  };

  const whatsappUrl = buildCartWhatsAppUrl(locale, {
    items: cart.map((i) => ({
      nameEn: i.nameEn,
      nameAr: i.nameAr,
      size: i.size,
      colorName: i.colorName,
      quantity: i.quantity,
      unitPriceKwd: i.unitPriceKwd,
    })),
    pricing,
    couponCode: appliedCoupon?.code ?? null,
  });

  if (cart.length === 0) {
    return (
      <div className="space-y-8">
        <EmptyState
          title={t("emptyTitle")}
          description={t("emptyBody")}
          action={
            <Link
              href="/shop"
              onClick={onNavigate}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-chocolate px-6 text-sm font-bold text-cream shadow-paw-soft hover:bg-[#3a1d13]"
            >
              <span>{t("browseShop")}</span>
              <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </Link>
          }
        />

        <DeliveryPromiseBlock
          locale={locale}
          variant="compact"
          livePaymentsEnabled={livePaymentsEnabled}
          storeSettings={storeSettings}
        />

        {!compact && (
          <section className="space-y-4">
            <h2 className="font-display text-xl font-bold text-chocolate text-start">
              {t("recommendedTitle")}
            </h2>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
              {filterLaunchProducts(DEMO_PRODUCTS)
                .slice(0, 3)
                .map((prod) => (
                  <ProductCard key={prod.id} product={prod} locale={locale} />
                ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 text-start">
      {/* Free Delivery Progress Bar */}
      <div className="rounded-[20px] border border-chocolate/10 bg-peach/55 p-4">
        <div className="flex items-center gap-2.5 text-xs font-bold text-chocolate sm:text-sm">
          <Truck className="h-4 w-4 shrink-0 text-berry" aria-hidden="true" />
          <span>
            {pricing.qualifiesForFreeDelivery
              ? t("freeDeliveryUnlocked")
              : t("freeDeliveryRemaining", {
                  amount: formatKWD(pricing.amountForFreeDeliveryKwd, locale),
                })}
          </span>
        </div>
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white">
          <div
            className="h-full rounded-full bg-chocolate transition-all duration-300"
            style={{ width: `${pricing.freeDeliveryProgressPercent}%` }}
          />
        </div>
      </div>

      {/* Items List */}
      <div className="divide-y divide-chocolate/10 rounded-[24px] border border-chocolate/10 bg-white px-4 shadow-paw-soft sm:px-5">
        {cart.map((item) => {
          const name = isArabic ? item.nameAr : item.nameEn;
          const limit = item.maxStock ?? 50;
          const isSub =
            item.purchaseType === "subscription" &&
            Boolean(item.isSubscribable) &&
            storeSettings.subscription.enabled &&
            isSignedIn;
          const subPrice = calculateSubscriptionUnitPrice(
            item.unitPriceKwd,
            item.subscriptionDiscountPercent,
            storeSettings.subscription.default_discount_percent,
          );
          const lineUnit = isSub ? subPrice.unitPriceKwd : item.unitPriceKwd;
          const lineKey = `${item.productId}-${item.variantId ?? "base"}-${item.purchaseType ?? "one_time"}-${item.intervalWeeks ?? 0}`;

          return (
            <div
              key={lineKey}
              className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Link
                  href={`/product/${item.slug}`}
                  onClick={onNavigate}
                  aria-label={name}
                  className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-peach/60"
                >
                  {item.imageUrl ? (
                    <Image
                      src={item.imageUrl}
                      alt={name}
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  ) : (
                    <ShoppingBag className="h-6 w-6 text-berry" aria-hidden="true" />
                  )}
                </Link>

                <div className="min-w-0 space-y-1">
                  <Link
                    href={`/product/${item.slug}`}
                    onClick={onNavigate}
                    className="block truncate font-display text-sm font-bold text-chocolate hover:text-berry sm:text-base"
                  >
                    {name}
                  </Link>
                  <p className="text-xs text-chocolate-soft">
                    {[item.size, item.colorName].filter(Boolean).join(" · ") || t("standardOption")}
                  </p>
                  <p dir="ltr" className="inline-block text-xs font-bold text-chocolate">
                    {formatKWD(lineUnit, locale)}
                  </p>

                  {item.isSubscribable && storeSettings.subscription.enabled && isSignedIn && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateCartItemPurchase(
                            item.productId,
                            item.variantId,
                            item.purchaseType ?? "one_time",
                            item.intervalWeeks,
                            isSub ? "one_time" : "subscription",
                            isSub ? undefined : (item.intervalWeeks ?? 4),
                          )
                        }
                        className="rounded-full bg-peach px-2.5 py-0.5 text-[11px] font-bold text-espresso hover:bg-rose/40 cursor-pointer"
                      >
                        {isSub
                          ? tPdp("subscribeEveryWeeks", { weeks: item.intervalWeeks ?? 4 })
                          : tPdp("subscribeSave", { percent: subPrice.discountPercent })}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                <div className="inline-flex items-center rounded-full border border-chocolate/15 bg-cream p-0.5">
                  <button
                    type="button"
                    aria-label={t("decreaseQty")}
                    onClick={() =>
                      updateQuantity(
                        item.productId,
                        item.variantId,
                        item.quantity - 1,
                        item.purchaseType ?? "one_time",
                        item.intervalWeeks,
                      )
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-full text-chocolate hover:bg-peach cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="min-w-[28px] text-center text-xs font-bold text-chocolate">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    aria-label={t("increaseQty")}
                    disabled={item.quantity >= limit}
                    onClick={() =>
                      updateQuantity(
                        item.productId,
                        item.variantId,
                        item.quantity + 1,
                        item.purchaseType ?? "one_time",
                        item.intervalWeeks,
                      )
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-full text-chocolate hover:bg-peach disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <span dir="ltr" className="min-w-[80px] text-end text-sm font-bold text-chocolate">
                  {formatKWD(lineUnit * item.quantity, locale)}
                </span>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleMoveToWishlist(item)}
                    aria-label={t("moveToWishlist")}
                    title={t("moveToWishlist")}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-peach/60 text-chocolate hover:bg-peach cursor-pointer"
                  >
                    <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      removeFromCart(
                        item.productId,
                        item.variantId,
                        item.purchaseType ?? "one_time",
                        item.intervalWeeks,
                      )
                    }
                    aria-label={t("removeItem")}
                    title={t("removeItem")}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-danger/10 text-danger hover:bg-danger/20 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Coupon Box */}
      <div className="rounded-[20px] border border-chocolate/10 bg-white p-4 shadow-paw-soft">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[160px]">
            <Tag
              className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-chocolate-soft"
              aria-hidden="true"
            />
            <input
              type="text"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              placeholder={t("couponPlaceholder")}
              aria-label={t("couponPlaceholder")}
              className="w-full rounded-full border border-chocolate/15 bg-cream py-2.5 ps-10 pe-4 text-xs font-bold uppercase text-chocolate focus:border-espresso focus:outline-none focus-visible:ring-2 focus-visible:ring-berry/30 sm:text-sm"
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={validatingCoupon}
            onClick={handleApplyCoupon}
          >
            {t("applyCoupon")}
          </Button>
        </div>

        {appliedCoupon && pricing.couponRejectedReason === "non_stackable_with_bundle" && (
          <p className="mt-2 text-xs font-semibold text-warning">{t("couponNonStackable")}</p>
        )}
        {appliedCoupon && (
          <div className="mt-2.5 flex items-center justify-between gap-2 text-xs font-bold text-success-text">
            <span>
              {t("couponActive", { code: appliedCoupon.code })} (
              -{formatKWD(pricing.couponDiscountKwd, locale)})
            </span>
            <button
              type="button"
              onClick={() => {
                setAppliedCoupon(null);
                setCouponInput("");
              }}
              className="inline-flex items-center gap-1 text-chocolate-soft hover:text-danger cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("removeCoupon")}</span>
            </button>
          </div>
        )}
      </div>

      {/* Summary & CTAs */}
      <div className="space-y-3 rounded-[24px] border border-chocolate/10 bg-white p-5 shadow-paw-card">
        <div className="space-y-2 text-sm">
          <div className="flex justify-between text-chocolate-soft">
            <span>{t("subtotal")}</span>
            <span dir="ltr">{formatKWD(pricing.subtotalKwd, locale)}</span>
          </div>

          {pricing.bundleDiscountKwd > 0 && (
            <div className="flex items-center justify-between font-semibold text-berry">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("bundleSavings")}</span>
                <Badge variant="bestseller">-15%</Badge>
              </span>
              <span dir="ltr">-{formatKWD(pricing.bundleDiscountKwd, locale)}</span>
            </div>
          )}

          {pricing.couponDiscountKwd > 0 && (
            <div className="flex justify-between font-semibold text-success-text">
              <span>{t("couponSavings")}</span>
              <span dir="ltr">-{formatKWD(pricing.couponDiscountKwd, locale)}</span>
            </div>
          )}

          <div className="flex justify-between text-chocolate-soft">
            <span>{t("deliveryEstimate")}</span>
            <span dir={pricing.deliveryFeeKwd === 0 ? undefined : "ltr"}>
              {pricing.deliveryFeeKwd === 0
                ? t("free")
                : formatKWD(pricing.deliveryFeeKwd, locale)}
            </span>
          </div>

          <div className="flex justify-between border-t border-chocolate/10 pt-2.5 font-display text-lg font-bold text-chocolate">
            <span>{t("total")}</span>
            <span dir="ltr">{formatKWD(pricing.totalKwd, locale)}</span>
          </div>
        </div>

        <DeliveryPromiseBlock
          locale={locale}
          variant="compact"
          livePaymentsEnabled={livePaymentsEnabled}
          storeSettings={storeSettings}
        />

        <div className="space-y-2.5 pt-2">
          <Link
            href="/checkout"
            onClick={onNavigate}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-chocolate px-6 text-sm font-bold text-cream shadow-paw-card transition-colors hover:bg-[#3a1d13]"
          >
            <span>{t("proceedCheckout")}</span>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Link>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-6 text-xs font-bold text-[#0F2A1A] shadow-paw-soft hover:brightness-95 sm:text-sm"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span>{t("orderCartWhatsApp")}</span>
          </a>

          {compact && (
            <Link
              href="/cart"
              onClick={onNavigate}
              className="block pt-1 text-center text-xs font-bold text-chocolate-soft hover:text-chocolate hover:underline"
            >
              {t("viewFullCart")}
            </Link>
          )}
        </div>
      </div>

      {/* Avoid unused import warning for tProduct */}
      <span className="sr-only">{tProduct("quickAdd")}</span>
    </div>
  );
}
