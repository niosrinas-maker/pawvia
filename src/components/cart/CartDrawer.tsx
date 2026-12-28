"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import type { AppLocale } from "@/lib/config";
import type { StoreSettingsBundle } from "@/types/db";
import { useShopStore } from "@/store/shop";
import { Drawer } from "@/components/ui/Overlay";
import { Skeleton } from "@/components/ui/Skeleton";

const LazyCartContent = dynamic(
  () => import("@/components/cart/CartContent").then((m) => m.CartContent),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    ),
  },
);

export function CartDrawer({
  locale,
  livePaymentsEnabled = false,
  storeSettings,
}: {
  locale: AppLocale | string;
  livePaymentsEnabled?: boolean;
  storeSettings?: StoreSettingsBundle;
}) {
  const t = useTranslations("cart");
  const tCommon = useTranslations("common");
  const open = useShopStore((s) => s.cartDrawerOpen);
  const closeCartDrawer = useShopStore((s) => s.closeCartDrawer);

  return (
    <Drawer
      open={open}
      onClose={closeCartDrawer}
      title={t("title")}
      closeLabel={tCommon("close")}
      side="end"
      isRtl={locale === "ar"}
    >
      {open && (
        <LazyCartContent
          locale={locale}
          compact
          livePaymentsEnabled={livePaymentsEnabled}
          storeSettings={storeSettings}
          onNavigate={closeCartDrawer}
        />
      )}
    </Drawer>
  );
}
