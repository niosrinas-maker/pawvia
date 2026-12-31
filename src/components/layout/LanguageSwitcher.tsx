"use client";

import { Globe } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

export function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("common");

  const nextLocale = locale === "ar" ? "en" : "ar";

  const handleSwitch = () => {
    router.replace(pathname, { locale: nextLocale });
  };

  return (
    <button
      type="button"
      onClick={handleSwitch}
      aria-label={t("switchLanguageAria")}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-chocolate/15 bg-white px-3 py-2 text-xs font-bold text-chocolate shadow-paw-soft transition-colors hover:bg-peach cursor-pointer sm:text-sm",
        className,
      )}
    >
      <Globe className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
      <span>{t("languageLabel")}</span>
    </button>
  );
}
