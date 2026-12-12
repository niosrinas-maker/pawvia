"use client";

import Image from "next/image";
import { useState, type DragEvent } from "react";
import imageCompression from "browser-image-compression";
import { ArrowLeft, ArrowRight, Crop, ImagePlus, Trash2, Upload } from "lucide-react";
import { generateCroppedWebpFile } from "@/lib/admin/crop-webp";
import { validateImageUpload } from "@/lib/admin/upload-validation";
import { resolveImageCrop, resolveImageUrl } from "@/lib/images";
import type { ImageCrop, ImageEntry, ProductCategory, ProductImages } from "@/types/db";
import { Button } from "@/components/ui/Button";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { Modal } from "@/components/ui/Overlay";
import { Slider } from "@/components/ui/Slider";
import { useToast } from "@/components/ui/Toast";

type SingleSlot = "main" | "front" | "side" | "back";

interface MultiAngleUploaderProps {
  productId: string;
  category: ProductCategory;
  images: ProductImages;
  onChange: (next: ProductImages) => void;
}

const SINGLE_SLOTS: Array<{ key: SingleSlot; label: string; required?: boolean }> = [
  { key: "main", label: "Main Studio Image", required: true },
  { key: "front", label: "Front View" },
  { key: "side", label: "Side View" },
  { key: "back", label: "Back View" },
];

export function MultiAngleUploader({
  productId,
  images,
  onChange,
}: MultiAngleUploaderProps) {
  const { toast } = useToast();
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

  const uploadCompressedWebpFile = async (webpFile: File, slotName: string): Promise<string | null> => {
    const fd = new FormData();
    fd.append("file", webpFile);
    fd.append("kind", "product-image");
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

  const compressAndUpload = async (file: File, slotName: string): Promise<string | null> => {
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
      return await uploadCompressedWebpFile(webpFile, slotName);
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

  const existingUrls = Array.from(
    new Set(
      [images.main, images.front, images.side, images.back, ...(images.lifestyle ?? [])]
        .filter((e) => !isPlaceholderImageEntry(e))
        .map((e) => resolveImageUrl(e)),
    ),
  );

  return (
    <div className="space-y-6">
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
