import { ShieldCheck, Banknote, Truck, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { STORE_CONFIG, type AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";

export function TrustBar({ locale }: { locale: AppLocale | string }) {
  const t = useTranslations("trustBar");
  const freeThreshold = formatKWD(STORE_CONFIG.freeDeliveryThresholdKwd, locale);

  const items = [
    {
      icon: ShieldCheck,
      title: t("knet"),
      subtitle: t("knetSub"),
    },
    {
      icon: Banknote,
      title: t("cod"),
      subtitle: t("codSub"),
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
    <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8" aria-label={t("knet")}>
      <div className="grid grid-cols-1 gap-3 rounded-[24px] border border-chocolate/10 bg-white p-4 shadow-paw-soft sm:grid-cols-2 lg:grid-cols-4 lg:gap-4 lg:p-5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="flex items-center gap-3.5 rounded-[18px] bg-cream/70 p-3.5"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-peach text-blush-deep">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 text-start">
                <p className="font-display text-sm font-bold text-chocolate">{item.title}</p>
                <p className="text-xs text-chocolate-soft">{item.subtitle}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
