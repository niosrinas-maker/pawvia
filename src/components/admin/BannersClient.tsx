"use client";

import { useState, type FormEvent } from "react";
import imageCompression from "browser-image-compression";
import { Plus, Trash2, Upload } from "lucide-react";
import { bannerFormSchema } from "@/lib/admin/schemas";
import { validateImageUpload } from "@/lib/admin/upload-validation";
import type { BannerPlacement, BannerRow } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormFields";
import { useToast } from "@/components/ui/Toast";

export function BannersClient({ initialBanners }: { initialBanners: BannerRow[] }) {
  const { toast } = useToast();
  const [banners, setBanners] = useState<BannerRow[]>(initialBanners);

  const [titleEn, setTitleEn] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [subtitleEn, setSubtitleEn] = useState("");
  const [subtitleAr, setSubtitleAr] = useState("");
  const [ctaHref, setCtaHref] = useState("/shop/clothing");
  const [placement, setPlacement] = useState<BannerPlacement>("campaign");
  const [imageUrl, setImageUrl] = useState<string>("");
  const [sortOrder, setSortOrder] = useState("0");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    const check = validateImageUpload({ name: file.name, type: file.type, size: file.size }, "raw");
    if (!check.ok) {
      toast(check.error, "error");
      return;
    }

    setUploading(true);
    try {
      const compressed = await imageCompression(file, {
        maxWidthOrHeight: 1600,
        maxSizeMB: 1.5,
        fileType: "image/webp",
        initialQuality: 0.85,
        useWebWorker: true,
      });
      const fd = new FormData();
      fd.append("file", new File([compressed], "banner.webp", { type: "image/webp" }));
      fd.append("kind", "banner-image");
      fd.append("slot", placement);

      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        toast(data.error ?? "Banner upload failed", "error");
        return;
      }
      setImageUrl(data.url);
      toast("Banner image uploaded");
    } catch {
      toast("Network error uploading banner image", "error");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = bannerFormSchema.safeParse({
      title_en: titleEn,
      title_ar: titleAr,
      subtitle_en: subtitleEn,
      subtitle_ar: subtitleAr,
      image_url: imageUrl.trim() || null,
      cta_href: ctaHref,
      placement,
      sort_order: Number.parseInt(sortOrder, 10) || 0,
      starts_at: startsAt ? new Date(startsAt).toISOString() : null,
      ends_at: endsAt ? new Date(endsAt).toISOString() : null,
      is_active: true,
    });

    if (!parsed.success) {
      toast(parsed.error.issues[0]?.message ?? "Invalid banner fields", "error");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/banners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await res.json()) as { banner?: BannerRow; error?: string };
      if (!res.ok || !data.banner) {
        toast(data.error ?? "Failed to save banner", "error");
        return;
      }
      setBanners((prev) => [data.banner!, ...prev]);
      setTitleEn("");
      setTitleAr("");
      setSubtitleEn("");
      setSubtitleAr("");
      setImageUrl("");
      toast("Banner published!");
    } catch {
      toast("Network error saving banner", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (banner: BannerRow) => {
    const next = !banner.is_active;
    try {
      const res = await fetch("/api/admin/banners", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: banner.id, is_active: next }),
      });
      if (!res.ok) {
        toast("Failed to update banner", "error");
        return;
      }
      setBanners((prev) =>
        prev.map((b) => (b.id === banner.id ? { ...b, is_active: next } : b)),
      );
      toast(`Banner ${next ? "activated" : "paused"}`);
    } catch {
      toast("Network error updating banner", "error");
    }
  };

  const handleDelete = async (banner: BannerRow) => {
    try {
      const res = await fetch(`/api/admin/banners?id=${banner.id}`, { method: "DELETE" });
      if (!res.ok) {
        toast("Failed to delete banner", "error");
        return;
      }
      setBanners((prev) => prev.filter((b) => b.id !== banner.id));
      toast("Banner removed");
    } catch {
      toast("Network error deleting banner", "error");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-chocolate">Banners & Offers</h1>
        <p className="text-sm text-chocolate-soft">
          Customize the storefront announcement bar and seasonal campaign banners.
        </p>
      </div>

      {/* Live Preview Strip */}
      <div className="rounded-[24px] bg-chocolate p-5 text-cream shadow-paw-card">
        <p className="text-[11px] font-bold uppercase tracking-wider text-blush">
          Live Preview ({placement})
        </p>
        <p className="mt-1 font-display text-xl font-bold">
          {titleEn || "Cozy Winter Knitwear Edit — Delivered Across Kuwait"}
        </p>
        {(subtitleEn || titleAr) && (
          <p className="mt-1 text-xs text-cream/80">
            {subtitleEn || "Soft breathable knits for dogs and cats."}
          </p>
        )}
      </div>

      {/* Create Banner Form */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft"
      >
        <h2 className="font-display text-lg font-bold text-chocolate">New Banner</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            id="bn-title-en"
            label="English Title *"
            value={titleEn}
            onChange={(e) => setTitleEn(e.target.value)}
          />
          <Input
            id="bn-title-ar"
            label="Arabic Title *"
            dir="rtl"
            value={titleAr}
            onChange={(e) => setTitleAr(e.target.value)}
          />
          <Input
            id="bn-sub-en"
            label="English Subtitle"
            value={subtitleEn}
            onChange={(e) => setSubtitleEn(e.target.value)}
          />
          <Input
            id="bn-sub-ar"
            label="Arabic Subtitle"
            dir="rtl"
            value={subtitleAr}
            onChange={(e) => setSubtitleAr(e.target.value)}
          />
          <Select
            id="bn-place"
            label="Placement"
            value={placement}
            onChange={(e) => setPlacement(e.target.value as BannerPlacement)}
          >
            <option value="announcement">Announcement Bar</option>
            <option value="hero_strip">Hero Strip</option>
            <option value="campaign">Campaign Banner</option>
          </Select>
          <Input
            id="bn-href"
            label="CTA Link *"
            value={ctaHref}
            onChange={(e) => setCtaHref(e.target.value)}
          />
          <Input
            id="bn-order"
            type="number"
            min="0"
            label="Sort Order"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
          />
          <div className="flex flex-col justify-end gap-2">
            <label className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-peach px-4 text-xs font-bold text-chocolate hover:bg-blush/50">
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{uploading ? "Uploading..." : "Upload Banner Image"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => void handleImageUpload(e.target.files?.[0])}
              />
            </label>
          </div>
          <Input
            id="bn-start"
            type="datetime-local"
            label="Starts At (optional)"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />
          <Input
            id="bn-end"
            type="datetime-local"
            label="Ends At (optional)"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </div>

        <Button type="submit" variant="primary" loading={saving}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Save Banner</span>
        </Button>
      </form>

      {/* Existing Banners */}
      <div className="space-y-3">
        {banners.map((b) => (
          <div
            key={b.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-chocolate/10 bg-white p-4 shadow-paw-soft"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-base font-bold text-chocolate">
                  {b.title_en}
                </span>
                <Badge variant="neutral">{b.placement}</Badge>
                <Badge variant={b.is_active ? "success" : "neutral"}>
                  {b.is_active ? "Active" : "Paused"}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-chocolate-soft">
                {b.title_ar} · Link: {b.cta_href}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggle(b)}
                className="rounded-full bg-peach px-3.5 py-1.5 text-xs font-bold text-chocolate cursor-pointer"
              >
                {b.is_active ? "Pause" : "Activate"}
              </button>
              <button
                type="button"
                aria-label={`Delete banner ${b.title_en}`}
                onClick={() => void handleDelete(b)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-danger/10 text-danger cursor-pointer"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
