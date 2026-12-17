"use client";

import Image from "next/image";
import { useState, type DragEvent } from "react";
import imageCompression from "browser-image-compression";
import {
  ArrowLeft,
  ArrowRight,
  Crop,
  ImagePlus,
  Rotate3d,
  Trash2,
  Upload,
} from "lucide-react";
import { generateCroppedWebpFile } from "@/lib/admin/crop-webp";
import { validateImageUpload } from "@/lib/admin/upload-validation";
import { resolveImageCrop, resolveImageUrl } from "@/lib/images";
import type {
  ImageCrop,
  ImageEntry,
  ProductCategory,
  ProductImages,
  ProductMediaKind,
  ProductMediaRow,
} from "@/types/db";
import { Button } from "@/components/ui/Button";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { Modal } from "@/components/ui/Overlay";
import { Slider } from "@/components/ui/Slider";
import { SegmentedControl } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";

type SingleSlot = "main" | "front" | "side" | "back";

export type DraftProductMedia = {
  id: string;
  kind: ProductMediaKind;
  url: string;
  alt_en: string;
  alt_ar: string;
  color_hex: string | null;
  variant_id: string | null;
  sort_order: number;
};

export interface VariantLinkOption {
  id?: string;
  size: string;
  color_name: string;
  color_hex: string;
  sku: string;
}

interface MultiAngleUploaderProps {
  productId: string;
  category: ProductCategory;
  images: ProductImages;
  onChange: (next: ProductImages) => void;
  productMedia?: DraftProductMedia[] | ProductMediaRow[];
  onProductMediaChange?: (next: DraftProductMedia[]) => void;
  variants?: VariantLinkOption[];
}

const SINGLE_SLOTS: Array<{ key: SingleSlot; label: string; required?: boolean }> = [
  { key: "main", label: "Main Studio Image", required: true },
  { key: "front", label: "Front View" },
  { key: "side", label: "Side View" },
  { key: "back", label: "Back View" },
];

const EXTRA_MEDIA_KINDS: Array<{ id: Exclude<ProductMediaKind, "spin_frame">; label: string }> = [
  { id: "front", label: "Front Angle" },
  { id: "side", label: "Side Angle" },
  { id: "back", label: "Back Angle" },
  { id: "lifestyle", label: "On Pet (Lifestyle)" },
  { id: "macro", label: "Macro / Fabric Close-up" },
  { id: "detail", label: "Detail Shot" },
];

export function MultiAngleUploader({
  productId,
  images,
  onChange,
  productMedia = [],
  onProductMediaChange,
  variants = [],
}: MultiAngleUploaderProps) {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<"studio" | "tagged" | "spin">("studio");
  const [newMediaKind, setNewMediaKind] =
    useState<Exclude<ProductMediaKind, "spin_frame">>("macro");
  const [spinPreviewIndex, setSpinPreviewIndex] = useState(0);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  // Crop modal state
  const [cropTarget, setCropTarget] = useState<{
    slot: SingleSlot | "lifestyle";
    index?: number;
    url: string;
    crop: ImageCrop;
  } | null>(null);

  const [savingCrop, setSavingCrop] = useState(false);

  const uploadCompressedWebpFile = async (
    webpFile: File,
    slotName: string,
    uploadKind: "product-image" | "product-media" | "spin-frame" = "product-image",
  ): Promise<string | null> => {
    const fd = new FormData();
    fd.append("file", webpFile);
    fd.append("kind", uploadKind);
    fd.append("productId", productId);
    fd.append("slot", slotName);

    setUploadProgress(85);
    const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
    const data = (await res.json()) as { url?: string; error?: string };

    if (!res.ok || !data.url) {
      toast(data.error ?? "Upload failed.", "error");
      return null;
    }

    setUploadProgress(100);
    toast(`Uploaded ${slotName} photo`);
    return data.url;
  };

  const compressAndUpload = async (
    file: File,
    slotName: string,
    uploadKind: "product-image" | "product-media" | "spin-frame" = "product-image",
  ): Promise<string | null> => {
    const rawCheck = validateImageUpload({ name: file.name, type: file.type, size: file.size }, "raw");
    if (!rawCheck.ok) {
      toast(rawCheck.error, "error");
      return null;
    }

    setUploadingSlot(slotName);
    setUploadProgress(15);

    try {
      const compressed = await imageCompression(file, {
        maxWidthOrHeight: 1600,
        maxSizeMB: 1.5,
        fileType: "image/webp",
        initialQuality: 0.85,
        useWebWorker: true,
        onProgress: (p) => setUploadProgress(Math.max(20, Math.min(75, Math.round(p * 0.75)))),
      });

      const webpFile = new File([compressed], `${slotName}.webp`, { type: "image/webp" });
      return await uploadCompressedWebpFile(webpFile, slotName, uploadKind);
    } catch {
      toast("Failed to compress or upload image.", "error");
      return null;
    } finally {
      setUploadingSlot(null);
      setUploadProgress(0);
    }
  };

  const handleSingleFile = async (slot: SingleSlot, file: File | undefined) => {
    if (!file) return;
    const url = await compressAndUpload(file, slot);
    if (!url) return;
    onChange({ ...images, [slot]: url });
  };

  const handleLifestyleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const nextLifestyle = [...(images.lifestyle ?? [])];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file) continue;
      const url = await compressAndUpload(file, `lifestyle-${nextLifestyle.length + 1}`);
      if (url) nextLifestyle.push(url);
    }
    onChange({ ...images, lifestyle: nextLifestyle });
  };

  const handleDropSingle = (slot: SingleSlot, e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    void handleSingleFile(slot, file);
  };

  const openCropEditor = (
    slot: SingleSlot | "lifestyle",
    entry: ImageEntry | undefined,
    index?: number,
  ) => {
    const fallbackUrl = !isPlaceholderImageEntry(images.main) ? resolveImageUrl(images.main) : "";
    const url = entry && !isPlaceholderImageEntry(entry) ? resolveImageUrl(entry) : fallbackUrl;
    if (!url) {
      toast("Upload a Main or collage photo first before cropping.", "warning");
      return;
    }
    const existingCrop = resolveImageCrop(entry) ?? { x: 0.05, y: 0.05, w: 0.45, h: 0.9 };
    setCropTarget({ slot, index, url, crop: existingCrop });
  };

  const saveCrop = async () => {
    if (!cropTarget || savingCrop) return;
    const clampedCrop: ImageCrop = {
      x: Number(Math.max(0, Math.min(0.95, cropTarget.crop.x)).toFixed(3)),
      y: Number(Math.max(0, Math.min(0.95, cropTarget.crop.y)).toFixed(3)),
      w: Number(Math.max(0.05, Math.min(1 - cropTarget.crop.x, cropTarget.crop.w)).toFixed(3)),
      h: Number(Math.max(0.05, Math.min(1 - cropTarget.crop.y, cropTarget.crop.h)).toFixed(3)),
    };

    const slotSlug =
      cropTarget.slot === "lifestyle" && typeof cropTarget.index === "number"
        ? `lifestyle-${cropTarget.index + 1}-crop`
        : `${cropTarget.slot}-crop`;

    setSavingCrop(true);
    setUploadingSlot(slotSlug);
    setUploadProgress(35);

    let nextEntry: ImageEntry = { url: cropTarget.url, crop: clampedCrop };
    try {
      const croppedFile = await generateCroppedWebpFile(cropTarget.url, clampedCrop, slotSlug);
      const uploadedUrl = await uploadCompressedWebpFile(croppedFile, slotSlug);
      if (uploadedUrl) {
        nextEntry = uploadedUrl;
      }
    } catch {
      // Fallback to normalized crop metadata only if client canvas extraction fails (e.g. external CORS)
    } finally {
      setUploadingSlot(null);
      setUploadProgress(0);
      setSavingCrop(false);
    }

    if (cropTarget.slot === "lifestyle" && typeof cropTarget.index === "number") {
      const list = [...(images.lifestyle ?? [])];
      list[cropTarget.index] = nextEntry;
      onChange({ ...images, lifestyle: list });
    } else if (cropTarget.slot !== "lifestyle") {
      onChange({ ...images, [cropTarget.slot]: nextEntry });
    }
    setCropTarget(null);
    if (typeof nextEntry === "string") {
      toast("Generated and uploaded cropped WebP angle");
    } else {
      toast("Saved angle crop region");
    }
  };

  const moveLifestyle = (index: number, delta: -1 | 1) => {
    const list = [...(images.lifestyle ?? [])];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const item = list[index]!;
    list.splice(index, 1);
    list.splice(target, 0, item);
    onChange({ ...images, lifestyle: list });
  };

  const normalizedMedia: DraftProductMedia[] = (productMedia ?? []).map((m, idx) => ({
    id: m.id,
    kind: m.kind,
    url: m.url,
    alt_en: m.alt_en ?? "",
    alt_ar: m.alt_ar ?? "",
    color_hex: m.color_hex ?? null,
    variant_id: m.variant_id ?? null,
    sort_order: typeof m.sort_order === "number" ? m.sort_order : idx,
  }));

  const taggedMedia = normalizedMedia.filter((m) => m.kind !== "spin_frame");
  const spinFrames = normalizedMedia
    .filter((m) => m.kind === "spin_frame")
    .sort((a, b) => a.sort_order - b.sort_order);

  const uniqueColors = Array.from(
    new Map(variants.map((v) => [v.color_hex, v])).values(),
  );

  const commitMediaList = (nextTagged: DraftProductMedia[], nextSpin: DraftProductMedia[]) => {
    if (!onProductMediaChange) return;
    const merged = [
      ...nextTagged.map((item, idx) => ({ ...item, sort_order: idx })),
      ...nextSpin.map((item, idx) => ({ ...item, sort_order: idx })),
    ];
    onProductMediaChange(merged);
  };

  const handleTaggedMediaFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !onProductMediaChange) return;
    const nextTagged = [...taggedMedia];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file) continue;
      const url = await compressAndUpload(file, `${newMediaKind}-${nextTagged.length + 1}`, "product-media");
      if (url) {
        nextTagged.push({
          id: crypto.randomUUID(),
          kind: newMediaKind,
          url,
          alt_en: "",
          alt_ar: "",
          color_hex: null,
          variant_id: null,
          sort_order: nextTagged.length,
        });
      }
    }
    commitMediaList(nextTagged, spinFrames);
  };

  const handleSpinFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !onProductMediaChange) return;
    const sortedFiles = Array.from(files)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      .slice(0, Math.max(0, 36 - spinFrames.length));
    const nextSpin = [...spinFrames];
    for (let i = 0; i < sortedFiles.length; i++) {
      const file = sortedFiles[i];
      if (!file) continue;
      const slotName = `frame-${String(nextSpin.length + 1).padStart(2, "0")}`;
      const url = await compressAndUpload(file, slotName, "spin-frame");
      if (url) {
        nextSpin.push({
          id: crypto.randomUUID(),
          kind: "spin_frame",
          url,
          alt_en: `360° Frame ${nextSpin.length + 1}`,
          alt_ar: `إطار ٣٦٠° رقم ${nextSpin.length + 1}`,
          color_hex: null,
          variant_id: null,
          sort_order: nextSpin.length,
        });
      }
    }
    commitMediaList(taggedMedia, nextSpin);
    setSpinPreviewIndex(0);
  };

  const moveTagged = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= taggedMedia.length) return;
    const next = [...taggedMedia];
    const [moved] = next.splice(idx, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    commitMediaList(next, spinFrames);
  };

  const moveSpinFrame = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= spinFrames.length) return;
    const next = [...spinFrames];
    const [moved] = next.splice(idx, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    commitMediaList(taggedMedia, next);
  };

  const existingUrls = Array.from(
    new Set(
      [images.main, images.front, images.side, images.back, ...(images.lifestyle ?? [])]
        .filter((e) => !isPlaceholderImageEntry(e))
        .map((e) => resolveImageUrl(e)),
    ),
  );

  const safeSpinIdx =
    spinFrames.length > 0 ? Math.min(spinPreviewIndex, spinFrames.length - 1) : 0;

  return (
    <div className="space-y-6">
      {onProductMediaChange && (
        <SegmentedControl
          value={activeTab}
          onChange={(v) => setActiveTab(v as "studio" | "tagged" | "spin")}
          ariaLabel="Media manager tabs"
          options={[
            { id: "studio", label: "Studio Angles & Crop" },
            { id: "tagged", label: `Variant & Macro Media (${taggedMedia.length})` },
            { id: "spin", label: `360° Spin Frames (${spinFrames.length})` },
          ]}
        />
      )}

      {uploadingSlot && (
        <div className="rounded-[16px] bg-peach p-3 text-xs font-bold text-chocolate">
          <div className="flex items-center justify-between">
            <span>Compressing & uploading {uploadingSlot}...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white">
            <div
              className="h-full bg-chocolate transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {activeTab === "studio" && (
        <div className="space-y-6">

      {/* Single Angle Zones */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {SINGLE_SLOTS.map(({ key, label, required }) => {
          const entry = images[key];
          const hasImg = entry && !isPlaceholderImageEntry(entry);

          return (
            <div
              key={key}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleDropSingle(key, e)}
              className="flex flex-col gap-2.5 rounded-[20px] border border-dashed border-chocolate/20 bg-cream/70 p-3"
            >
              <div className="flex items-center justify-between text-xs font-bold text-chocolate">
                <span>
                  {label}
                  {required && <span className="text-danger"> *</span>}
                </span>
              </div>

              <div className="relative aspect-square w-full overflow-hidden rounded-[16px] bg-white shadow-xs">
                {hasImg ? (
                  <CroppedImage entry={entry} alt={label} />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-1.5 p-3 text-center text-xs text-chocolate-soft">
                    <ImagePlus className="h-6 w-6 text-blush-deep" aria-hidden="true" />
                    <span>Drop JPG/PNG/WebP</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-full bg-chocolate px-3 py-1.5 text-[11px] font-bold text-cream hover:bg-[#3a1d13]">
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>{hasImg ? "Replace" : "Upload"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => void handleSingleFile(key, e.target.files?.[0])}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => openCropEditor(key, entry)}
                  title="Use part of a photo (crop)"
                  className="inline-flex items-center justify-center gap-1 rounded-full bg-peach px-2.5 py-1.5 text-[11px] font-bold text-chocolate hover:bg-blush/50 cursor-pointer"
                >
                  <Crop className="h-3 w-3" aria-hidden="true" />
                  <span>Crop</span>
                </button>

                {hasImg && key !== "main" && (
                  <button
                    type="button"
                    aria-label={`Remove ${label}`}
                    onClick={() => {
                      const next = { ...images };
                      delete next[key];
                      onChange(next);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-danger/10 text-danger hover:bg-danger/20 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Multi-file Lifestyle Gallery */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void handleLifestyleFiles(e.dataTransfer.files);
        }}
        className="rounded-[20px] border border-dashed border-chocolate/20 bg-cream/70 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-chocolate">Lifestyle &quot;On Pet&quot; Gallery</p>
            <p className="text-xs text-chocolate-soft">
              Upload one or more pet-wearing shots or crop regions from a collage.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-blush px-4 py-2 text-xs font-bold text-chocolate shadow-paw-soft hover:bg-[#ec879a]">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Lifestyle Photos</span>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => void handleLifestyleFiles(e.target.files)}
            />
          </label>
        </div>

        {(images.lifestyle ?? []).length > 0 && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {(images.lifestyle ?? []).map((entry, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-2 rounded-[16px] bg-white p-2 shadow-paw-soft"
              >
                <div className="relative aspect-square overflow-hidden rounded-[12px] bg-peach/40">
                  <CroppedImage entry={entry} alt={`Lifestyle ${idx + 1}`} />
                </div>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    aria-label="Move left"
                    disabled={idx === 0}
                    onClick={() => moveLifestyle(idx, -1)}
                    className="rounded-full p-1 text-chocolate hover:bg-peach disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Crop lifestyle photo"
                    onClick={() => openCropEditor("lifestyle", entry, idx)}
                    className="rounded-full p-1 text-chocolate hover:bg-peach cursor-pointer"
                  >
                    <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move right"
                    disabled={idx === (images.lifestyle ?? []).length - 1}
                    onClick={() => moveLifestyle(idx, 1)}
                    className="rounded-full p-1 text-chocolate hover:bg-peach disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove lifestyle photo"
                    onClick={() => {
                      const next = (images.lifestyle ?? []).filter((_, i) => i !== idx);
                      onChange({ ...images, lifestyle: next });
                    }}
                    className="rounded-full p-1 text-danger hover:bg-danger/10 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

        </div>
      )}

      {activeTab === "tagged" && onProductMediaChange && (
        <div className="space-y-4 rounded-[20px] border border-chocolate/15 bg-cream/70 p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-chocolate">
                Variant-Linked, Macro &amp; Lifestyle Media (`product_media`)
              </p>
              <p className="text-xs text-chocolate-soft">
                Tag photos with category kind, EN/AR alt text, and link them to a specific swatch color or variant.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Media kind"
                value={newMediaKind}
                onChange={(e) =>
                  setNewMediaKind(e.target.value as Exclude<ProductMediaKind, "spin_frame">)
                }
                className="rounded-full border border-chocolate/15 bg-white px-3 py-2 text-xs font-bold text-chocolate"
              >
                {EXTRA_MEDIA_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-chocolate px-4 py-2 text-xs font-bold text-cream hover:bg-[#3a1d13]">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upload Media</span>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => void handleTaggedMediaFiles(e.target.files)}
                />
              </label>
            </div>
          </div>

          {taggedMedia.length === 0 ? (
            <p className="rounded-[16px] bg-white p-6 text-center text-xs text-chocolate-soft">
              No extra tagged media yet. Upload fabric macro close-ups, detail shots, or color-specific gallery photos above.
            </p>
          ) : (
            <div className="space-y-3">
              {taggedMedia.map((item, idx) => (
                <div
                  key={item.id}
                  className="grid grid-cols-1 gap-3 rounded-[18px] border border-chocolate/10 bg-white p-3 sm:grid-cols-[88px_1fr]"
                >
                  <div className="relative h-22 w-22 overflow-hidden rounded-[12px] bg-peach/40">
                    <Image
                      src={item.url}
                      alt={item.alt_en || `Media ${idx + 1}`}
                      fill
                      sizes="88px"
                      className="object-cover"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <select
                      aria-label="Kind"
                      value={item.kind}
                      onChange={(e) => {
                        const next = [...taggedMedia];
                        next[idx] = { ...item, kind: e.target.value as ProductMediaKind };
                        commitMediaList(next, spinFrames);
                      }}
                      className="rounded-[12px] border border-chocolate/15 bg-cream px-2.5 py-1.5 text-xs font-bold text-chocolate"
                    >
                      {EXTRA_MEDIA_KINDS.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.label}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Linked Color Swatch"
                      value={item.color_hex ?? ""}
                      onChange={(e) => {
                        const next = [...taggedMedia];
                        next[idx] = { ...item, color_hex: e.target.value || null };
                        commitMediaList(next, spinFrames);
                      }}
                      className="rounded-[12px] border border-chocolate/15 bg-cream px-2.5 py-1.5 text-xs text-chocolate"
                    >
                      <option value="">All colors</option>
                      {uniqueColors.map((c) => (
                        <option key={c.color_hex} value={c.color_hex}>
                          Color: {c.color_name} ({c.color_hex})
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Linked Variant"
                      value={item.variant_id ?? ""}
                      onChange={(e) => {
                        const next = [...taggedMedia];
                        next[idx] = { ...item, variant_id: e.target.value || null };
                        commitMediaList(next, spinFrames);
                      }}
                      className="rounded-[12px] border border-chocolate/15 bg-cream px-2.5 py-1.5 text-xs text-chocolate"
                    >
                      <option value="">No specific variant</option>
                      {variants
                        .filter((v) => Boolean(v.id))
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.size} · {v.color_name}
                          </option>
                        ))}
                    </select>

                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        aria-label="Move media up"
                        disabled={idx === 0}
                        onClick={() => moveTagged(idx, -1)}
                        className="rounded-full p-1.5 text-chocolate hover:bg-peach disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move media down"
                        disabled={idx === taggedMedia.length - 1}
                        onClick={() => moveTagged(idx, 1)}
                        className="rounded-full p-1.5 text-chocolate hover:bg-peach disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete media"
                        onClick={() =>
                          commitMediaList(
                            taggedMedia.filter((_, i) => i !== idx),
                            spinFrames,
                          )
                        }
                        className="rounded-full p-1.5 text-danger hover:bg-danger/10 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <input
                      type="text"
                      value={item.alt_en}
                      onChange={(e) => {
                        const next = [...taggedMedia];
                        next[idx] = { ...item, alt_en: e.target.value };
                        commitMediaList(next, spinFrames);
                      }}
                      placeholder="Alt text (English)"
                      className="rounded-[12px] border border-chocolate/15 bg-cream/60 px-2.5 py-1.5 text-xs text-chocolate sm:col-span-1 lg:col-span-2"
                    />
                    <input
                      type="text"
                      dir="rtl"
                      value={item.alt_ar}
                      onChange={(e) => {
                        const next = [...taggedMedia];
                        next[idx] = { ...item, alt_ar: e.target.value };
                        commitMediaList(next, spinFrames);
                      }}
                      placeholder="وصف الصورة (بالعربية)"
                      className="rounded-[12px] border border-chocolate/15 bg-cream/60 px-2.5 py-1.5 text-xs text-chocolate sm:col-span-1 lg:col-span-2"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "spin" && onProductMediaChange && (
        <div className="space-y-4 rounded-[20px] border border-chocolate/15 bg-cream/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-sm font-bold text-chocolate">
                <Rotate3d className="h-4 w-4 text-blush-deep" aria-hidden="true" />
                <span>360° Spin Frame Batch Uploader (12–36 sequential frames)</span>
              </p>
              <p className="text-xs text-chocolate-soft">
                {spinFrames.length >= 12
                  ? `${spinFrames.length} frames uploaded — Storefront unlocks full 360° turntable mode.`
                  : `${spinFrames.length}/12 minimum frames uploaded. Fewer than 12 renders multi-angle view.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-chocolate px-4 py-2 text-xs font-bold text-cream hover:bg-[#3a1d13]">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Batch Upload Frames</span>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => void handleSpinFiles(e.target.files)}
                />
              </label>
              {spinFrames.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    commitMediaList(taggedMedia, []);
                    setSpinPreviewIndex(0);
                  }}
                >
                  Clear All Frames
                </Button>
              )}
            </div>
          </div>

          {spinFrames.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]">
              {/* Interactive Scrub Preview */}
              <div className="space-y-2.5 rounded-[18px] border border-chocolate/10 bg-white p-3">
                <div className="relative aspect-square overflow-hidden rounded-[14px] bg-cream">
                  <Image
                    src={spinFrames[safeSpinIdx]!.url}
                    alt={`360 frame ${safeSpinIdx + 1}`}
                    fill
                    sizes="240px"
                    className="object-contain"
                  />
                </div>
                <Slider
                  id="admin-spin-scrub"
                  label="Turntable Scrub Preview"
                  valueDisplay={`${safeSpinIdx + 1}/${spinFrames.length}`}
                  min={0}
                  max={Math.max(0, spinFrames.length - 1)}
                  step={1}
                  value={safeSpinIdx}
                  onChange={(e) => setSpinPreviewIndex(Number(e.target.value))}
                />
              </div>

              {/* Ordered Frame Grid */}
              <div className="grid max-h-[340px] grid-cols-3 gap-2.5 overflow-y-auto sm:grid-cols-4 md:grid-cols-6">
                {spinFrames.map((frame, idx) => (
                  <div
                    key={frame.id}
                    className={`flex flex-col gap-1.5 rounded-[14px] border bg-white p-1.5 ${
                      idx === safeSpinIdx ? "border-chocolate shadow-xs" : "border-chocolate/10"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSpinPreviewIndex(idx)}
                      className="relative aspect-square overflow-hidden rounded-[10px] bg-cream cursor-pointer"
                    >
                      <Image
                        src={frame.url}
                        alt={`Frame ${idx + 1}`}
                        fill
                        sizes="96px"
                        className="object-cover"
                      />
                      <span className="absolute top-1 start-1 rounded-full bg-espresso/80 px-1.5 py-0.5 text-[10px] font-bold text-cream">
                        #{idx + 1}
                      </span>
                    </button>
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        aria-label={`Move frame ${idx + 1} left`}
                        disabled={idx === 0}
                        onClick={() => moveSpinFrame(idx, -1)}
                        className="rounded-full p-1 text-chocolate hover:bg-peach disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove frame ${idx + 1}`}
                        onClick={() =>
                          commitMediaList(
                            taggedMedia,
                            spinFrames.filter((_, i) => i !== idx),
                          )
                        }
                        className="rounded-full p-1 text-danger hover:bg-danger/10 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move frame ${idx + 1} right`}
                        disabled={idx === spinFrames.length - 1}
                        onClick={() => moveSpinFrame(idx, 1)}
                        className="rounded-full p-1 text-chocolate hover:bg-peach disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="rounded-[16px] bg-white p-6 text-center text-xs text-chocolate-soft">
              Upload 12–36 sequential angle frames (sorted automatically by filename) to enable interactive 360° drag spin on the storefront.
            </p>
          )}
        </div>
      )}

      {/* Visual Crop Region Modal */}
      <Modal
        open={Boolean(cropTarget)}
        onClose={() => setCropTarget(null)}
        title="Use Part of This Photo (Normalized Crop)"
      >
        {cropTarget && (
          <div className="space-y-4">
            {existingUrls.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {existingUrls.map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setCropTarget({ ...cropTarget, url: u })}
                    className={`relative h-12 w-12 overflow-hidden rounded-lg border-2 cursor-pointer ${
                      cropTarget.url === u ? "border-chocolate" : "border-transparent opacity-70"
                    }`}
                  >
                    <Image src={u} alt="Source option" fill sizes="48px" className="object-cover" />
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {/* Source image with live crop rectangle overlay */}
              <div dir="ltr" className="relative aspect-square overflow-hidden rounded-[16px] bg-peach">
                <Image
                  src={cropTarget.url}
                  alt="Crop source"
                  fill
                  sizes="240px"
                  className="object-contain"
                />
                <div
                  style={{
                    left: `${cropTarget.crop.x * 100}%`,
                    top: `${cropTarget.crop.y * 100}%`,
                    width: `${cropTarget.crop.w * 100}%`,
                    height: `${cropTarget.crop.h * 100}%`,
                  }}
                  className="pointer-events-none absolute border-2 border-blush-deep bg-blush/20"
                />
              </div>

              {/* Resulting cropped preview */}
              <div className="aspect-square overflow-hidden rounded-[16px] border border-chocolate/15 bg-white">
                <CroppedImage
                  entry={{ url: cropTarget.url, crop: cropTarget.crop }}
                  alt="Cropped preview"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Slider
                id="crop-x"
                label="Left (X)"
                valueDisplay={`${Math.round(cropTarget.crop.x * 100)}%`}
                min={0}
                max={0.9}
                step={0.01}
                value={cropTarget.crop.x}
                onChange={(e) =>
                  setCropTarget({
                    ...cropTarget,
                    crop: { ...cropTarget.crop, x: Number(e.target.value) },
                  })
                }
              />
              <Slider
                id="crop-y"
                label="Top (Y)"
                valueDisplay={`${Math.round(cropTarget.crop.y * 100)}%`}
                min={0}
                max={0.9}
                step={0.01}
                value={cropTarget.crop.y}
                onChange={(e) =>
                  setCropTarget({
                    ...cropTarget,
                    crop: { ...cropTarget.crop, y: Number(e.target.value) },
                  })
                }
              />
              <Slider
                id="crop-w"
                label="Width (W)"
                valueDisplay={`${Math.round(cropTarget.crop.w * 100)}%`}
                min={0.1}
                max={1}
                step={0.01}
                value={cropTarget.crop.w}
                onChange={(e) =>
                  setCropTarget({
                    ...cropTarget,
                    crop: { ...cropTarget.crop, w: Number(e.target.value) },
                  })
                }
              />
              <Slider
                id="crop-h"
                label="Height (H)"
                valueDisplay={`${Math.round(cropTarget.crop.h * 100)}%`}
                min={0.1}
                max={1}
                step={0.01}
                value={cropTarget.crop.h}
                onChange={(e) =>
                  setCropTarget({
                    ...cropTarget,
                    crop: { ...cropTarget.crop, h: Number(e.target.value) },
                  })
                }
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setCropTarget(null)} disabled={savingCrop}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={() => void saveCrop()} loading={savingCrop}>
                Apply &amp; Generate WebP
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
