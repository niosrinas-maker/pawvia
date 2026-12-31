"use client";

import { Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import type { AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import { formatExpressCutoffTime } from "@/lib/format/shipping";
import { useShopStore } from "@/store/shop";
import type { ExpressSettings, ProductWithVariants } from "@/types/db";

interface ExpressDeliveryToggleProps {
  product: Pick<ProductWithVariants, "express_eligible">;
  expressSettings: ExpressSettings;
  locale: AppLocale | string;
}

export function ExpressDeliveryToggle({
  product,
  expressSettings,
  locale,
}: ExpressDeliveryToggleProps) {
  const t = useTranslations("pdp");
  const deliveryPreference = useShopStore((s) => s.deliveryPreference);
  const setDeliveryPreference = useShopStore((s) => s.setDeliveryPreference);

  if (!product.express_eligible || !expressSettings.enabled) {
    return null;
  }

  const isExpress = deliveryPreference === "express";

  return (
    <label
      data-testid="express-delivery-toggle"
      className={cn(
        "flex items-start justify-between gap-3 rounded-[18px] border p-3.5 text-start transition-colors cursor-pointer",
        isExpress
          ? "border-espresso bg-peach/55 shadow-paw-soft"
          : "border-espresso/15 bg-white hover:bg-peach/30",
      )}
    >
      <div className="flex items-start gap-2.5">
        <input
          type="checkbox"
          checked={isExpress}
          onChange={(e) => setDeliveryPreference(e.target.checked ? "express" : "standard")}
          className="mt-1 h-4 w-4 accent-espresso"
        />
        <div className="space-y-0.5">
          <p className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-espresso">
            <Zap className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
            <span>{t("expressHeading")}</span>
          </p>
          <p className="text-xs text-chocolate-soft">
            {expressSettings.promise_minutes
              ? t("expressMinutesPromise", {
                  minutes: expressSettings.promise_minutes,
                  hours: expressSettings.service_hours,
                })
              : `${t("expressBeforeCutoff", { cutoff: formatExpressCutoffTime(expressSettings.cutoff_time, locale) })} (${expressSettings.service_hours})`}
          </p>
        </div>
      </div>

      <span className="shrink-0 rounded-full bg-cream px-2.5 py-1 text-xs font-bold text-espresso" dir="ltr">
        {t("expressAddFee", { fee: formatKWD(expressSettings.fee_kwd, locale) })}
      </span>
    </label>
  );
}
