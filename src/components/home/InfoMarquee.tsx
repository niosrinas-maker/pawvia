import type { CSSProperties } from "react";
import { Award, Banknote, MessageCircle, Sparkles, Truck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { STORE_CONFIG } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import type { StoreSettingsBundle } from "@/types/db";
import { MarqueeObserver } from "@/components/home/MarqueeObserver";

type MarqueeIconKey = "truck" | "sparkles" | "cod" | "whatsapp" | "rewards";

interface MarqueeItem {
  id: string;
  label: string;
  icon: MarqueeIconKey;
}

function MarqueeIcon({ icon }: { icon: MarqueeIconKey }) {
  switch (icon) {
    case "truck":
      return <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case "sparkles":
      return <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case "cod":
      return <Banknote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case "whatsapp":
      return <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case "rewards":
      return <Award className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
}

export async function InfoMarquee({
  locale,
  storeSettings,
}: {
  locale: string;
  storeSettings?: StoreSettingsBundle;
}) {
  const t = await getTranslations({ locale, namespace: "marquee" });
  const thresholdLabel = formatKWD(
    storeSettings?.delivery.free_threshold_kwd ?? STORE_CONFIG.freeDeliveryThresholdKwd,
    locale,
  );
  const rewardsEnabled = storeSettings?.rewards.enabled ?? STORE_CONFIG.rewardsEnabled;

  const baseItems: MarqueeItem[] = [
    { id: "same-day", label: t("sameDayKuwait"), icon: "truck" },
    { id: "free-shipping", label: t("freeShipping", { amount: thresholdLabel }), icon: "sparkles" },
    { id: "cod-whatsapp", label: t("codAndWhatsapp"), icon: "cod" },
    ...(rewardsEnabled
      ? [{ id: "rewards", label: t("pawviaRewards"), icon: "rewards" as const }]
      : []),
  ];

  // Repeat inside a group so each group safely exceeds wide desktop viewports before seamless -50% loop
  const groupItems = [...baseItems, ...baseItems];
  const containerId = "pawvia-info-marquee";
  const itemDir = locale === "ar" ? "rtl" : "ltr";

  return (
    <section
      id={containerId}
      data-testid="info-marquee"
      data-marquee-paused="false"
      aria-label={t("regionAria")}
      className="pawvia-marquee-container relative overflow-hidden border-y border-espresso/12 bg-cream"
    >
      <MarqueeObserver targetId={containerId} />

      {/* Accessible single list of announcements */}
      <ul className="sr-only">
        {baseItems.map((item) => (
          <li key={item.id}>{item.label}</li>
        ))}
      </ul>

      {/* Track 1: 44px height (Espresso text on Cream, 40s) */}
      <div
        dir="ltr"
        className="pawvia-marquee-mask flex h-11 items-center overflow-hidden bg-cream text-espresso"
      >
        <div
          className="pawvia-marquee-track items-center"
          style={
            {
              "--marquee-duration": `${STORE_CONFIG.marqueePrimaryDurationSec}s`,
            } as CSSProperties
          }
        >
          <div className="flex shrink-0 items-center gap-6 px-3 text-xs font-bold tracking-wide sm:text-sm">
            {groupItems.map((item, idx) => (
              <span
                key={`t1-a-${item.id}-${idx}`}
                dir={itemDir}
                tabIndex={idx < baseItems.length ? 0 : -1}
                className="inline-flex shrink-0 items-center gap-2 rounded-full px-2 py-1 focus-visible:outline-2 focus-visible:outline-blush-deep"
              >
                <MarqueeIcon icon={item.icon} />
                <span>{item.label}</span>
                <span className="ms-3 inline-block h-1.5 w-1.5 rounded-full bg-rose" aria-hidden="true" />
              </span>
            ))}
          </div>

          <div
            aria-hidden="true"
            className="pawvia-marquee-duplicate flex shrink-0 items-center gap-6 px-3 text-xs font-bold tracking-wide sm:text-sm"
          >
            {groupItems.map((item, idx) => (
              <span
                key={`t1-b-${item.id}-${idx}`}
                dir={itemDir}
                className="inline-flex shrink-0 items-center gap-2 rounded-full px-2 py-1"
              >
                <MarqueeIcon icon={item.icon} />
                <span>{item.label}</span>
                <span className="ms-3 inline-block h-1.5 w-1.5 rounded-full bg-rose" aria-hidden="true" />
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Track 2: 44px height on sm:+ screens only (Cream text on Espresso, opposite direction, 52s) */}
      <div
        dir="ltr"
        className="pawvia-marquee-mask hidden h-11 items-center overflow-hidden bg-espresso text-cream sm:flex"
      >
        <div
          className="pawvia-marquee-track pawvia-marquee-track--reverse items-center"
          style={
            {
              "--marquee-duration": `${STORE_CONFIG.marqueeSecondaryDurationSec}s`,
            } as CSSProperties
          }
        >
          <div className="flex shrink-0 items-center gap-6 px-3 text-xs font-semibold tracking-wide sm:text-sm">
            {groupItems.map((item, idx) => (
              <span
                key={`t2-a-${item.id}-${idx}`}
                dir={itemDir}
                className="inline-flex shrink-0 items-center gap-2 rounded-full px-2 py-1"
              >
                <MarqueeIcon icon={item.icon} />
                <span>{item.label}</span>
                <span className="ms-3 inline-block h-1.5 w-1.5 rounded-full bg-rose" aria-hidden="true" />
              </span>
            ))}
          </div>

          <div
            aria-hidden="true"
            className="pawvia-marquee-duplicate flex shrink-0 items-center gap-6 px-3 text-xs font-semibold tracking-wide sm:text-sm"
          >
            {groupItems.map((item, idx) => (
              <span
                key={`t2-b-${item.id}-${idx}`}
                dir={itemDir}
                className="inline-flex shrink-0 items-center gap-2 rounded-full px-2 py-1"
              >
                <MarqueeIcon icon={item.icon} />
                <span>{item.label}</span>
                <span className="ms-3 inline-block h-1.5 w-1.5 rounded-full bg-rose" aria-hidden="true" />
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
