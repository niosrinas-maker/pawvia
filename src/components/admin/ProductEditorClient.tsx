"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Box, Check, Plus, Save, Trash2, Upload, Wand2 } from "lucide-react";
import Link from "next/link";
import {
  DEFAULT_ANIMATION_CONFIG,
  parseAnimationConfig,
  productFormSchema,
  slugifyProductName,
} from "@/lib/admin/schemas";
import { validateModelUpload } from "@/lib/admin/upload-validation";
import { formatKWD } from "@/lib/format/currency";
import type { EditorAutoFillState } from "@/lib/product-import";
import { getCategoryVariantSchema } from "@/lib/variants";
import type {
  PetType,
  ProductAnimationConfig,
  ProductCategory,
  ProductImages,
  ProductSize,
  ProductSizeChart,
  ProductWithVariants,
} from "@/types/db";
import { AnimationStudioPanel } from "@/components/admin/AnimationStudioPanel";
import {
  MultiAngleUploader,
  type DraftProductMedia,
} from "@/components/admin/MultiAngleUploader";
import { PasteJsonAutoFillModal } from "@/components/admin/PasteJsonAutoFillModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input, Select, Textarea } from "@/components/ui/FormFields";
import { Modal } from "@/components/ui/Overlay";
import { useToast } from "@/components/ui/Toast";

interface VariantDraft {
  id?: string;
  size: string;
  dimension_label?: string | null;
  length_cm?: number | null;
  width_cm?: number | null;
  height_cm?: number | null;
  color_name: string;
  color_hex: string;
  stock_qty: number;
  price_kwd?: number | null;
  sale_price_kwd?: number | null;
  image_media_id?: string | null;
  sku: string;
  low_stock_threshold: number;
}

interface ProductEditorClientProps {
  mode: "create" | "edit";
  initialProduct?: ProductWithVariants;
  otherProducts: Array<{ id: string; name_en: string; sku: string }>;
}

const ALL_SIZES: ProductSize[] = ["XS", "S", "M", "L", "XL"];
const PET_TYPES: Array<{ id: PetType; label: string }> = [
  { id: "dog", label: "Dogs" },
  { id: "cat", label: "Cats" },
  { id: "bird", label: "Birds" },
  { id: "small_pet", label: "Small Pets" },
];
const CATEGORIES: Array<{ id: ProductCategory; label: string }> = [
  { id: "clothing", label: "Clothing & Winter Wear" },
  { id: "collars_leashes", label: "Collars & Leashes" },
  { id: "toys", label: "Toys" },
  { id: "bowls_feeders", label: "Bowls & Feeders" },
  { id: "beds_grooming", label: "Beds & Grooming" },
  { id: "accessories", label: "More Accessories" },
];

export function ProductEditorClient({
  mode,
  initialProduct,
  otherProducts,
}: ProductEditorClientProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [productId] = useState<string>(() => initialProduct?.id ?? crypto.randomUUID());
  const [slugTouched, setSlugTouched] = useState(mode === "edit");

  const [nameEn, setNameEn] = useState(initialProduct?.name_en ?? "");
  const [nameAr, setNameAr] = useState(initialProduct?.name_ar ?? "");
  const [slug, setSlug] = useState(initialProduct?.slug ?? "");
  const [descriptionEn, setDescriptionEn] = useState(initialProduct?.description_en ?? "");
  const [descriptionAr, setDescriptionAr] = useState(initialProduct?.description_ar ?? "");
  const [category, setCategory] = useState<ProductCategory>(
    initialProduct?.category ?? "clothing",
  );
  const [petTypes, setPetTypes] = useState<PetType[]>(
    initialProduct?.pet_types ?? ["dog", "cat"],
  );
  const [sku, setSku] = useState(
    () => initialProduct?.sku ?? `PWV-${productId.slice(0, 6).toUpperCase()}`,
  );
  const [tagsText, setTagsText] = useState((initialProduct?.tags ?? []).join(", "));
  const [bundleWith, setBundleWith] = useState<string[]>(initialProduct?.bundle_with ?? []);
  const [bundleDiscount, setBundleDiscount] = useState<number>(
    initialProduct?.bundle_discount_percent ?? 15,
  );
  const [isNew, setIsNew] = useState(initialProduct?.is_new ?? false);
  const [isBestSeller, setIsBestSeller] = useState(initialProduct?.is_best_seller ?? false);
  const [isFeatured, setIsFeatured] = useState(initialProduct?.is_featured ?? false);
  const [isActive, setIsActive] = useState(initialProduct?.is_active ?? true);
  const [bundleSpotlight, setBundleSpotlight] = useState(initialProduct?.bundle_spotlight ?? false);
  const [expressEligible, setExpressEligible] = useState(initialProduct?.express_eligible ?? false);
  const [isSubscribable, setIsSubscribable] = useState(initialProduct?.is_subscribable ?? false);
  const [subscriptionDiscountStr, setSubscriptionDiscountStr] = useState(
    initialProduct?.subscription_discount_percent !== null &&
      initialProduct?.subscription_discount_percent !== undefined
      ? String(initialProduct.subscription_discount_percent)
      : "",
  );
  const [rewardPointsStr, setRewardPointsStr] = useState(
    initialProduct?.reward_points !== null && initialProduct?.reward_points !== undefined
      ? String(initialProduct.reward_points)
      : "",
  );
  const [keySpecEn, setKeySpecEn] = useState(initialProduct?.key_spec_en ?? "");
  const [keySpecAr, setKeySpecAr] = useState(initialProduct?.key_spec_ar ?? "");
  const [highlightsRows, setHighlightsRows] = useState<Array<{ en: string; ar: string }>>(() => {
    const enList = initialProduct?.highlights_en ?? [];
    const arList = initialProduct?.highlights_ar ?? [];
    const len = Math.max(enList.length, arList.length);
    if (len === 0) return [];
    return Array.from({ length: len }, (_, i) => ({
      en: enList[i] ?? "",
      ar: arList[i] ?? "",
    }));
  });
  const [materialsEn, setMaterialsEn] = useState(initialProduct?.materials_en ?? "");
  const [materialsAr, setMaterialsAr] = useState(initialProduct?.materials_ar ?? "");
  const [careEn, setCareEn] = useState(initialProduct?.care_en ?? "");
  const [careAr, setCareAr] = useState(initialProduct?.care_ar ?? "");

  const [priceStr, setPriceStr] = useState(
    initialProduct ? Number(initialProduct.price_kwd).toFixed(3) : "4.500",
  );
  const [salePriceStr, setSalePriceStr] = useState(
    initialProduct?.sale_price_kwd !== null && initialProduct?.sale_price_kwd !== undefined
      ? Number(initialProduct.sale_price_kwd).toFixed(3)
      : "",
  );

  const [images, setImages] = useState<ProductImages>(() => {
    if (initialProduct?.images?.main) return initialProduct.images;
    return {
      ...(initialProduct?.images ?? {}),
      main: `placeholder://${initialProduct?.category ?? "clothing"}`,
    };
  });
  const [pasteJsonOpen, setPasteJsonOpen] = useState(false);
  const [productMedia, setProductMedia] = useState<DraftProductMedia[]>(() =>
    (initialProduct?.product_media ?? [])
      .map((m) => ({
        id: m.id,
        kind: m.kind,
        url: m.url,
        alt_en: m.alt_en,
        alt_ar: m.alt_ar,
        color_hex: m.color_hex ?? null,
        variant_id: m.variant_id ?? null,
        sort_order: m.sort_order,
      }))
      .sort((a, b) => a.sort_order - b.sort_order),
  );
  const [model3dUrl, setModel3dUrl] = useState<string | null>(
    initialProduct?.model_3d_url ?? null,
  );
  const [animationConfig, setAnimationConfig] = useState<ProductAnimationConfig>(() =>
    initialProduct
      ? parseAnimationConfig(initialProduct.animation_config)
      : DEFAULT_ANIMATION_CONFIG,
  );
  const [sizeChart, setSizeChart] = useState<ProductSizeChart>(
    () => initialProduct?.size_chart ?? {},
  );

  const [variants, setVariants] = useState<VariantDraft[]>(() => {
    if (initialProduct?.product_variants && initialProduct.product_variants.length > 0) {
      return initialProduct.product_variants.map((v) => ({
        id: v.id,
        size: v.size,
        dimension_label: v.dimension_label ?? null,
        length_cm: v.length_cm ?? null,
        width_cm: v.width_cm ?? null,
        height_cm: v.height_cm ?? null,
        color_name: v.color_name,
        color_hex: v.color_hex,
        stock_qty: v.stock_qty,
        price_kwd: v.price_kwd ?? null,
        sale_price_kwd: v.sale_price_kwd ?? null,
        image_media_id: v.image_media_id ?? null,
        sku: v.sku,
        low_stock_threshold: v.low_stock_threshold,
      }));
    }
    return [
      {
        size: "S",
        dimension_label: null,
        length_cm: null,
        width_cm: null,
        height_cm: null,
        color_name: "Blush Pink",
        color_hex: "#F299A9",
        stock_qty: 5,
        price_kwd: null,
        sale_price_kwd: null,
        image_media_id: null,
        sku: `${sku}-S-PNK`,
        low_stock_threshold: 3,
      },
    ];
  });

  // Matrix generator inputs
  const variantSchema = getCategoryVariantSchema(category);
  const [matrixSizes, setMatrixSizes] = useState<string[]>(() =>
    getCategoryVariantSchema(initialProduct?.category ?? "clothing").presetOptions,
  );
  const [customOptionInput, setCustomOptionInput] = useState("");
  const [matrixColorName, setMatrixColorName] = useState("Cream");
  const [matrixColorHex, setMatrixColorHex] = useState("#FDE8E4");
  const [bulkStockStr, setBulkStockStr] = useState("10");
  const [confirmDeleteVariantIdx, setConfirmDeleteVariantIdx] = useState<number | null>(null);

  const [uploadingModel, setUploadingModel] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteDraftOpen, setDeleteDraftOpen] = useState(false);
  const [deletingDraft, setDeletingDraft] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const priceNum = Number.parseFloat(priceStr);
  const salePriceNum = salePriceStr.trim() ? Number.parseFloat(salePriceStr) : null;
  const savingsPercent =
    Number.isFinite(priceNum) &&
    priceNum > 0 &&
    salePriceNum !== null &&
    Number.isFinite(salePriceNum) &&
    salePriceNum < priceNum
      ? Math.round(((priceNum - salePriceNum) / priceNum) * 100)
      : 0;

  const livePreviewProduct: ProductWithVariants = useMemo(
    () => ({
      id: productId,
      slug: slug || "preview",
      name_en: nameEn || "Product Preview",
      name_ar: nameAr || "معاينة المنتج",
      description_en: descriptionEn,
      description_ar: descriptionAr,
      category,
      pet_types: petTypes,
      price_kwd: Number.isFinite(priceNum) ? priceNum : 0,
      sale_price_kwd: salePriceNum,
      sku,
      images,
      model_3d_url: model3dUrl,
      animation_config: animationConfig,
      size_chart: category === "clothing" && Object.keys(sizeChart).length > 0 ? sizeChart : null,
      tags: tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      bundle_with: bundleWith,
      bundle_discount_percent: bundleDiscount,
      bundle_spotlight: bundleSpotlight,
      key_spec_en: keySpecEn.trim() || null,
      key_spec_ar: keySpecAr.trim() || null,
      highlights_en: highlightsRows.map((r) => r.en.trim()).filter(Boolean),
      highlights_ar: highlightsRows.map((r) => r.ar.trim()).filter(Boolean),
      materials_en: materialsEn.trim() || null,
      materials_ar: materialsAr.trim() || null,
      care_en: careEn.trim() || null,
      care_ar: careAr.trim() || null,
      express_eligible: expressEligible,
      is_subscribable: isSubscribable,
      subscription_discount_percent: subscriptionDiscountStr.trim()
        ? Number.parseFloat(subscriptionDiscountStr)
        : null,
      reward_points: rewardPointsStr.trim() ? Number.parseInt(rewardPointsStr, 10) : null,
      is_new: isNew,
      is_best_seller: isBestSeller,
      is_featured: isFeatured,
      is_active: isActive,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      product_media: productMedia.map((m) => ({
        ...m,
        product_id: productId,
        created_at: new Date().toISOString(),
      })),
      product_variants: variants.map((v, idx) => ({
        id: v.id ?? `draft-${idx}`,
        product_id: productId,
        ...v,
      })),
    }),
    [
      productId,
      slug,
      nameEn,
      nameAr,
      descriptionEn,
      descriptionAr,
      category,
      petTypes,
      priceNum,
      salePriceNum,
      sku,
      images,
      model3dUrl,
      animationConfig,
      sizeChart,
      tagsText,
      bundleWith,
      bundleDiscount,
      bundleSpotlight,
      keySpecEn,
      keySpecAr,
      highlightsRows,
      materialsEn,
      materialsAr,
      careEn,
      careAr,
      expressEligible,
      isSubscribable,
      subscriptionDiscountStr,
      rewardPointsStr,
      isNew,
      isBestSeller,
      isFeatured,
      isActive,
      productMedia,
      variants,
    ],
  );

  const handleGenerateVariants = () => {
    const colorCode = matrixColorName
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 4) || "CLR";

    const next = [...variants];
    for (const size of matrixSizes) {
      const exists = next.some(
        (v) =>
          v.size === size && v.color_name.toLowerCase() === matrixColorName.trim().toLowerCase(),
      );
      const safeOptCode = size
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 6) || "OPT";
      if (!exists) {
        next.push({
          size,
          dimension_label: null,
          length_cm: null,
          width_cm: null,
          height_cm: null,
          color_name: matrixColorName.trim() || "Default",
          color_hex: matrixColorHex,
          stock_qty: Math.max(0, Number.parseInt(bulkStockStr, 10) || 5),
          price_kwd: null,
          sale_price_kwd: null,
          image_media_id: null,
          sku: `${sku}-${safeOptCode}-${colorCode}`,
          low_stock_threshold: 3,
        });
      }
    }
    setVariants(next);
    setDirty(true);
    toast("Generated variant rows");
  };

  const handleModelUpload = async (file: File | undefined) => {
    if (!file) return;
    const check = validateModelUpload({ name: file.name, type: file.type, size: file.size });
    if (!check.ok) {
      toast(check.error, "error");
      return;
    }

    setUploadingModel(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", "model-3d");
      fd.append("productId", productId);

      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        toast(data.error ?? "Failed to upload 3D model.", "error");
        return;
      }
      setModel3dUrl(data.url);
      setDirty(true);
      toast("3D model uploaded!");
    } catch {
      toast("Network error uploading 3D model.", "error");
    } finally {
      setUploadingModel(false);
    }
  };

  const handleSave = async () => {
    setFormError(null);
    const payload = {
      id: productId,
      slug,
      name_en: nameEn,
      name_ar: nameAr,
      description_en: descriptionEn,
      description_ar: descriptionAr,
      category,
      pet_types: petTypes,
      price_kwd: Number.parseFloat(priceStr),
      sale_price_kwd: salePriceStr.trim() ? Number.parseFloat(salePriceStr) : null,
      sku,
      images,
      model_3d_url: model3dUrl,
      animation_config: animationConfig,
      size_chart: category === "clothing" && Object.keys(sizeChart).length > 0 ? sizeChart : null,
      tags: tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      key_spec_en: keySpecEn.trim() || null,
      key_spec_ar: keySpecAr.trim() || null,
      highlights_en: highlightsRows.map((r) => r.en.trim()).filter(Boolean),
      highlights_ar: highlightsRows.map((r) => r.ar.trim()).filter(Boolean),
      materials_en: materialsEn.trim() || null,
      materials_ar: materialsAr.trim() || null,
      care_en: careEn.trim() || null,
      care_ar: careAr.trim() || null,
      reward_points: rewardPointsStr.trim() ? Number.parseInt(rewardPointsStr, 10) : null,
      express_eligible: expressEligible,
      is_subscribable: isSubscribable,
      subscription_discount_percent: subscriptionDiscountStr.trim()
        ? Number.parseFloat(subscriptionDiscountStr)
        : null,
      bundle_with: bundleWith,
      bundle_discount_percent: bundleDiscount,
      bundle_spotlight: bundleSpotlight,
      is_new: isNew,
      is_best_seller: isBestSeller,
      is_featured: isFeatured,
      is_active: isActive,
      variants,
      product_media: productMedia,
    };

    const parsed = productFormSchema.safeParse(payload);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? "Check required fields.";
      setFormError(firstIssue);
      toast(firstIssue, "error");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setFormError(data.error ?? "Failed to save product.");
        toast(data.error ?? "Failed to save product.", "error");
        return;
      }

      setDirty(false);
      toast("Product saved to Supabase!");
      if (mode === "create") {
        router.push(`/admin/products/${productId}`);
      } else {
        router.refresh();
      }
    } catch {
      toast("Network error saving product.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handlePermanentDeleteDraft = async () => {
    if (mode !== "edit" || isActive) return;
    setDeletingDraft(true);
    try {
      const res = await fetch(`/api/admin/products/${productId}?permanent=true`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast(data.error ?? "Failed to delete draft product.", "error");
        return;
      }
      setDirty(false);
      toast(`${nameEn || "Draft"} permanently deleted`);
      setDeleteDraftOpen(false);
      router.push("/admin/products");
      router.refresh();
    } catch {
      toast("Network error deleting draft product.", "error");
    } finally {
      setDeletingDraft(false);
    }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6">
      {/* Sticky Save Bar */}
      <div className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-chocolate/10 bg-white/95 px-4 py-3 shadow-paw-card backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/products"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-peach text-chocolate hover:bg-blush/50"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="font-display text-lg font-bold text-chocolate sm:text-xl">
              {mode === "create" ? "Create Product" : nameEn || "Edit Product"}
            </h1>
            {dirty && <span className="text-xs font-bold text-warning">Unsaved changes</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setPasteJsonOpen(true)}
            data-testid="open-paste-json-btn"
          >
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Paste JSON Auto-Fill</span>
          </Button>
          {mode === "edit" && slug && (
            <Link
              href={`/en/product/${slug}`}
              target="_blank"
              className="rounded-full bg-peach px-4 py-2 text-xs font-bold text-chocolate hover:bg-blush/40"
            >
              View on PDP
            </Link>
          )}
          {mode === "edit" && !isActive && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="editor-delete-draft-btn"
              onClick={() => setDeleteDraftOpen(true)}
              className="bg-danger/10 text-danger hover:bg-danger/20"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete Draft</span>
            </Button>
          )}
          <Button variant="primary" loading={saving} onClick={handleSave}>
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>Save Product</span>
          </Button>
        </div>
      </div>

      {formError && (
        <div className="rounded-[18px] border border-danger/30 bg-danger/10 px-4 py-3 text-sm font-semibold text-danger">
          {formError}
        </div>
      )}

      {/* 1. Basics */}
      <section className="min-w-0 space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
        <h2 className="font-display text-xl font-bold text-chocolate">1. Product Basics</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input
            id="prod-name-en"
            label="English Name *"
            value={nameEn}
            onChange={(e) => {
              const val = e.target.value;
              setNameEn(val);
              if (!slugTouched) setSlug(slugifyProductName(val));
              setDirty(true);
            }}
          />
          <Input
            id="prod-name-ar"
            label="Arabic Name *"
            dir="rtl"
            value={nameAr}
            onChange={(e) => {
              setNameAr(e.target.value);
              setDirty(true);
            }}
          />
          <Input
            id="prod-slug"
            label="URL Slug *"
            value={slug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
              setDirty(true);
            }}
          />
          <Input
            id="prod-sku"
            label="Master SKU *"
            value={sku}
            onChange={(e) => {
              setSku(e.target.value);
              setDirty(true);
            }}
          />
          <Textarea
            id="prod-desc-en"
            label="English Description"
            value={descriptionEn}
            onChange={(e) => {
              setDescriptionEn(e.target.value);
              setDirty(true);
            }}
          />
          <Textarea
            id="prod-desc-ar"
            label="Arabic Description"
            dir="rtl"
            value={descriptionAr}
            onChange={(e) => {
              setDescriptionAr(e.target.value);
              setDirty(true);
            }}
          />
          <Select
            id="prod-category"
            label="Category"
            value={category}
            onChange={(e) => {
              const nextCat = e.target.value as ProductCategory;
              setCategory(nextCat);
              const nextSchema = getCategoryVariantSchema(nextCat);
              setMatrixSizes(nextSchema.presetOptions.slice(0, nextCat === "clothing" ? 5 : 2));
              setDirty(true);
            }}
          >
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
          <Input
            id="prod-tags"
            label="Tags (comma-separated)"
            placeholder="winter, knitwear, bestseller"
            value={tagsText}
            onChange={(e) => {
              setTagsText(e.target.value);
              setDirty(true);
            }}
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            Pet Types *
          </p>
          <div className="flex flex-wrap gap-2">
            {PET_TYPES.map((p) => {
              const selected = petTypes.includes(p.id);
              return (
                <Chip
                  key={p.id}
                  selected={selected}
                  onClick={() => {
                    setPetTypes((prev) =>
                      prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id],
                    );
                    setDirty(true);
                  }}
                >
                  {p.label}
                </Chip>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          {[
            { label: "Active (Visible)", value: isActive, setter: setIsActive },
            { label: "Featured on Home", value: isFeatured, setter: setIsFeatured },
            { label: "New Arrival", value: isNew, setter: setIsNew },
            { label: "Best Seller", value: isBestSeller, setter: setIsBestSeller },
            { label: "Bundle Spotlight", value: bundleSpotlight, setter: setBundleSpotlight },
            { label: "Express Delivery Eligible", value: expressEligible, setter: setExpressEligible },
            { label: "Subscribable (Repeat Order)", value: isSubscribable, setter: setIsSubscribable },
          ].map((flag) => (
            <label
              key={flag.label}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-peach/55 px-4 py-2 text-xs font-bold text-chocolate"
            >
              <input
                type="checkbox"
                checked={flag.value}
                onChange={(e) => {
                  flag.setter(e.target.checked);
                  setDirty(true);
                }}
                className="h-4 w-4 accent-chocolate"
              />
              <span>{flag.label}</span>
            </label>
          ))}
        </div>

        {/* Merchandising, Highlights, Materials, Care, Subscription & Rewards */}
        <div className="space-y-4 border-t border-chocolate/10 pt-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <Input
              id="prod-key-spec-en"
              label="Card Key Spec (EN, max 24 chars)"
              maxLength={24}
              placeholder="e.g. Warm acrylic knit"
              value={keySpecEn}
              onChange={(e) => {
                setKeySpecEn(e.target.value);
                setDirty(true);
              }}
            />
            <Input
              id="prod-key-spec-ar"
              label="Card Key Spec (AR, max 24 chars)"
              dir="rtl"
              maxLength={24}
              placeholder="حياكة دافئة ناعمة"
              value={keySpecAr}
              onChange={(e) => {
                setKeySpecAr(e.target.value);
                setDirty(true);
              }}
            />
            <Input
              id="prod-sub-discount"
              type="number"
              min="0"
              max="30"
              step="0.5"
              label="Subscription Discount % (0–30)"
              placeholder="Default from Settings"
              value={subscriptionDiscountStr}
              onChange={(e) => {
                setSubscriptionDiscountStr(e.target.value);
                setDirty(true);
              }}
            />
            <Input
              id="prod-reward-points"
              type="number"
              min="0"
              step="1"
              label="Reward Points Override"
              placeholder="Blank = auto from price"
              value={rewardPointsStr}
              onChange={(e) => {
                setRewardPointsStr(e.target.value);
                setDirty(true);
              }}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
                Key Highlights Repeater (PDP Storytelling Tab)
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setHighlightsRows((prev) => [...prev, { en: "", ar: "" }]);
                  setDirty(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Highlight</span>
              </Button>
            </div>
            {highlightsRows.map((row, idx) => (
              <div key={idx} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={row.en}
                  onChange={(e) => {
                    const next = [...highlightsRows];
                    next[idx] = { ...row, en: e.target.value };
                    setHighlightsRows(next);
                    setDirty(true);
                  }}
                  placeholder={`Highlight #${idx + 1} (English)`}
                  className="min-w-0 flex-1 rounded-[12px] border border-chocolate/15 bg-cream px-3 py-2 text-xs text-chocolate"
                />
                <input
                  type="text"
                  dir="rtl"
                  value={row.ar}
                  onChange={(e) => {
                    const next = [...highlightsRows];
                    next[idx] = { ...row, ar: e.target.value };
                    setHighlightsRows(next);
                    setDirty(true);
                  }}
                  placeholder={`ميزة #${idx + 1} (بالعربية)`}
                  className="min-w-0 flex-1 rounded-[12px] border border-chocolate/15 bg-cream px-3 py-2 text-xs text-chocolate"
                />
                <button
                  type="button"
                  aria-label={`Remove highlight ${idx + 1}`}
                  onClick={() => {
                    setHighlightsRows((prev) => prev.filter((_, i) => i !== idx));
                    setDirty(true);
                  }}
                  className="self-end rounded-full p-2 text-danger hover:bg-danger/10 sm:self-center cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Textarea
              id="prod-materials-en"
              label="Materials (EN)"
              rows={2}
              value={materialsEn}
              onChange={(e) => {
                setMaterialsEn(e.target.value);
                setDirty(true);
              }}
            />
            <Textarea
              id="prod-materials-ar"
              label="Materials (AR)"
              dir="rtl"
              rows={2}
              value={materialsAr}
              onChange={(e) => {
                setMaterialsAr(e.target.value);
                setDirty(true);
              }}
            />
            <Textarea
              id="prod-care-en"
              label="Care Instructions (EN)"
              rows={2}
              value={careEn}
              onChange={(e) => {
                setCareEn(e.target.value);
                setDirty(true);
              }}
            />
            <Textarea
              id="prod-care-ar"
              label="Care Instructions (AR)"
              dir="rtl"
              rows={2}
              value={careAr}
              onChange={(e) => {
                setCareAr(e.target.value);
                setDirty(true);
              }}
            />
          </div>
        </div>

        {otherProducts.length > 0 && (
          <div className="grid grid-cols-1 gap-4 border-t border-chocolate/10 pt-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
                Bundle Partners (&quot;Complete the Look&quot;)
              </p>
              <div className="flex flex-wrap gap-2">
                {otherProducts.slice(0, 12).map((partner) => (
                  <Chip
                    key={partner.id}
                    selected={bundleWith.includes(partner.id)}
                    onClick={() => {
                      setBundleWith((prev) =>
                        prev.includes(partner.id)
                          ? prev.filter((id) => id !== partner.id)
                          : [...prev, partner.id],
                      );
                      setDirty(true);
                    }}
                  >
                    {partner.name_en}
                  </Chip>
                ))}
              </div>
            </div>
            <Input
              id="prod-bundle-discount"
              type="number"
              min="0"
              max="90"
              label="Bundle Discount %"
              value={String(bundleDiscount)}
              onChange={(e) => {
                setBundleDiscount(Number(e.target.value) || 0);
                setDirty(true);
              }}
            />
          </div>
        )}
      </section>

      {/* 2. Pricing */}
      <section className="min-w-0 space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-chocolate">2. Pricing (KWD)</h2>
          {savingsPercent > 0 && <Badge variant="sale">Saving {savingsPercent}%</Badge>}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            id="prod-price"
            type="number"
            step="0.001"
            min="0"
            label="Original Price (KWD) *"
            hint={Number.isFinite(priceNum) ? formatKWD(priceNum, "en") : undefined}
            value={priceStr}
            onChange={(e) => {
              setPriceStr(e.target.value);
              setDirty(true);
            }}
          />
          <Input
            id="prod-sale-price"
            type="number"
            step="0.001"
            min="0"
            label="Sale Price (KWD, optional)"
            hint={
              salePriceNum !== null && Number.isFinite(salePriceNum)
                ? formatKWD(salePriceNum, "en")
                : "Leave empty if not on sale"
            }
            value={salePriceStr}
            onChange={(e) => {
              setSalePriceStr(e.target.value);
              setDirty(true);
            }}
          />
        </div>
      </section>

      {/* 3. Multi-Angle Photo Uploader */}
      <section className="min-w-0 space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
        <h2 className="font-display text-xl font-bold text-chocolate">
          3. Multi-Angle Photo Uploader, Tagged Media &amp; 360° Spin Studio
        </h2>
        <MultiAngleUploader
          productId={productId}
          category={category}
          images={images}
          onChange={(next) => {
            setImages(next);
            setDirty(true);
          }}
          productMedia={productMedia}
          onProductMediaChange={(next) => {
            setProductMedia(next);
            setDirty(true);
          }}
          variants={variants}
        />
      </section>

      {/* 4. Variants Matrix */}
      <section className="min-w-0 space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
        <h2 className="font-display text-xl font-bold text-chocolate">4. Variants & Stock</h2>

        <div className="grid grid-cols-1 gap-4 rounded-[20px] bg-cream p-4 sm:grid-cols-4">
          <div className="sm:col-span-2 space-y-2.5">
            <p className="text-xs font-bold text-chocolate">
              {variantSchema.optionLabelEn} Options
            </p>
            <div className="flex flex-wrap gap-1.5">
              {Array.from(new Set([...variantSchema.presetOptions, ...matrixSizes])).map((s) => (
                <Chip
                  key={s}
                  selected={matrixSizes.includes(s)}
                  onClick={() =>
                    setMatrixSizes((prev) =>
                      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s],
                    )
                  }
                >
                  {s}
                </Chip>
              ))}
            </div>
            {variantSchema.allowCustomOption && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={customOptionInput}
                  onChange={(e) => setCustomOptionInput(e.target.value)}
                  placeholder="Custom option (e.g. 400ml, 2m Leash)"
                  aria-label="Custom variant option"
                  className="flex-1 rounded-[12px] border border-chocolate/15 bg-white px-3 py-1.5 text-xs text-chocolate"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const trimmed = customOptionInput.trim();
                    if (!trimmed) return;
                    setMatrixSizes((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
                    setCustomOptionInput("");
                  }}
                >
                  Add Option
                </Button>
              </div>
            )}
          </div>
          <Input
            id="mat-color-name"
            label="Color Name"
            value={matrixColorName}
            onChange={(e) => setMatrixColorName(e.target.value)}
          />
          <div className="flex items-end gap-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="mat-color-hex" className="text-sm font-semibold text-chocolate">
                Swatch
              </label>
              <input
                id="mat-color-hex"
                type="color"
                value={matrixColorHex}
                onChange={(e) => setMatrixColorHex(e.target.value)}
                className="h-11 w-14 cursor-pointer rounded-[12px] border border-chocolate/15 bg-white p-1"
              />
            </div>
            <Button variant="secondary" size="md" onClick={handleGenerateVariants}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add</span>
            </Button>
          </div>
        </div>

        {/* Bulk Stock Bar */}
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="number"
            min="0"
            value={bulkStockStr}
            onChange={(e) => setBulkStockStr(e.target.value)}
            aria-label="Bulk stock quantity"
            className="w-28 rounded-[14px] border border-chocolate/15 bg-white px-3 py-2 text-sm text-chocolate"
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const qty = Math.max(0, Number.parseInt(bulkStockStr, 10) || 0);
              setVariants((prev) => prev.map((v) => ({ ...v, stock_qty: qty })));
              setDirty(true);
              toast(`Updated all variants stock to ${qty}`);
            }}
          >
            Apply Stock to All Rows
          </Button>
        </div>

        {/* Variants Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-start text-xs">
            <thead>
              <tr className="border-b border-chocolate/10 uppercase text-chocolate-soft">
                <th className="py-2 pe-2 text-start">{variantSchema.optionLabelEn}</th>
                <th className="py-2 pe-2 text-start">Color</th>
                <th className="py-2 pe-2 text-start">Dimensions (L×W×H cm / Label)</th>
                <th className="py-2 pe-2 text-start">Price / Sale KWD</th>
                <th className="py-2 pe-2 text-start">Linked Photo</th>
                <th className="py-2 pe-2 text-start">SKU</th>
                <th className="py-2 pe-2 text-start">Stock</th>
                <th className="py-2 pe-2 text-start">Alert ≤</th>
                <th className="py-2 text-end">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-chocolate/8">
              {variants.map((v, idx) => {
                const taggedChoices = productMedia.filter((m) => m.kind !== "spin_frame");
                return (
                  <tr key={idx}>
                    <td className="py-2.5 pe-2 font-bold">
                      <input
                        type="text"
                        aria-label={`Variant ${idx + 1} option`}
                        value={v.size}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx] = { ...v, size: e.target.value };
                          setVariants(next);
                          setDirty(true);
                        }}
                        className="w-20 rounded-[10px] border border-chocolate/15 px-2 py-1.5 text-xs font-bold"
                      />
                    </td>
                    <td className="py-2.5 pe-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          aria-label={`Variant ${idx + 1} swatch hex`}
                          value={v.color_hex}
                          onChange={(e) => {
                            const next = [...variants];
                            next[idx] = { ...v, color_hex: e.target.value };
                            setVariants(next);
                            setDirty(true);
                          }}
                          className="h-7 w-7 shrink-0 cursor-pointer rounded border border-chocolate/20 p-0.5"
                        />
                        <input
                          type="text"
                          aria-label={`Variant ${idx + 1} color name`}
                          value={v.color_name}
                          onChange={(e) => {
                            const next = [...variants];
                            next[idx] = { ...v, color_name: e.target.value };
                            setVariants(next);
                            setDirty(true);
                          }}
                          className="w-24 rounded-[10px] border border-chocolate/15 px-2 py-1.5 text-xs"
                        />
                      </div>
                    </td>
                    <td className="py-2.5 pe-2">
                      <div className="flex flex-wrap items-center gap-1">
                        <input
                          type="text"
                          placeholder="Label (e.g. Medium)"
                          aria-label={`Variant ${idx + 1} dimension label`}
                          value={v.dimension_label ?? ""}
                          onChange={(e) => {
                            const next = [...variants];
                            next[idx] = { ...v, dimension_label: e.target.value.trim() ? e.target.value : null };
                            setVariants(next);
                            setDirty(true);
                          }}
                          className="w-24 rounded-[10px] border border-chocolate/15 px-2 py-1 text-[11px]"
                        />
                        {(["length_cm", "width_cm", "height_cm"] as const).map((dimKey) => (
                          <input
                            key={dimKey}
                            type="number"
                            step="0.5"
                            min="0"
                            placeholder={dimKey[0]?.toUpperCase()}
                            aria-label={`Variant ${idx + 1} ${dimKey}`}
                            value={v[dimKey] ?? ""}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              const val = raw ? Number.parseFloat(raw) : null;
                              const next = [...variants];
                              next[idx] = {
                                ...v,
                                [dimKey]: val !== null && Number.isFinite(val) && val > 0 ? val : null,
                              };
                              setVariants(next);
                              setDirty(true);
                            }}
                            className="w-14 rounded-[10px] border border-chocolate/15 px-1.5 py-1 text-[11px]"
                          />
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 pe-2">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          placeholder="Inherit"
                          aria-label={`Variant ${idx + 1} price override`}
                          value={v.price_kwd ?? ""}
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            const val = raw ? Number.parseFloat(raw) : null;
                            const next = [...variants];
                            next[idx] = {
                              ...v,
                              price_kwd: val !== null && Number.isFinite(val) ? val : null,
                            };
                            setVariants(next);
                            setDirty(true);
                          }}
                          className="w-18 rounded-[10px] border border-chocolate/15 px-1.5 py-1 text-[11px]"
                        />
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          placeholder="Sale"
                          aria-label={`Variant ${idx + 1} sale override`}
                          value={v.sale_price_kwd ?? ""}
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            const val = raw ? Number.parseFloat(raw) : null;
                            const next = [...variants];
                            next[idx] = {
                              ...v,
                              sale_price_kwd: val !== null && Number.isFinite(val) ? val : null,
                            };
                            setVariants(next);
                            setDirty(true);
                          }}
                          className="w-18 rounded-[10px] border border-chocolate/15 px-1.5 py-1 text-[11px]"
                        />
                      </div>
                    </td>
                    <td className="py-2.5 pe-2">
                      <select
                        aria-label={`Variant ${idx + 1} linked image`}
                        value={v.image_media_id ?? ""}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx] = { ...v, image_media_id: e.target.value || null };
                          setVariants(next);
                          setDirty(true);
                        }}
                        className="w-28 rounded-[10px] border border-chocolate/15 bg-white px-2 py-1 text-[11px]"
                      >
                        <option value="">Default</option>
                        {taggedChoices.map((m, mIdx) => (
                          <option key={m.id} value={m.id}>
                            #{mIdx + 1} {m.kind}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 pe-2">
                      <input
                        type="text"
                        value={v.sku}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx] = { ...v, sku: e.target.value };
                          setVariants(next);
                          setDirty(true);
                        }}
                        className="w-32 rounded-[10px] border border-chocolate/15 px-2 py-1.5 text-xs"
                      />
                    </td>
                    <td className="py-2.5 pe-2">
                      <input
                        type="number"
                        min="0"
                        value={v.stock_qty}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx] = {
                            ...v,
                            stock_qty: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                          };
                          setVariants(next);
                          setDirty(true);
                        }}
                        className="w-16 rounded-[10px] border border-chocolate/15 px-2 py-1.5 text-xs"
                      />
                    </td>
                    <td className="py-2.5 pe-2">
                      <input
                        type="number"
                        min="0"
                        value={v.low_stock_threshold}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx] = {
                            ...v,
                            low_stock_threshold: Math.max(
                              0,
                              Number.parseInt(e.target.value, 10) || 0,
                            ),
                          };
                          setVariants(next);
                          setDirty(true);
                        }}
                        className="w-14 rounded-[10px] border border-chocolate/15 px-2 py-1.5 text-xs"
                      />
                    </td>
                    <td className="py-2.5 text-end">
                      <button
                        type="button"
                        aria-label={`Delete variant ${v.sku}`}
                        onClick={() => setConfirmDeleteVariantIdx(idx)}
                        className="rounded-full p-1.5 text-danger hover:bg-danger/10 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4b. Product-Specific Size Chart (Clothing Only) */}
      {category === "clothing" && (
        <section className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
          <div>
            <h2 className="font-display text-xl font-bold text-chocolate">
              4b. Garment Size Chart (cm, optional)
            </h2>
            <p className="text-xs text-chocolate-soft">
              Enter actual garment max measurements per size. The PDP Smart Size Calculator will
              compare against this table when populated.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-chocolate/10 uppercase text-chocolate-soft">
                  <th className="py-2 pe-3 text-start">Size</th>
                  <th className="py-2 pe-3 text-start">Neck (cm)</th>
                  <th className="py-2 pe-3 text-start">Chest (cm)</th>
                  <th className="py-2 text-start">Back Length (cm)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-chocolate/8">
                {ALL_SIZES.map((sz) => {
                  const row = sizeChart[sz] ?? {};
                  const updateField = (
                    field: "neck_cm" | "chest_cm" | "back_length_cm",
                    raw: string,
                  ) => {
                    const num = raw.trim() ? Number.parseFloat(raw) : null;
                    setSizeChart((prev) => ({
                      ...prev,
                      [sz]: {
                        ...prev[sz],
                        [field]: num !== null && Number.isFinite(num) && num > 0 ? num : null,
                      },
                    }));
                    setDirty(true);
                  };
                  return (
                    <tr key={sz}>
                      <td className="py-2 pe-3 font-bold text-chocolate">{sz}</td>
                      <td className="py-2 pe-3">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          aria-label={`${sz} neck cm`}
                          value={row.neck_cm ?? ""}
                          onChange={(e) => updateField("neck_cm", e.target.value)}
                          placeholder="—"
                          className="w-24 rounded-[10px] border border-chocolate/15 px-2.5 py-1.5 text-xs"
                        />
                      </td>
                      <td className="py-2 pe-3">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          aria-label={`${sz} chest cm`}
                          value={row.chest_cm ?? ""}
                          onChange={(e) => updateField("chest_cm", e.target.value)}
                          placeholder="—"
                          className="w-24 rounded-[10px] border border-chocolate/15 px-2.5 py-1.5 text-xs"
                        />
                      </td>
                      <td className="py-2">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          aria-label={`${sz} back length cm`}
                          value={row.back_length_cm ?? ""}
                          onChange={(e) => updateField("back_length_cm", e.target.value)}
                          placeholder="—"
                          className="w-24 rounded-[10px] border border-chocolate/15 px-2.5 py-1.5 text-xs"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 5. 3D Model (.glb / .gltf) */}
      <section className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
        <h2 className="font-display text-xl font-bold text-chocolate">
          5. Optional 3D Model (.glb / .gltf)
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] bg-cream p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-peach text-blush-deep">
              <Box className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-bold text-chocolate">
                {model3dUrl ? "3D Model Uploaded" : "No 3D Model Attached"}
              </p>
              <p className="text-xs text-chocolate-soft">
                {model3dUrl ? model3dUrl : "Optional .glb or .gltf up to 15 MB"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-chocolate px-4 py-2 text-xs font-bold text-cream hover:bg-[#3a1d13]">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{uploadingModel ? "Uploading..." : model3dUrl ? "Replace GLB" : "Upload GLB"}</span>
              <input
                type="file"
                accept=".glb,.gltf"
                className="sr-only"
                onChange={(e) => void handleModelUpload(e.target.files?.[0])}
              />
            </label>
            {model3dUrl && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setAnimationConfig((prev) => ({ ...prev, preset: "glb_viewer" }));
                    setDirty(true);
                    toast("Switched live studio preview to GLB Viewer");
                  }}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Test in 3D Studio</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setModel3dUrl(null);
                    if (animationConfig.preset === "glb_viewer") {
                      setAnimationConfig((prev) => ({ ...prev, preset: "levitation" }));
                    }
                    setDirty(true);
                  }}
                >
                  Remove
                </Button>
              </>
            )}
          </div>
        </div>
        <Input
          id="prod-model-3d-url"
          label="3D Model URL (.glb / .gltf, optional)"
          placeholder="https://.../model.glb"
          dir="ltr"
          value={model3dUrl ?? ""}
          onChange={(e) => {
            setModel3dUrl(e.target.value.trim() ? e.target.value : null);
            setDirty(true);
          }}
        />
      </section>

      {/* 6. 3D Animation Studio */}
      <section className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
        <div>
          <h2 className="font-display text-xl font-bold text-chocolate">
            6. 3D Animation Studio (Live Preview)
          </h2>
          <p className="text-xs text-chocolate-soft">
            Customize how this product animates on the storefront Product Detail Page.
          </p>
        </div>

        <AnimationStudioPanel
          product={livePreviewProduct}
          config={animationConfig}
          onChange={(next) => {
            setAnimationConfig(next);
            setDirty(true);
          }}
        />
      </section>

      {/* Confirm Draft Permanent Delete */}
      <Modal
        open={deleteDraftOpen}
        onClose={() => {
          if (!deletingDraft) setDeleteDraftOpen(false);
        }}
        title="Permanently delete this draft?"
      >
        <p className="text-sm text-chocolate-soft">
          This permanently removes draft <strong>{nameEn || sku}</strong> along with its variants
          and media. Drafts referenced by existing orders or subscriptions cannot be deleted.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={deletingDraft}
            onClick={() => setDeleteDraftOpen(false)}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={deletingDraft}
            className="bg-danger text-white hover:bg-danger/90"
            onClick={() => void handlePermanentDeleteDraft()}
          >
            Delete Draft
          </Button>
        </div>
      </Modal>

      {/* Confirm Variant Delete */}
      <Modal
        open={confirmDeleteVariantIdx !== null}
        onClose={() => setConfirmDeleteVariantIdx(null)}
        title="Delete Variant?"
      >
        <p className="text-sm text-chocolate-soft">
          Are you sure you want to remove this variant row? Save the product afterward to persist
          the change.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setConfirmDeleteVariantIdx(null)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              if (confirmDeleteVariantIdx !== null) {
                setVariants((prev) => prev.filter((_, i) => i !== confirmDeleteVariantIdx));
                setDirty(true);
              }
              setConfirmDeleteVariantIdx(null);
            }}
          >
            Delete Variant
          </Button>
        </div>
      </Modal>

      <PasteJsonAutoFillModal
        open={pasteJsonOpen}
        onClose={() => setPasteJsonOpen(false)}
        editorMode={mode}
        currentState={{
          slug,
          nameEn,
          nameAr,
          descriptionEn,
          descriptionAr,
          category,
          petTypes,
          priceStr,
          salePriceStr,
          keySpecEn,
          keySpecAr,
          highlightsRows,
          materialsEn,
          materialsAr,
          careEn,
          careAr,
          expressEligible,
          isSubscribable,
          subscriptionDiscountStr,
          bundleSpotlight,
          tagsText,
          variants,
        }}
        onApply={(nextState: EditorAutoFillState, toastSummary: string, hasWarnings: boolean) => {
          setNameEn(nextState.nameEn);
          setNameAr(nextState.nameAr);
          if (nextState.slug) {
            setSlug(nextState.slug);
            setSlugTouched(true);
          }
          setDescriptionEn(nextState.descriptionEn);
          setDescriptionAr(nextState.descriptionAr);
          if (nextState.category !== category) {
            setCategory(nextState.category);
            const nextSchema = getCategoryVariantSchema(nextState.category);
            setMatrixSizes(
              nextSchema.presetOptions.slice(0, nextState.category === "clothing" ? 5 : 2),
            );
          }
          setPetTypes(nextState.petTypes);
          setPriceStr(nextState.priceStr);
          setSalePriceStr(nextState.salePriceStr);
          setKeySpecEn(nextState.keySpecEn);
          setKeySpecAr(nextState.keySpecAr);
          setHighlightsRows(nextState.highlightsRows);
          setMaterialsEn(nextState.materialsEn);
          setMaterialsAr(nextState.materialsAr);
          setCareEn(nextState.careEn);
          setCareAr(nextState.careAr);
          setExpressEligible(nextState.expressEligible);
          setIsSubscribable(nextState.isSubscribable);
          setSubscriptionDiscountStr(nextState.subscriptionDiscountStr);
          setBundleSpotlight(nextState.bundleSpotlight);
          setTagsText(nextState.tagsText);
          setVariants(nextState.variants);
          setDirty(true);
          toast(toastSummary, hasWarnings ? "warning" : "info");
        }}
      />
    </div>
  );
}
