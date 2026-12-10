"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { Instagram, MessageCircle, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { STORE_CONFIG, type AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export function Footer({ locale }: { locale: AppLocale | string }) {
  const t = useTranslations("footer");
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);

  const freeThreshold = formatKWD(STORE_CONFIG.freeDeliveryThresholdKwd, locale);
  const whatsappUrl = buildWhatsAppUrl(locale);

  const handleSubscribe = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
    setEmail("");
    toast(t("newsletterSuccess"));
  };

  return (
    <footer className="mt-16 border-t border-chocolate/10 bg-peach/55 pt-14 pb-24 sm:pb-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-4">
          {/* Brand Column with Full Circular Badge */}
          <div className="flex flex-col items-start gap-4 text-start">
            <div className="flex items-center gap-3.5">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border-2 border-blush bg-white shadow-paw-soft">
                <Image
                  src="/brand/pawvia-logo.jpg"
                  alt={tCommon("brandName")}
                  fill
                  sizes="80px"
                  className="object-cover"
                />
              </div>
              <div>
                <p className="font-display text-xl font-bold text-chocolate">
                  {tCommon("brandName")}
                </p>
                <p className="text-xs font-semibold text-blush-deep">{tCommon("tagline")}</p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-chocolate-soft">{t("about")}</p>
            <div className="flex items-center gap-2.5">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-chocolate px-4 py-2 text-xs font-bold text-cream transition-colors hover:bg-[#3a1d13]"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("whatsappCta")}</span>
              </a>
              <a
                href="#instagram"
                aria-label="Instagram"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-chocolate shadow-paw-soft hover:bg-blush/40"
              >
                <Instagram className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Shop Links */}
          <div className="text-start">
            <h3 className="font-display text-base font-bold text-chocolate">
              {t("shopLinksTitle")}
            </h3>
            <ul className="mt-3.5 flex flex-col gap-2 text-sm text-chocolate-soft">
              <li>
                <Link href="/shop/clothing" className="hover:text-chocolate">
                  {tNav("categories.clothing")}
                </Link>
              </li>
              <li>
                <Link href="/shop/collars_leashes" className="hover:text-chocolate">
                  {tNav("categories.collars_leashes")}
                </Link>
              </li>
              <li>
                <Link href="/shop/toys" className="hover:text-chocolate">
                  {tNav("categories.toys")}
                </Link>
              </li>
              <li>
                <Link href="/shop/bowls_feeders" className="hover:text-chocolate">
                  {tNav("categories.bowls_feeders")}
                </Link>
              </li>
              <li>
                <Link href="/shop/beds_grooming" className="hover:text-chocolate">
                  {tNav("categories.beds_grooming")}
                </Link>
              </li>
              <li>
                <Link href="/size-guide" className="hover:text-chocolate">
                  {tNav("sizeGuide")}
                </Link>
              </li>
              {process.env.NODE_ENV === "development" && (
                <li>
                  <Link href="/styleguide" className="font-semibold text-blush-deep hover:underline">
                    {tNav("styleguide")}
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Kuwait Delivery & Payments */}
          <div className="text-start">
            <h3 className="font-display text-base font-bold text-chocolate">
              {t("deliveryTitle")}
            </h3>
            <p className="mt-3.5 text-sm leading-relaxed text-chocolate-soft">
              {t("deliveryBody", { amount: freeThreshold })}
            </p>
            <h4 className="mt-5 text-xs font-bold uppercase tracking-wider text-chocolate">
              {t("paymentsTitle")}
            </h4>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {[
                t("paymentKnet"),
                t("paymentApplePay"),
                t("paymentVisa"),
                t("paymentMastercard"),
                t("paymentCod"),
              ].map((method) => (
                <span
                  key={method}
                  className="rounded-[10px] border border-chocolate/12 bg-white px-2.5 py-1 text-xs font-bold text-chocolate shadow-xs"
                >
                  {method}
                </span>
              ))}
            </div>
          </div>

          {/* Newsletter */}
          <div className="text-start">
            <h3 className="font-display text-base font-bold text-chocolate">
              {t("newsletterTitle")}
            </h3>
            <p className="mt-3 text-sm text-chocolate-soft">{t("newsletterSubtitle")}</p>
            <form onSubmit={handleSubscribe} className="mt-4 flex flex-col gap-2.5">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("newsletterPlaceholder")}
                aria-label={t("newsletterPlaceholder")}
                className="w-full rounded-[14px] border border-chocolate/15 bg-white px-4 py-2.5 text-sm text-chocolate placeholder:text-chocolate-soft/65 focus:border-blush-deep focus:outline-none text-start"
              />
              <Button type="submit" variant="primary" size="sm" className="w-full">
                <Send className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                <span>{t("newsletterSubmit")}</span>
              </Button>
              {subscribed && (
                <p className="text-xs font-semibold text-success">{t("newsletterSuccess")}</p>
              )}
            </form>
          </div>
        </div>

        <div className="mt-10 border-t border-chocolate/10 pt-6 text-center text-xs text-chocolate-soft">
          {t("rights", { year: new Date().getFullYear() })}
        </div>
      </div>
    </footer>
  );
}
