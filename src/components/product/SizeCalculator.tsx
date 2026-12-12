"use client";

import { useMemo, useState } from "react";
import { Check, Info, MessageCircle, Ruler } from "lucide-react";
import { useTranslations } from "next-intl";
import { BRAND_NAME_AR, type AppLocale } from "@/lib/config";
import {
  recommendPetSize,
  resolveEffectiveSizeChart,
  type GarmentType,
  type SizeGuideSpecies,
} from "@/lib/size-guide";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import type { ProductSize, ProductSizeChart } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormFields";
import { SegmentedControl } from "@/components/ui/Tabs";

interface SizeCalculatorProps {
  locale: AppLocale | string;
  initialSpecies?: SizeGuideSpecies;
  garmentType?: GarmentType;
  allowedSpecies?: SizeGuideSpecies[];
  productSizeChart?: ProductSizeChart | null;
  onSelectSize?: (size: ProductSize) => void;
}

export function SizeCalculator({
  locale,
  initialSpecies = "dog",
  garmentType = "knitwear",
  allowedSpecies = ["dog", "cat"],
  productSizeChart,
  onSelectSize,
}: SizeCalculatorProps) {
  const t = useTranslations("sizeGuide");
  const [species, setSpecies] = useState<SizeGuideSpecies>(initialSpecies);
  const [neckStr, setNeckStr] = useState("");
  const [chestStr, setChestStr] = useState("");
  const [backStr, setBackStr] = useState("");
  const [weightStr, setWeightStr] = useState("");

  const parseOptional = (val: string): number | null => {
    if (!val.trim()) return null;
    const num = Number.parseFloat(val);
    return Number.isFinite(num) && num > 0 ? num : null;
  };

  const result = useMemo(
    () =>
      recommendPetSize({
        species,
        neckCm: parseOptional(neckStr),
        chestCm: parseOptional(chestStr),
        backLengthCm: parseOptional(backStr),
        weightKg: parseOptional(weightStr),
        garmentType,
        productSizeChart,
      }),
    [species, neckStr, chestStr, backStr, weightStr, garmentType, productSizeChart],
  );

  const resolvedChart = useMemo(
    () => resolveEffectiveSizeChart(species, productSizeChart),
    [species, productSizeChart],
  );
  const tableRows = resolvedChart.rows;
  const showNeckCol = tableRows.some((r) => r.maxNeckCm > 0);
  const showChestCol = tableRows.some((r) => r.maxChestCm > 0);
  const showBackCol = tableRows.some((r) => r.maxBackLengthCm > 0);
  const showWeightCol = !resolvedChart.isProductSpecific && tableRows.some((r) => r.maxWeightKg > 0);
  const whatsappUrl = buildWhatsAppUrl(
    locale,
    locale === "ar"
      ? `مرحباً ${BRAND_NAME_AR}! مقاسات أليفي أكبر من XL، هل يمكنكم مساعدتي في اختيار المقاس المناسب؟`
      : "Hi Pawvia! My pet's measurements exceed XL — could you help me find a fitting option?",
  );

  return (
    <div className="space-y-6 text-start">
      {/* Species toggle when both dog and cat are applicable */}
      {allowedSpecies.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-bold text-chocolate">{t("speciesLabel")}</span>
          <SegmentedControl
            value={species}
            onChange={(val) => setSpecies(val as SizeGuideSpecies)}
            options={[
              { id: "dog", label: t("speciesDog") },
              { id: "cat", label: t("speciesCat") },
            ]}
          />
        </div>
      )}

      {/* Illustrated How-to-Measure Card */}
      <div className="grid grid-cols-1 items-center gap-4 rounded-[20px] border border-chocolate/10 bg-peach/55 p-4 sm:grid-cols-12">
        <div className="flex justify-center sm:col-span-4">
          <svg
            viewBox="0 0 180 120"
            className="h-28 w-auto text-chocolate"
            role="img"
            aria-label={t("diagramAlt")}
          >
            {/* Stylized pet body silhouette */}
            <ellipse cx="92" cy="70" rx="44" ry="23" fill="#FFF9F3" stroke="#4A271B" strokeWidth="2.5" />
            <circle cx="48" cy="46" r="18" fill="#FFF9F3" stroke="#4A271B" strokeWidth="2.5" />
            <ellipse cx="40" cy="31" rx="6" ry="11" fill="#F299A9" stroke="#4A271B" strokeWidth="2" />
            <path d="M134 62 Q152 48 148 36" fill="none" stroke="#4A271B" strokeWidth="4" strokeLinecap="round" />
            <line x1="65" y1="90" x2="65" y2="110" stroke="#4A271B" strokeWidth="4" strokeLinecap="round" />
            <line x1="115" y1="90" x2="115" y2="110" stroke="#4A271B" strokeWidth="4" strokeLinecap="round" />
            {/* 1. Neck line */}
            <line x1="56" y1="54" x2="66" y2="70" stroke="#D9566E" strokeWidth="2.5" strokeDasharray="3 2" />
            <circle cx="62" cy="59" r="7" fill="#D9566E" />
            <text x="62" y="62.5" textAnchor="middle" fill="#FFFFFF" fontSize="9" fontWeight="700">1</text>
            {/* 2. Chest girth arc */}
            <ellipse cx="82" cy="70" rx="7" ry="23" fill="none" stroke="#D9566E" strokeWidth="2.5" strokeDasharray="3 2" />
            <circle cx="82" cy="94" r="7" fill="#D9566E" />
            <text x="82" y="97.5" textAnchor="middle" fill="#FFFFFF" fontSize="9" fontWeight="700">2</text>
            {/* 3. Back length */}
            <line x1="65" y1="45" x2="132" y2="45" stroke="#4A271B" strokeWidth="2.5" />
            <circle cx="98" cy="37" r="7" fill="#4A271B" />
            <text x="98" y="40.5" textAnchor="middle" fill="#FFF9F3" fontSize="9" fontWeight="700">3</text>
          </svg>
        </div>

        <ul className="space-y-1.5 text-xs leading-relaxed text-chocolate-soft sm:col-span-8">
          <li className="font-semibold text-chocolate">
            <span className="inline-flex items-center gap-1.5">
              <Ruler className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
              {t("tipsTitle")}
            </span>
          </li>
          <li>1. {t("tipNeck")}</li>
          <li>2. {t("tipChest")}</li>
          <li>3. {t("tipBack")}</li>
        </ul>
      </div>

      {/* Inputs */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <Input
          id="sg-neck"
          type="number"
          inputMode="decimal"
          min="5"
          max="100"
          step="0.5"
          value={neckStr}
          onChange={(e) => setNeckStr(e.target.value)}
          label={t("neckLabel")}
          placeholder="e.g. 26"
        />
        <Input
          id="sg-chest"
          type="number"
          inputMode="decimal"
          min="10"
          max="130"
          step="0.5"
          value={chestStr}
          onChange={(e) => setChestStr(e.target.value)}
          label={t("chestLabel")}
          placeholder="e.g. 38"
        />
        <Input
          id="sg-back"
          type="number"
          inputMode="decimal"
          min="10"
          max="110"
          step="0.5"
          value={backStr}
          onChange={(e) => setBackStr(e.target.value)}
          label={t("backLabel")}
          placeholder="e.g. 27"
        />
        <Input
          id="sg-weight"
          type="number"
          inputMode="decimal"
          min="0.2"
          max="60"
          step="0.1"
          value={weightStr}
          onChange={(e) => setWeightStr(e.target.value)}
          label={t("weightLabel")}
          placeholder="e.g. 3.4"
        />
      </div>

      {/* Result Banner */}
      <div className="rounded-[20px] border border-chocolate/15 bg-white p-5 shadow-paw-soft">
        {result.status === "incomplete" && (
          <p className="text-sm text-chocolate-soft">{t("enterHint")}</p>
        )}

        {result.status === "exceeds_xl" && (
          <div className="space-y-3">
            <Badge variant="low_stock">{t("exceedsTitle")}</Badge>
            <p className="text-sm text-chocolate-soft">{t("exceedsBody")}</p>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#25D366] px-5 text-xs font-bold text-[#0F2A1A] shadow-paw-soft hover:brightness-95"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>{t("exceedsCta")}</span>
            </a>
          </div>
        )}

        {result.status === "ok" && result.recommendedSize && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-chocolate font-display text-lg font-bold text-cream">
                  {result.recommendedSize}
                </span>
                <div>
                  <p className="font-display text-base font-bold text-chocolate">
                    {t("recommendedTitle", { size: result.recommendedSize })}
                  </p>
                  <p className="text-xs font-semibold text-blush-deep">
                    {result.confidence === "high"
                      ? t("confidenceHigh")
                      : result.confidence === "weight_only"
                        ? t("confidenceWeight")
                        : t("confidenceMedium")}
                  </p>
                </div>
              </div>

              {onSelectSize && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => onSelectSize(result.recommendedSize!)}
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>{t("selectSizeCta", { size: result.recommendedSize })}</span>
                </Button>
              )}
            </div>

            {result.disagreed && result.limitingDimension && (
              <p className="rounded-[12px] bg-peach/70 px-3.5 py-2 text-xs text-chocolate">
                {t("disagreeNote", {
                  dimension: t(`dim.${result.limitingDimension}`),
                  size: result.recommendedSize,
                })}
              </p>
            )}

            <p className="flex items-start gap-2 text-xs text-chocolate-soft">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blush-deep" aria-hidden="true" />
              <span>
                {garmentType === "plush_coat" ? t("plushNote") : t("knitNote")}
              </span>
            </p>
          </div>
        )}
      </div>

      {/* Reference Size Chart Table */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            {resolvedChart.isProductSpecific ? t("productChartTitle") : t("standardChartTitle")}
          </span>
        </div>
        <div className="overflow-x-auto rounded-[18px] border border-chocolate/10 bg-white">
          <table className="w-full text-start text-xs">
            <thead className="bg-peach/70 text-chocolate">
              <tr>
                <th className="px-3 py-2.5 font-bold text-start">{t("colSize")}</th>
                {showNeckCol && <th className="px-3 py-2.5 font-bold text-start">{t("colNeck")}</th>}
                {showChestCol && <th className="px-3 py-2.5 font-bold text-start">{t("colChest")}</th>}
                {showBackCol && <th className="px-3 py-2.5 font-bold text-start">{t("colBack")}</th>}
                {showWeightCol && <th className="px-3 py-2.5 font-bold text-start">{t("colWeight")}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-chocolate/8 text-chocolate-soft">
              {tableRows.map((row) => (
                <tr
                  key={row.size}
                  className={
                    result.recommendedSize === row.size ? "bg-peach/45 font-bold text-chocolate" : ""
                  }
                >
                  <td className="px-3 py-2 font-bold text-chocolate">{row.size}</td>
                  {showNeckCol && <td className="px-3 py-2">{row.maxNeckCm > 0 ? `≤ ${row.maxNeckCm} cm` : "—"}</td>}
                  {showChestCol && <td className="px-3 py-2">{row.maxChestCm > 0 ? `≤ ${row.maxChestCm} cm` : "—"}</td>}
                  {showBackCol && <td className="px-3 py-2">{row.maxBackLengthCm > 0 ? `≤ ${row.maxBackLengthCm} cm` : "—"}</td>}
                  {showWeightCol && <td className="px-3 py-2">≤ {row.maxWeightKg.toFixed(1)} kg</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
