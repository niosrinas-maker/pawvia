"use client";

import { useTranslations } from "next-intl";
import type { AppLocale } from "@/lib/config";
import { useShopStore } from "@/store/shop";
import { Drawer } from "@/components/ui/Overlay";
import { CartContent } from "@/components/cart/CartContent";

export function CartDrawer({
  locale,
  livePaymentsEnabled = false,
}: {
  locale: AppLocale | string;
  livePaymentsEnabled?: boolean;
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
      <CartContent
        locale={locale}
        compact
        livePaymentsEnabled={livePaymentsEnabled}
        onNavigate={closeCartDrawer}
      />
    </Drawer>
  );
}
