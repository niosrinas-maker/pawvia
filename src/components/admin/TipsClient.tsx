"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import imageCompression from "browser-image-compression";
import { Plus, Trash2, Upload } from "lucide-react";
import { petTipFormSchema } from "@/lib/admin/schemas";
import { validateImageUpload } from "@/lib/admin/upload-validation";
import type { PetTipRow } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormFields";
import { useToast } from "@/components/ui/Toast";

export function TipsClient({ initialTips }: { initialTips: PetTipRow[] }) {
  const { toast } = useToast();
  const [tips, setTips] = useState<PetTipRow[]>(initialTips);

  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [titleEn, setTitleEn] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [bodyEn, setBodyEn] = useState("");
  const [bodyAr, setBodyAr] = useState("");
  const [ctaLabelEn, setCtaLabelEn] = useState("Learn More");
  const [ctaLabelAr, setCtaLabelAr] = useState("اعرف المزيد");
  const [ctaHref, setCtaHref] = useState("/care-corner");
  const [imageUrl, setImageUrl] = useState("");
  const [sortOrder, setSortOrder] = useState("10");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setEditId(undefined);
    setTitleEn("");
    setTitleAr("");
    setBodyEn("");
    setBodyAr("");
    setCtaLabelEn("Learn More");
    setCtaLabelAr("اعرف المزيد");
    setCtaHref("/care-corner");
    setImageUrl("");
    setSortOrder("10");
  };

  const loadForEdit = (tip: PetTipRow) => {
    setEditId(tip.id);
    setTitleEn(tip.title_en);
    setTitleAr(tip.title_ar);
    setBodyEn(tip.body_en);
    setBodyAr(tip.body_ar);
    setCtaLabelEn(tip.cta_label_en);
    setCtaLabelAr(tip.cta_label_ar);
    setCtaHref(tip.cta_href);
    setImageUrl(tip.image_url ?? "");
    setSortOrder(String(tip.sort_order));
  };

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
      fd.append("file", new File([compressed], "tip.webp", { type: "image/webp" }));
      fd.append("kind", "tip-image");
      fd.append("slot", "tip");

      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        toast(data.error ?? "Upload failed", "error");
        return;
      }
      setImageUrl(data.url);
      toast("Tip photo uploaded");
    } catch {
      toast("Network error uploading image", "error");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = petTipFormSchema.safeParse({
      ...(editId ? { id: editId } : {}),
      title_en: titleEn,
      title_ar: titleAr,
      body_en: bodyEn,
      body_ar: bodyAr,
      image_url: imageUrl.trim() || null,
      cta_label_en: ctaLabelEn,
      cta_label_ar: ctaLabelAr,
      cta_href: ctaHref,
      sort_order: Number.parseInt(sortOrder, 10) || 0,
      is_active: true,
    });

    if (!parsed.success) {
      toast(parsed.error.issues[0]?.message ?? "Check tip fields", "error");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/tips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await res.json()) as { tip?: PetTipRow; error?: string };
      if (!res.ok || !data.tip) {
        toast(data.error ?? "Failed to save tip", "error");
        return;
      }
      setTips((prev) => {
        const exists = prev.some((t) => t.id === data.tip!.id);
        const list = exists
          ? prev.map((t) => (t.id === data.tip!.id ? data.tip! : t))
          : [...prev, data.tip!];
        return [...list].sort((a, b) => a.sort_order - b.sort_order);
      });
      resetForm();
      toast("Pet tip saved!");
    } catch {
      toast("Network error saving tip", "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (tip: PetTipRow) => {
    const next = !tip.is_active;
    const res = await fetch("/api/admin/tips", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: tip.id, is_active: next }),
    });
    if (res.ok) {
      setTips((prev) => prev.map((t) => (t.id === tip.id ? { ...t, is_active: next } : t)));
      toast(next ? "Tip enabled" : "Tip hidden");
    }
  };

  const deleteTip = async (id: string) => {
    const res = await fetch(`/api/admin/tips?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      setTips((prev) => prev.filter((t) => t.id !== id));
      toast("Tip deleted");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-chocolate">
          &quot;Did You Know?&quot; Pet Tips Slider
        </h1>
        <p className="text-sm text-chocolate-soft">
          Manage short bilingual comfort &amp; care cards shown in the home page tips carousel.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-chocolate">
            {editId ? "Edit Tip" : "Add Pet Tip"}
          </h2>
          {editId && (
            <Button type="button" variant="ghost" size="sm" onClick={resetForm}>
              Cancel Edit
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input
            id="tip-title-en"
            label="English Title *"
            value={titleEn}
            onChange={(e) => setTitleEn(e.target.value)}
          />
          <Input
            id="tip-title-ar"
            label="Arabic Title *"
            dir="rtl"
            value={titleAr}
            onChange={(e) => setTitleAr(e.target.value)}
          />
          <Textarea
            id="tip-body-en"
            label="English Tip Copy *"
            rows={2}
            value={bodyEn}
            onChange={(e) => setBodyEn(e.target.value)}
          />
          <Textarea
            id="tip-body-ar"
            label="Arabic Tip Copy *"
            dir="rtl"
            rows={2}
            value={bodyAr}
            onChange={(e) => setBodyAr(e.target.value)}
          />
          <Input
            id="tip-cta-en"
            label="CTA Label (EN)"
            value={ctaLabelEn}
            onChange={(e) => setCtaLabelEn(e.target.value)}
          />
          <Input
            id="tip-cta-ar"
            label="CTA Label (AR)"
            dir="rtl"
            value={ctaLabelAr}
            onChange={(e) => setCtaLabelAr(e.target.value)}
          />
          <Input
            id="tip-href"
            label="CTA Destination Link"
            value={ctaHref}
            onChange={(e) => setCtaHref(e.target.value)}
          />
          <div className="flex items-end gap-3">
            <Input
              id="tip-sort"
              type="number"
              min="0"
              label="Sort Order"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
            />
            <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-peach px-4 text-xs font-bold text-chocolate hover:bg-blush/40">
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{uploading ? "Uploading..." : imageUrl ? "Replace Photo" : "Upload Photo"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => void handleImageUpload(e.target.files?.[0])}
              />
            </label>
          </div>
        </div>

        <Button type="submit" variant="primary" loading={saving}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{editId ? "Update Tip" : "Save Tip"}</span>
        </Button>
      </form>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {tips.map((tip) => (
          <div
            key={tip.id}
            className="flex flex-col justify-between gap-3 rounded-[22px] border border-chocolate/10 bg-white p-4 shadow-paw-soft"
          >
            <div className="flex items-start gap-3">
              {tip.image_url ? (
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[12px] bg-peach/40">
                  <Image src={tip.image_url} alt={tip.title_en} fill sizes="64px" className="object-cover" />
                </div>
              ) : null}
              <div className="min-w-0 flex-1">
                <Badge variant={tip.is_active ? "success" : "low_stock"}>
                  {tip.is_active ? "Active" : "Hidden"}
                </Badge>
                <p className="mt-1 font-display text-base font-bold text-chocolate">{tip.title_en}</p>
                <p className="text-xs text-chocolate-soft line-clamp-2">{tip.body_en}</p>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-chocolate/10 pt-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => loadForEdit(tip)}>
                  Edit
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void toggleActive(tip)}>
                  {tip.is_active ? "Hide" : "Show"}
                </Button>
              </div>
              <button
                type="button"
                aria-label={`Delete ${tip.title_en}`}
                onClick={() => void deleteTip(tip.id)}
                className="rounded-full p-2 text-danger hover:bg-danger/10 cursor-pointer"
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
