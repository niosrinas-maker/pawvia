import { ShieldCheck, Banknote, RotateCcw, Truck, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { STORE_CONFIG, type AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import type { StoreSettingsBundle } from "@/types/db";

export function TrustBar({
  locale,
  livePaymentsEnabled = false,
  storeSettings,
}: {
  locale: AppLocale | string;
  livePaymentsEnabled?: boolean;
  storeSettings?: StoreSettingsBundle;
}) {
  const t = useTranslations("trustBar");
  const freeThreshold = formatKWD(
    storeSettings?.delivery.free_threshold_kwd ?? STORE_CONFIG.freeDeliveryThresholdKwd,
    locale,
  );

  const items = [
    livePaymentsEnabled
      ? {
          icon: ShieldCheck,
          title: t("knet"),
          subtitle: t("knetSub"),
        }
      : {
          icon: Banknote,
          title: t("codAndWhatsApp"),
          subtitle: t("codAndWhatsAppSub"),
        },
    livePaymentsEnabled
      ? {
          icon: Banknote,
          title: t("cod"),
          subtitle: t("codSub"),
        }
      : {
          icon: RotateCcw,
          title: t("exchanges"),
          subtitle: t("exchangesSub"),
        },
    {
      icon: Truck,
      title: t("delivery"),
      subtitle: t("deliverySub", { amount: freeThreshold }),
    },
    {
      icon: MessageCircle,
      title: t("whatsapp"),
      subtitle: t("whatsappSub"),
    },
  ];

  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8" aria-label={items[0]!.title}>
      <div
        data-testid="trust-bar"
        tabIndex={0}
        role="region"
        aria-label={items[0]!.title}
        className="flex gap-2 overflow-x-auto no-scrollbar rounded-[20px] border border-chocolate/10 bg-white p-2.5 shadow-paw-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry sm:grid sm:grid-cols-2 sm:gap-3 sm:overflow-visible sm:rounded-[24px] sm:p-4 lg:grid-cols-4 lg:gap-4 lg:p-5"
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="flex shrink-0 items-center gap-2 rounded-[14px] bg-cream/70 px-3 py-2 sm:shrink sm:gap-3.5 sm:rounded-[18px] sm:p-3.5"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-peach text-berry sm:h-11 sm:w-11">
                <Icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 text-start">
                <p className="whitespace-nowrap font-display text-xs font-bold leading-tight text-chocolate sm:whitespace-normal sm:text-sm">
                  {item.title}
                </p>
                <p className="hidden text-xs text-chocolate-soft sm:mt-0.5 sm:block">
                  {item.subtitle}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
