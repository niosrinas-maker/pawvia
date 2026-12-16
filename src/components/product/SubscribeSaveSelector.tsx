"use client";

import { useState } from "react";
import { CalendarClock, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import type { AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import { calculateSubscriptionUnitPrice } from "@/lib/pricing";
import type { ProductWithVariants, SubscriptionSettings } from "@/types/db";

interface SubscribeSaveSelectorProps {
  product: Pick<
    ProductWithVariants,
    "is_subscribable" | "subscription_discount_percent"
  >;
  effectiveUnitPriceKwd: number;
  subscriptionSettings: SubscriptionSettings;
  isSignedIn: boolean;
  purchaseType: "one_time" | "subscription";
  intervalWeeks: 2 | 4 | 6;
  onChangePurchaseType: (type: "one_time" | "subscription") => void;
  onChangeIntervalWeeks: (weeks: 2 | 4 | 6) => void;
  locale: AppLocale | string;
}

export function SubscribeSaveSelector({
  product,
  effectiveUnitPriceKwd,
  subscriptionSettings,
  isSignedIn,
  purchaseType,
  intervalWeeks,
  onChangePurchaseType,
  onChangeIntervalWeeks,
  locale,
}: SubscribeSaveSelectorProps) {
  const t = useTranslations("pdp");

  const [nowMs] = useState<number>(() => Date.now());
  const nextDate = new Date(nowMs + intervalWeeks * 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  if (!product.is_subscribable || !subscriptionSettings.enabled) {
    return null;
  }

  const subCalc = calculateSubscriptionUnitPrice(
    effectiveUnitPriceKwd,
    product.subscription_discount_percent,
    subscriptionSettings.default_discount_percent,
  );

  if (subCalc.discountPercent <= 0) {
    return null;
  }

  return (
    <div
      data-testid="subscribe-save-selector"
      role="radiogroup"
      aria-label={t("subscribeSave", { percent: subCalc.discountPercent })}
      className="space-y-2.5 text-start"
    >
      {/* One-time option */}
      <button
        type="button"
        role="radio"
        aria-checked={purchaseType === "one_time"}
        onClick={() => onChangePurchaseType("one_time")}
        className={cn(
          "flex w-full items-center justify-between gap-3 rounded-[18px] border p-3.5 text-start transition-colors cursor-pointer",
          purchaseType === "one_time"
            ? "border-espresso bg-white shadow-paw-soft"
            : "border-espresso/15 bg-cream/60 hover:bg-peach/40",
        )}
      >
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={cn(
              "flex h-4 w-4 items-center justify-center rounded-full border",
              purchaseType === "one_time" ? "border-espresso bg-espresso" : "border-espresso/40",
            )}
          >
            {purchaseType === "one_time" && <span className="h-1.5 w-1.5 rounded-full bg-cream" />}
          </span>
          <span className="font-display text-sm font-bold text-espresso">
            {t("subscribeOneTime")}
          </span>
        </div>
        <span className="text-sm font-bold text-espresso" dir="ltr">
          {formatKWD(effectiveUnitPriceKwd, locale)}
        </span>
      </button>

      {/* Subscribe & Save option */}
      <div
        className={cn(
          "rounded-[18px] border p-3.5 transition-colors",
          purchaseType === "subscription"
            ? "border-espresso bg-peach/55 shadow-paw-soft"
            : "border-espresso/15 bg-cream/60 hover:bg-peach/30",
        )}
      >
        <button
          type="button"
          role="radio"
          aria-checked={purchaseType === "subscription"}
          onClick={() => onChangePurchaseType("subscription")}
          data-testid="subscribe-radio"
          className="flex w-full items-center justify-between gap-3 text-start cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className={cn(
                "flex h-4 w-4 items-center justify-center rounded-full border",
                purchaseType === "subscription" ? "border-espresso bg-espresso" : "border-espresso/40",
              )}
            >
              {purchaseType === "subscription" && <span className="h-1.5 w-1.5 rounded-full bg-cream" />}
            </span>
            <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-espresso">
              <RefreshCw className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
              <span>{t("subscribeSave", { percent: subCalc.discountPercent })}</span>
            </span>
          </div>

          <span className="text-sm font-bold text-espresso" dir="ltr">
            {formatKWD(subCalc.unitPriceKwd, locale)}
          </span>
        </button>

        {purchaseType === "subscription" && (
          <div className="mt-3 space-y-2.5 border-t border-espresso/10 pt-3">
            {!isSignedIn ? (
              <Link
                href="/account"
                data-testid="subscribe-signin-link"
                className="inline-flex min-h-[38px] items-center rounded-full bg-espresso px-4 py-1.5 text-xs font-bold text-cream hover:bg-[#2d1a11]"
              >
                {t("subscribeSignInPrompt", { percent: subCalc.discountPercent })}
              </Link>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {subscriptionSettings.intervals.map((wk) => {
                    const active = intervalWeeks === wk;
                    return (
                      <button
                        key={wk}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeIntervalWeeks(wk)}
                        data-testid={`subscribe-interval-${wk}`}
                        className={cn(
                          "min-h-[36px] rounded-full border px-3 py-1 text-xs font-bold transition-colors cursor-pointer",
                          active
                            ? "border-espresso bg-espresso text-cream"
                            : "border-espresso/15 bg-white text-espresso hover:bg-peach",
                        )}
                      >
                        {t("subscribeEveryWeeks", { weeks: wk })}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-espresso">
                  <span>{t("subscribeSavingNote", { amount: formatKWD(subCalc.savingPerUnitKwd, locale) })}</span>
                  <span className="inline-flex items-center gap-1 text-chocolate-soft">
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("subscribeNextDate", { date: nextDate })}</span>
                  </span>
                </div>

                <p className="text-[11px] leading-relaxed text-chocolate-soft">
                  {t("subscribeDisclaimer")}
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
