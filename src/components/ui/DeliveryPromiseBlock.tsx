import { Clock, RotateCcw, Truck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { STORE_CONFIG, type AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import type { StoreSettingsBundle } from "@/types/db";
import { PaymentMethodLogos } from "@/components/ui/PaymentMethodLogos";

function formatCutoffTime(hour24: number, isArabic: boolean): string {
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const suffix = hour24 >= 12 ? (isArabic ? "مساءً" : "PM") : isArabic ? "صباحاً" : "AM";
  return `${h12}:00 ${suffix} ${isArabic ? "بتوقيت الكويت" : "AST"}`;
}

export function DeliveryPromiseBlock({
  locale,
  variant = "compact",
  livePaymentsEnabled = false,
  showPayments = true,
  storeSettings,
}: {
  locale: AppLocale | string;
  variant?: "compact" | "full";
  livePaymentsEnabled?: boolean;
  showPayments?: boolean;
  storeSettings?: StoreSettingsBundle;
}) {
  const tTrust = useTranslations("trustContent");
  const tFooter = useTranslations("footer");
  const isArabic = locale === "ar";

  const freeThreshold = formatKWD(
    storeSettings?.delivery.free_threshold_kwd ?? STORE_CONFIG.freeDeliveryThresholdKwd,
    locale,
  );
  const standardFee = formatKWD(
    storeSettings?.delivery.standard_fee_kwd ?? STORE_CONFIG.standardDeliveryFeeKwd,
    locale,
  );
  const expressFee = formatKWD(
    storeSettings?.express.fee_kwd ?? STORE_CONFIG.expressDeliveryFeeKwd,
    locale,
  );
  const rawHour = Number((storeSettings?.express.cutoff_time ?? "").split(":")[0]);
  const cutoffHour =
    Number.isFinite(rawHour) && rawHour > 0 ? rawHour : STORE_CONFIG.expressCutoffHourKuwait;
  const cutoffLabel = formatCutoffTime(cutoffHour, isArabic);

  if (variant === "compact") {
    return (
      <div
        data-testid="delivery-promise-compact"
        className="space-y-2.5 rounded-[18px] border border-chocolate/10 bg-peach/55 px-4 py-3 text-xs text-chocolate text-start"
      >
        <div className="flex items-start gap-2.5 font-semibold">
          <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#9F2442]" aria-hidden="true" />
          <span>{tTrust("compactEta", { cutoff: cutoffLabel, amount: freeThreshold })}</span>
        </div>

        <div className="flex items-start gap-2.5">
          <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-[#9F2442]" aria-hidden="true" />
          <span>
            {tTrust("compactReturns")}{" "}
            <Link href="/returns" className="font-bold text-[#9F2442] underline-offset-2 hover:underline">
              {tFooter("returnsLink")}
            </Link>
            {" · "}
            <Link href="/shipping" className="font-bold text-[#9F2442] underline-offset-2 hover:underline">
              {tTrust("viewEtaTable")}
            </Link>
          </span>
        </div>

        {showPayments && <PaymentMethodLogos livePaymentsEnabled={livePaymentsEnabled} />}
      </div>
    );
  }

  return (
    <section
      data-testid="delivery-promise-full"
      className="space-y-6 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft text-start sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-chocolate">{tTrust("promiseTitle")}</h2>
          <p className="mt-1 text-sm text-chocolate-soft">
            {tTrust("promiseSubtitle", {
              amount: freeThreshold,
              standardFee,
              expressFee,
            })}
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full bg-peach px-4 py-2 text-xs font-bold text-chocolate">
          <Clock className="h-4 w-4 text-[#9F2442]" aria-hidden="true" />
          <span>{tTrust("cutoffBadge", { cutoff: cutoffLabel })}</span>
        </div>
      </div>

      {/* Per-Governorate ETA Table */}
      <div className="overflow-x-auto rounded-[18px] border border-chocolate/10">
        <table className="w-full min-w-[460px] text-start text-sm">
          <thead className="bg-peach/70 text-xs font-bold text-chocolate">
            <tr>
              <th className="px-4 py-3 text-start">{tTrust("colGovernorate")}</th>
              <th className="px-4 py-3 text-start">{tTrust("colStandard")}</th>
              <th className="px-4 py-3 text-start">{tTrust("colExpress")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-chocolate/8 bg-white text-xs sm:text-sm">
            {STORE_CONFIG.governorateEtas.map((gov) => (
              <tr key={gov.id} className="hover:bg-cream/60">
                <td className="px-4 py-3 font-bold text-chocolate">
                  {isArabic ? gov.nameAr : gov.nameEn}
                </td>
                <td className="px-4 py-3 text-chocolate-soft">
                  {isArabic ? gov.standardEtaAr : gov.standardEtaEn}
                </td>
                <td className="px-4 py-3 font-semibold text-chocolate">
                  {isArabic ? gov.expressEtaAr : gov.expressEtaEn}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Returns & Payment Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-[18px] bg-cream p-4">
          <p className="flex items-center gap-2 font-display text-sm font-bold text-chocolate">
            <RotateCcw className="h-4 w-4 text-[#9F2442]" aria-hidden="true" />
            <span>{tFooter("returnsLink")}</span>
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-chocolate-soft">
            {tTrust("returnsHighlight")}{" "}
            <Link href="/returns" className="font-bold text-berry hover:underline">
              {tTrust("readPolicy")}
            </Link>
          </p>
        </div>

        <div className="rounded-[18px] bg-cream p-4">
          <p className="mb-2 font-display text-sm font-bold text-chocolate">
            {tFooter("paymentsTitle")}
          </p>
          <PaymentMethodLogos livePaymentsEnabled={livePaymentsEnabled} />
        </div>
      </div>
    </section>
  );
}
