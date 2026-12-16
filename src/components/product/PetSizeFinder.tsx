"use client";

import { useMemo, useState } from "react";
import { Check, Info, MessageCircle, PawPrint, Ruler, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { BRAND_NAME_AR, type AppLocale } from "@/lib/config";
import type { DimensionUnit } from "@/lib/format/dimensions";
import { findBestPetSize } from "@/lib/size-finder";
import { SEEDED_BREEDS } from "@/lib/size-finder-breeds";
import type { GarmentType, SizeGuideSpecies } from "@/lib/size-guide";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { useShopStore } from "@/store/shop";
import type {
  BreedRow,
  ProductSize,
  ProductSizeChart,
  ProductVariantRow,
} from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormFields";
import { SegmentedControl } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";

interface PetSizeFinderProps {
  locale: AppLocale | string;
  breeds?: BreedRow[];
  initialSpecies?: SizeGuideSpecies;
  allowedSpecies?: SizeGuideSpecies[];
  garmentType?: GarmentType;
  productSizeChart?: ProductSizeChart | null;
  variants?: ProductVariantRow[];
  bedClearanceCm?: number;
  unit?: DimensionUnit;
  isSignedIn?: boolean;
  onSelectSize?: (size: ProductSize) => void;
  onSelectVariant?: (variant: ProductVariantRow) => void;
  onClose?: () => void;
}

export function PetSizeFinder({
  locale,
  breeds = SEEDED_BREEDS,
  initialSpecies = "dog",
  allowedSpecies = ["dog", "cat"],
  garmentType = "knitwear",
  productSizeChart,
  variants = [],
  bedClearanceCm = 15,
  unit = "in",
  isSignedIn = false,
  onSelectSize,
  onSelectVariant,
  onClose,
}: PetSizeFinderProps) {
  const t = useTranslations("sizeGuide");
  const { toast } = useToast();
  const setActivePet = useShopStore((s) => s.setActivePet);
  const isArabic = locale === "ar";

  const [species, setSpecies] = useState<SizeGuideSpecies>(initialSpecies);
  const [breedQuery, setBreedQuery] = useState("");
  const [selectedBreedSlug, setSelectedBreedSlug] = useState<string>("");
  const [weightStr, setWeightStr] = useState("");
  const [neckStr, setNeckStr] = useState("");
  const [chestStr, setChestStr] = useState("");
  const [backStr, setBackStr] = useState("");
  const [petNameStr, setPetNameStr] = useState("");
  const [savingPet, setSavingPet] = useState(false);

  const speciesBreeds = useMemo(() => {
    const q = breedQuery.trim().toLowerCase();
    return breeds
      .filter((b) => b.species === species)
      .filter((b) =>
        !q
          ? true
          : b.name_en.toLowerCase().includes(q) || b.name_ar.toLowerCase().includes(q),
      );
  }, [breeds, species, breedQuery]);

  const selectedBreed = useMemo(
    () =>
      breeds.find((b) => b.species === species && b.slug === selectedBreedSlug) ?? null,
    [breeds, species, selectedBreedSlug],
  );

  const parseOptional = (val: string): number | null => {
    if (!val.trim()) return null;
    const n = Number.parseFloat(val);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  const result = useMemo(
    () =>
      findBestPetSize({
        species,
        breed: selectedBreed,
        neckCm: parseOptional(neckStr),
        chestCm: parseOptional(chestStr),
        backLengthCm: parseOptional(backStr),
        weightKg: parseOptional(weightStr),
        garmentType,
        productSizeChart,
        variants,
        bedClearanceCm,
        unit,
        locale,
      }),
    [
      species,
      selectedBreed,
      neckStr,
      chestStr,
      backStr,
      weightStr,
      garmentType,
      productSizeChart,
      variants,
      bedClearanceCm,
      unit,
      locale,
    ],
  );

  const whatsAppHelpHref = buildWhatsAppUrl(
    isArabic
      ? `مرحباً ${BRAND_NAME_AR}! أحتاج مساعدة في اختيار المقاس لأليفي (${species === "dog" ? "كلب" : "قط"}).`
      : `Hi Pawvia! I need help picking a size for my ${species}.`,
  );

  const handleSaveToPet = async (recommendedSize: ProductSize | null) => {
    if (!isSignedIn || !recommendedSize) return;
    const fallbackName = selectedBreed
      ? isArabic
        ? selectedBreed.name_ar
        : selectedBreed.name_en
      : species === "dog"
        ? isArabic
          ? "أليفي"
          : "My Dog"
        : isArabic
          ? "قطتي"
          : "My Cat";
    const name = petNameStr.trim() || fallbackName;
    setSavingPet(true);
    try {
      const res = await fetch("/api/account/pets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          species,
          breed: selectedBreed ? (isArabic ? selectedBreed.name_ar : selectedBreed.name_en) : null,
          weight_kg: parseOptional(weightStr) ?? (selectedBreed ? (selectedBreed.weight_kg_min + selectedBreed.weight_kg_max) / 2 : null),
          chest_cm: parseOptional(chestStr) ?? selectedBreed?.chest_cm_typical ?? null,
          back_length_cm: parseOptional(backStr) ?? selectedBreed?.back_cm_typical ?? null,
          neck_cm: parseOptional(neckStr) ?? selectedBreed?.neck_cm_typical ?? null,
        }),
      });
      if (res.ok) {
        setActivePet({ name, species, recommendedSize });
        toast(t("savedToMyPetToast", { size: recommendedSize, petName: name }));
      }
    } finally {
      setSavingPet(false);
    }
  };

  return (
    <div className="space-y-5 text-start" data-testid="pet-size-finder">
      <div>
        <h3 className="font-display text-lg font-bold text-espresso">{t("finderTitle")}</h3>
        <p className="mt-1 text-xs text-chocolate-soft">{t("finderSubtitle")}</p>
      </div>

      {/* Species Selector */}
      {allowedSpecies.length > 1 && (
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            {t("speciesLabel")}
          </p>
          <SegmentedControl
            value={species}
            onChange={(val) => {
              setSpecies(val as SizeGuideSpecies);
              setSelectedBreedSlug("");
              setBreedQuery("");
            }}
            ariaLabel={t("speciesLabel")}
            options={allowedSpecies.map((sp) => ({
              id: sp,
              label: sp === "dog" ? t("speciesDog") : t("speciesCat"),
            }))}
          />
        </div>
      )}

      {/* Searchable Breed Combobox */}
      <div className="space-y-2 rounded-[18px] border border-espresso/12 bg-cream/70 p-3.5">
        <label className="block text-xs font-bold text-espresso">{t("breedLabel")}</label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-chocolate-soft"
            aria-hidden="true"
          />
          <input
            type="search"
            value={breedQuery}
            onChange={(e) => setBreedQuery(e.target.value)}
            placeholder={t("breedSearchPlaceholder")}
            aria-label={t("breedSearchPlaceholder")}
            data-testid="breed-search-input"
            className="w-full rounded-full border border-espresso/15 bg-white py-2 ps-9 pe-4 text-xs text-espresso focus:border-blush-deep focus:outline-none"
          />
        </div>

        <select
          aria-label={t("breedLabel")}
          data-testid="breed-select"
          value={selectedBreedSlug}
          onChange={(e) => setSelectedBreedSlug(e.target.value)}
          className="w-full rounded-[14px] border border-espresso/15 bg-white px-3 py-2.5 text-sm font-medium text-espresso focus:border-blush-deep focus:outline-none"
        >
          <option value="">{t("breedMixed")}</option>
          {speciesBreeds.map((b) => (
            <option key={b.slug} value={b.slug}>
              {isArabic ? `${b.name_ar} (${b.name_en})` : `${b.name_en} (${b.name_ar})`}
            </option>
          ))}
        </select>

        <p className="text-[11px] leading-relaxed text-chocolate-soft">{t("finderDisclaimer")}</p>
      </div>

      {/* Override Inputs: Weight + Tape Measurements */}
      <div className="grid grid-cols-2 gap-3">
        <Input
          label={t("weightLabel")}
          type="number"
          step="0.1"
          min="0"
          placeholder="4.5"
          dir="ltr"
          value={weightStr}
          onChange={(e) => setWeightStr(e.target.value)}
        />
        <Input
          label={t("chestLabel")}
          type="number"
          step="0.5"
          min="0"
          placeholder="40"
          dir="ltr"
          value={chestStr}
          onChange={(e) => setChestStr(e.target.value)}
        />
        <Input
          label={t("backLabel")}
          type="number"
          step="0.5"
          min="0"
          placeholder="30"
          dir="ltr"
          value={backStr}
          onChange={(e) => setBackStr(e.target.value)}
        />
        <Input
          label={t("neckLabel")}
          type="number"
          step="0.5"
          min="0"
          placeholder="26"
          dir="ltr"
          value={neckStr}
          onChange={(e) => setNeckStr(e.target.value)}
        />
      </div>

      {/* Live Output */}
      {result.status === "incomplete" && (
        <div className="flex items-start gap-2.5 rounded-[18px] bg-peach/65 p-4 text-xs font-medium text-espresso">
          <Ruler className="mt-0.5 h-4 w-4 shrink-0 text-blush-deep" aria-hidden="true" />
          <span>{t("enterHint")}</span>
        </div>
      )}

      {(result.status === "apparel_exceeds" || result.status === "bed_exceeds") && (
        <div
          data-testid="size-finder-exceeds"
          className="space-y-3 rounded-[20px] border border-blush-deep/30 bg-peach/70 p-4"
        >
          <p className="font-display text-sm font-bold text-espresso">{t("exceedsTitle")}</p>
          <p className="text-xs leading-relaxed text-chocolate-soft">{t("exceedsBody")}</p>
          <a
            href={whatsAppHelpHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#25D366] px-4 py-2 text-xs font-bold text-[#0F2A1A]"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span>{t("exceedsCta")}</span>
          </a>
        </div>
      )}

      {result.status === "apparel_match" && result.recommendation.recommendedSize && (
        <div
          data-testid="size-finder-result"
          className="space-y-3.5 rounded-[22px] border border-espresso/15 bg-white p-4 shadow-paw-soft"
        >
          <div className="flex items-center justify-between gap-2">
            <Badge variant="bestseller">
              {t("recommendedTitle", { size: result.recommendation.recommendedSize })}
            </Badge>
            <span className="text-[11px] font-bold text-blush-deep">
              {result.source === "breed" && selectedBreed
                ? t("confidenceBreed", {
                    breed: isArabic ? selectedBreed.name_ar : selectedBreed.name_en,
                  })
                : result.source === "weight"
                  ? t("confidenceWeight")
                  : t("confidenceHigh")}
            </span>
          </div>

          {result.betweenSizes && (
            <p className="flex items-start gap-1.5 text-xs text-chocolate-soft">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blush-deep" aria-hidden="true" />
              <span>{t("betweenSizesNote")}</span>
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {onSelectSize && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onSelectSize(result.recommendation.recommendedSize!);
                  onClose?.();
                }}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>{t("selectSizeCta", { size: result.recommendation.recommendedSize })}</span>
              </Button>
            )}

            <Link
              href={`/shop?fits=${encodeURIComponent(result.recommendation.recommendedSize)}&pet=${species}`}
              onClick={onClose}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-peach px-4 py-1.5 text-xs font-bold text-espresso hover:bg-rose/40"
            >
              <span>{t("showMatchingItems")}</span>
            </Link>
          </div>

          {isSignedIn && (
            <div className="flex flex-wrap items-center gap-2 border-t border-espresso/10 pt-3">
              <input
                type="text"
                value={petNameStr}
                onChange={(e) => setPetNameStr(e.target.value)}
                placeholder={t("petNamePlaceholder")}
                className="flex-1 min-w-[120px] rounded-full border border-espresso/15 bg-cream px-3 py-1.5 text-xs text-espresso"
              />
              <Button
                variant="secondary"
                size="sm"
                loading={savingPet}
                onClick={() => handleSaveToPet(result.recommendation.recommendedSize)}
              >
                <PawPrint className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("saveToMyPet")}</span>
              </Button>
            </div>
          )}
        </div>
      )}

      {result.status === "bed_match" && (
        <div
          data-testid="size-finder-bed-result"
          className="space-y-3 rounded-[22px] border border-espresso/15 bg-white p-4 shadow-paw-soft"
        >
          <p className="font-display text-sm font-bold text-espresso">
            {t("bedMatchTitle", {
              dimension: result.dimensionPrimary,
              target: result.targetLabel,
            })}
          </p>
          <p className="text-xs text-chocolate-soft">
            {t("bedClearanceNote", { cm: result.bedClearanceCm })}
          </p>
          <div className="flex flex-wrap gap-2">
            {onSelectVariant && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onSelectVariant(result.recommendedVariant);
                  onClose?.();
                }}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>{t("selectSizeCta", { size: result.recommendedVariant.size })}</span>
              </Button>
            )}

            <Link
              href={`/shop?fits=${encodeURIComponent(result.recommendedVariant.dimension_label || result.recommendedVariant.size)}&pet=${species}`}
              onClick={onClose}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-peach px-4 py-1.5 text-xs font-bold text-espresso hover:bg-rose/40"
            >
              <span>{t("showMatchingItems")}</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
