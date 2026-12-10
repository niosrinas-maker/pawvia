"use client";

import { useState, type FormEvent } from "react";
import imageCompression from "browser-image-compression";
import { Plus, Trash2, Upload } from "lucide-react";
import { slugifyProductName } from "@/lib/admin/schemas";
import { validateImageUpload } from "@/lib/admin/upload-validation";
import { renderSafeMarkdown } from "@/lib/markdown";
import type { CareArticleRow } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormFields";
import { useToast } from "@/components/ui/Toast";

export function CareAdminClient({ initialArticles }: { initialArticles: CareArticleRow[] }) {
  const { toast } = useToast();
  const [articles, setArticles] = useState(initialArticles);

  const [titleEn, setTitleEn] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [slug, setSlug] = useState("");
  const [excerptEn, setExcerptEn] = useState("");
  const [excerptAr, setExcerptAr] = useState("");
  const [bodyEn, setBodyEn] = useState("## Heading\n\nWrite helpful Kuwait pet care tips here.");
  const [bodyAr, setBodyAr] = useState("## عنوان\n\nاكتب نصائح العناية بالحيوانات الأليفة هنا.");
  const [coverUrl, setCoverUrl] = useState("");
  const [tagsText, setTagsText] = useState("kuwait, care");
  const [published, setPublished] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleCoverUpload = async (file: File | undefined) => {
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
      fd.append("file", new File([compressed], "care.webp", { type: "image/webp" }));
      fd.append("kind", "banner-image");
      fd.append("slot", "care");

      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        toast(data.error ?? "Upload failed", "error");
        return;
      }
      setCoverUrl(data.url);
      toast("Cover image uploaded");
    } catch {
      toast("Network error uploading cover image", "error");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/care", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: slug || slugifyProductName(titleEn),
          title_en: titleEn,
          title_ar: titleAr,
          excerpt_en: excerptEn,
          excerpt_ar: excerptAr,
          body_en: bodyEn,
          body_ar: bodyAr,
          cover_url: coverUrl.trim() || null,
          tags: tagsText
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          published,
        }),
      });
      const data = (await res.json()) as { article?: CareArticleRow; error?: string };
      if (!res.ok || !data.article) {
        toast(data.error ?? "Failed to save article", "error");
        return;
      }
      setArticles((prev) => [data.article!, ...prev]);
      setTitleEn("");
      setTitleAr("");
      setSlug("");
      toast("Care article saved!");
    } catch {
      toast("Network error saving care article", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/care?id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        toast("Failed to delete article", "error");
        return;
      }
      setArticles((prev) => prev.filter((a) => a.id !== id));
      toast("Article deleted");
    } catch {
      toast("Network error deleting article", "error");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-chocolate">Care Corner Editor</h1>
        <p className="text-sm text-chocolate-soft">
          Publish bilingual guides with sanitized markdown and cover photos.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input
            id="care-title-en"
            required
            label="English Title *"
            value={titleEn}
            onChange={(e) => {
              setTitleEn(e.target.value);
              if (!slug) setSlug(slugifyProductName(e.target.value));
            }}
          />
          <Input
            id="care-title-ar"
            required
            dir="rtl"
            label="Arabic Title *"
            value={titleAr}
            onChange={(e) => setTitleAr(e.target.value)}
          />
          <Input
            id="care-slug"
            required
            label="Slug *"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
          <Input
            id="care-tags"
            label="Tags (comma-separated)"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
          />
          <Input
            id="care-exc-en"
            label="English Excerpt"
            value={excerptEn}
            onChange={(e) => setExcerptEn(e.target.value)}
          />
          <Input
            id="care-exc-ar"
            dir="rtl"
            label="Arabic Excerpt"
            value={excerptAr}
            onChange={(e) => setExcerptAr(e.target.value)}
          />
          <Textarea
            id="care-body-en"
            rows={5}
            label="English Markdown *"
            value={bodyEn}
            onChange={(e) => setBodyEn(e.target.value)}
          />
          <Textarea
            id="care-body-ar"
            rows={5}
            dir="rtl"
            label="Arabic Markdown *"
            value={bodyAr}
            onChange={(e) => setBodyAr(e.target.value)}
          />
        </div>

        <div className="rounded-[18px] bg-cream p-4">
          <p className="mb-2 text-xs font-bold uppercase text-chocolate-soft">
            Live Sanitized Markdown Preview (EN)
          </p>
          {renderSafeMarkdown(bodyEn)}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-peach px-4 py-2 text-xs font-bold text-chocolate">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{uploading ? "Uploading..." : coverUrl ? "Cover Ready" : "Upload Cover"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => void handleCoverUpload(e.target.files?.[0])}
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-chocolate">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="h-4 w-4 accent-chocolate"
              />
              <span>Publish immediately</span>
            </label>
          </div>

          <Button type="submit" variant="primary" loading={saving}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Save Article</span>
          </Button>
        </div>
      </form>

      <div className="space-y-3">
        {articles.map((art) => (
          <div
            key={art.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-chocolate/10 bg-white p-4 shadow-paw-soft"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-bold text-chocolate">
                  {art.title_en}
                </span>
                <Badge variant={art.published ? "success" : "neutral"}>
                  {art.published ? "Published" : "Draft"}
                </Badge>
              </div>
              <p className="text-xs text-chocolate-soft">/care-corner/{art.slug}</p>
            </div>
            <button
              type="button"
              aria-label={`Delete ${art.title_en}`}
              onClick={() => void handleDelete(art.id)}
              className="rounded-full p-2 text-danger hover:bg-danger/10 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
