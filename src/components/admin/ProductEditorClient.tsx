"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Box, Check, Plus, Save, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import {
  DEFAULT_ANIMATION_CONFIG,
  parseAnimationConfig,
  productFormSchema,
  slugifyProductName,
} from "@/lib/admin/schemas";
import { validateModelUpload } from "@/lib/admin/upload-validation";
import { formatKWD } from "@/lib/format/currency";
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
import { MultiAngleUploader } from "@/components/admin/MultiAngleUploader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input, Select, Textarea } from "@/components/ui/FormFields";
import { Modal } from "@/components/ui/Overlay";
import { useToast } from "@/components/ui/Toast";

interface VariantDraft {
  id?: string;
  size: string;
  color_name: string;
  color_hex: string;
  stock_qty: number;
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

  const [priceStr, setPriceStr] = useState(
    initialProduct ? Number(initialProduct.price_kwd).toFixed(3) : "4.500",
  );
  const [salePriceStr, setSalePriceStr] = useState(
    initialProduct?.sale_price_kwd !== null && initialProduct?.sale_price_kwd !== undefined
      ? Number(initialProduct.sale_price_kwd).toFixed(3)
      : "",
  );

  const [images, setImages] = useState<ProductImages>(
    initialProduct?.images ?? { main: "placeholder://clothing" },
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
        color_name: v.color_name,
        color_hex: v.color_hex,
        stock_qty: v.stock_qty,
        sku: v.sku,
        low_stock_threshold: v.low_stock_threshold,
      }));
    }
    return [
      {
        size: "S",
        color_name: "Blush Pink",
        color_hex: "#F299A9",
        stock_qty: 5,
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
      is_new: isNew,
      is_best_seller: isBestSeller,
      is_featured: isFeatured,
      is_active: isActive,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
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
      isNew,
      isBestSeller,
      isFeatured,
      isActive,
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
          color_name: matrixColorName.trim() || "Default",
          color_hex: matrixColorHex,
          stock_qty: Math.max(0, Number.parseInt(bulkStockStr, 10) || 5),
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
      bundle_with: bundleWith,
      bundle_discount_percent: bundleDiscount,
      is_new: isNew,
      is_best_seller: isBestSeller,
      is_featured: isFeatured,
      is_active: isActive,
      variants,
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

  return (
    <div className="mx-auto max-w-6xl space-y-6">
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

        <div className="flex items-center gap-2.5">
          {mode === "edit" && slug && (
            <Link
              href={`/en/product/${slug}`}
              target="_blank"
              className="rounded-full bg-peach px-4 py-2 text-xs font-bold text-chocolate hover:bg-blush/40"
            >
              View on PDP
            </Link>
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
      <section className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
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

        <div className="flex flex-wrap gap-4 pt-2">
          {[
            { label: "Active (Visible)", value: isActive, setter: setIsActive },
            { label: "Featured on Home", value: isFeatured, setter: setIsFeatured },
            { label: "New Arrival", value: isNew, setter: setIsNew },
            { label: "Best Seller", value: isBestSeller, setter: setIsBestSeller },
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
      <section className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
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
      <section className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
        <h2 className="font-display text-xl font-bold text-chocolate">
          3. Multi-Angle Photo Uploader & Collage Cropper
        </h2>
        <MultiAngleUploader
          productId={productId}
          category={category}
          images={images}
          onChange={(next) => {
            setImages(next);
            setDirty(true);
          }}
        />
      </section>

      {/* 4. Variants Matrix */}
      <section className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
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
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="border-b border-chocolate/10 text-xs uppercase text-chocolate-soft">
                <th className="py-2 pe-3 text-start">{variantSchema.optionLabelEn}</th>
                <th className="py-2 pe-3 text-start">Color</th>
                <th className="py-2 pe-3 text-start">SKU</th>
                <th className="py-2 pe-3 text-start">Stock</th>
                <th className="py-2 pe-3 text-start">Alert ≤</th>
                <th className="py-2 text-end">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-chocolate/8">
              {variants.map((v, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 pe-3 font-bold">{v.size}</td>
                  <td className="py-2.5 pe-3">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="h-4 w-4 rounded-full border border-chocolate/20"
                        style={{ backgroundColor: v.color_hex }}
                      />
                      <span>{v.color_name}</span>
                    </span>
                  </td>
                  <td className="py-2.5 pe-3">
                    <input
                      type="text"
                      value={v.sku}
                      onChange={(e) => {
                        const next = [...variants];
                        next[idx] = { ...v, sku: e.target.value };
                        setVariants(next);
                        setDirty(true);
                      }}
                      className="w-40 rounded-[10px] border border-chocolate/15 px-2.5 py-1.5 text-xs"
                    />
                  </td>
                  <td className="py-2.5 pe-3">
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
                      className="w-20 rounded-[10px] border border-chocolate/15 px-2.5 py-1.5 text-xs"
                    />
                  </td>
                  <td className="py-2.5 pe-3">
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
                      className="w-16 rounded-[10px] border border-chocolate/15 px-2.5 py-1.5 text-xs"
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
              ))}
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
    </div>
  );
}
