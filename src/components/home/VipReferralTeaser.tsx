"use client";

import { useState } from "react";
import { Check, Copy, Gift } from "lucide-react";
import { useTranslations } from "next-intl";
import { STORE_CONFIG } from "@/lib/config";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export function VipReferralTeaser() {
  const t = useTranslations("home");
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const code = STORE_CONFIG.vipCouponCode;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast(t("vipCopied", { code }));
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast(t("vipCopied", { code }));
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col items-start justify-between gap-6 rounded-[28px] border border-blush/40 bg-peach p-6 shadow-paw-soft sm:flex-row sm:items-center sm:p-9">
        <div className="max-w-2xl text-start">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1 text-xs font-bold text-blush-deep shadow-xs">
            <Gift className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("vipBadge")}</span>
          </span>
          <h2 className="mt-3 font-display text-2xl font-bold text-chocolate sm:text-3xl">
            {t("vipTitle")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-chocolate-soft sm:text-base">
            {t("vipBody", { code })}
          </p>
        </div>

        <div className="flex flex-col items-start gap-2 sm:items-end">
          <span className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            {t("vipCodeLabel")}
          </span>
          <div className="flex items-center gap-2 rounded-full border border-chocolate/15 bg-white p-1.5 ps-4 shadow-paw-soft">
            <code className="font-mono text-base font-bold tracking-wider text-chocolate">
              {code}
            </code>
            <Button variant="primary" size="sm" onClick={handleCopy}>
              {copied ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{t("vipCta")}</span>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
