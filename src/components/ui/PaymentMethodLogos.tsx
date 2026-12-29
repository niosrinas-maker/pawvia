import Image from "next/image";
import { Banknote, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";

export function PaymentMethodLogos({
  livePaymentsEnabled = false,
  className,
  showCaption = true,
}: {
  livePaymentsEnabled?: boolean;
  className?: string;
  showCaption?: boolean;
}) {
  const t = useTranslations("footer");
  const tTrust = useTranslations("trustBar");

  return (
    <div className={cn("space-y-1.5", className)}>
      {showCaption && (
        <p className="text-[11px] font-bold text-chocolate-soft">
          {livePaymentsEnabled ? tTrust("knet") : tTrust("codAndWhatsApp")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1.5" aria-label={t("paymentsTitle")}>
        <span className="inline-flex h-7 items-center gap-1 rounded-[8px] border border-chocolate/15 bg-white px-2 text-[11px] font-bold text-chocolate">
          <Banknote className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
          <span>{t("paymentCod")}</span>
        </span>
        <span className="inline-flex h-7 items-center gap-1 rounded-[8px] border border-[#25D366]/40 bg-[#25D366]/15 px-2 text-[11px] font-bold text-[#0F2A1A]">
          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>WhatsApp</span>
        </span>
        {livePaymentsEnabled && (
          <>
            <Image
              src="/brand/knet-logo.svg"
              alt={t("paymentKnet")}
              width={64}
              height={22}
              className="h-[24px] w-auto rounded-[6px]"
            />
            <Image
              src="/brand/apple-pay-logo.svg"
              alt={t("paymentApplePay")}
              width={64}
              height={22}
              className="h-[24px] w-auto rounded-[6px]"
            />
            <span className="inline-flex h-7 items-center rounded-[8px] border border-chocolate/12 bg-white px-2 text-[11px] font-bold text-chocolate">
              {t("paymentVisa")} / {t("paymentMastercard")}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
