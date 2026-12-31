"use client";

import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import type { AppLocale } from "@/lib/config";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { useShopStore } from "@/store/shop";

export function WhatsAppFloat({ locale }: { locale: AppLocale | string }) {
  const t = useTranslations("whatsapp");
  const pathname = usePathname();
  const pdpStickyBarVisible = useShopStore((s) => s.pdpStickyBarVisible);
  const url = buildWhatsAppUrl(locale);
  const isPdp = Boolean(pathname?.startsWith("/product"));

  // Hide on cart/checkout flows and on PDP whenever the mobile sticky Add-to-Cart bar
  // (which embeds its own WhatsApp icon action) is visible. On tablet/desktop PDP the
  // full-width inline WhatsApp CTA stays in the sticky buy box, so hide the floating
  // pill there too to prevent covering primary CTAs in LTR and RTL.
  if (
    pathname?.startsWith("/checkout") ||
    pathname?.startsWith("/cart") ||
    (isPdp && pdpStickyBarVisible)
  ) {
    return null;
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("ariaLabel")}
      data-testid="whatsapp-float"
      style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}
      className={cn(
        "fixed end-4 z-40 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-sm font-bold text-[#0F2A1A] shadow-paw-elevated transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-chocolate sm:end-6",
        isPdp && "sm:hidden",
      )}
    >
      <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="hidden sm:inline">{t("label")}</span>
    </a>
  );
}
