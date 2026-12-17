"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import imageCompression from "browser-image-compression";
import { Plus, Trash2, Upload } from "lucide-react";
import { collectionFormSchema, slugifyProductName } from "@/lib/admin/schemas";
import { validateImageUpload } from "@/lib/admin/upload-validation";
import type { BentoSize, CollectionRow, PetType, ProductCategory } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormFields";
import { useToast } from "@/components/ui/Toast";

export function CollectionsClient({ initialCollections }: { initialCollections: CollectionRow[] }) {
  const { toast } = useToast();
  const [collections, setCollections] = useState<CollectionRow[]>(initialCollections);

  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [slug, setSlug] = useState("");
  const [titleEn, setTitleEn] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [hookEn, setHookEn] = useState("");
  const [hookAr, setHookAr] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [href, setHref] = useState("");
  const [bentoSize, setBentoSize] = useState<BentoSize>("small");
  const [sortOrder, setSortOrder] = useState("10");
  const [filterCategory, setFilterCategory] = useState<string>("");
  const [filterPet, setFilterPet] = useState<string>("");
  const [filterTag, setFilterTag] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setEditId(undefined);
    setSlug("");
    setTitleEn("");
    setTitleAr("");
    setHookEn("");
    setHookAr("");
    setImageUrl("");
    setHref("");
    setBentoSize("small");
    setSortOrder("10");
    setFilterCategory("");
    setFilterPet("");
    setFilterTag("");
  };

  const loadForEdit = (c: CollectionRow) => {
    setEditId(c.id);
    setSlug(c.slug);
    setTitleEn(c.title_en);
    setTitleAr(c.title_ar);
    setHookEn(c.hook_en);
    setHookAr(c.hook_ar);
    setImageUrl(c.image_url ?? "");
    setHref(c.href ?? "");
    setBentoSize(c.bento_size);
    setSortOrder(String(c.sort_order));
    setFilterCategory(c.filter?.category ?? "");
    setFilterPet(c.filter?.pet_type ?? "");
    setFilterTag(c.filter?.tag ?? "");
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
      fd.append("file", new File([compressed], "collection.webp", { type: "image/webp" }));
      fd.append("kind", "collection-image");
      fd.append("slot", slug || "cover");

      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        toast(data.error ?? "Upload failed", "error");
        return;
      }
      setImageUrl(data.url);
      toast("Collection cover uploaded");
    } catch {
      toast("Network error uploading cover image", "error");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const filterObj: { category?: ProductCategory; pet_type?: PetType; tag?: string } = {};
    if (filterCategory) filterObj.category = filterCategory as ProductCategory;
    if (filterPet) filterObj.pet_type = filterPet as PetType;
    if (filterTag.trim()) filterObj.tag = filterTag.trim();

    const parsed = collectionFormSchema.safeParse({
      ...(editId ? { id: editId } : {}),
      slug,
      title_en: titleEn,
      title_ar: titleAr,
      hook_en: hookEn,
      hook_ar: hookAr,
      image_url: imageUrl.trim() || null,
      filter: filterObj,
      href: href.trim() || null,
      bento_size: bentoSize,
      sort_order: Number.parseInt(sortOrder, 10) || 0,
      is_active: true,
    });

    if (!parsed.success) {
      toast(parsed.error.issues[0]?.message ?? "Check collection fields", "error");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await res.json()) as { collection?: CollectionRow; error?: string };
      if (!res.ok || !data.collection) {
        toast(data.error ?? "Failed to save collection", "error");
        return;
      }
      setCollections((prev) => {
        const exists = prev.some((c) => c.id === data.collection!.id);
        const list = exists
          ? prev.map((c) => (c.id === data.collection!.id ? data.collection! : c))
          : [...prev, data.collection!];
        return [...list].sort((a, b) => a.sort_order - b.sort_order);
      });
      resetForm();
      toast("Collection saved!");
    } catch {
      toast("Network error saving collection", "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (col: CollectionRow) => {
    const next = !col.is_active;
    const res = await fetch("/api/admin/collections", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: col.id, is_active: next }),
    });
    if (res.ok) {
      setCollections((prev) => prev.map((c) => (c.id === col.id ? { ...c, is_active: next } : c)));
      toast(next ? "Collection enabled" : "Collection hidden");
    }
  };

  const deleteCollection = async (id: string) => {
    const res = await fetch(`/api/admin/collections?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setCollections((prev) => prev.filter((c) => c.id !== id));
      toast("Collection removed");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-chocolate">
          Collections &amp; Home Bento Grid
        </h1>
        <p className="text-sm text-chocolate-soft">
          Manage bilingual Bento tiles, cover photography, and collection landing pages.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-chocolate">
            {editId ? "Edit Collection" : "Add / Update Collection"}
          </h2>
          {editId && (
            <Button type="button" variant="ghost" size="sm" onClick={resetForm}>
              Cancel Edit
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            id="col-title-en"
            label="English Title *"
            value={titleEn}
            onChange={(e) => {
              const val = e.target.value;
              setTitleEn(val);
              if (!editId) setSlug(slugifyProductName(val));
            }}
          />
          <Input
            id="col-title-ar"
            label="Arabic Title *"
            dir="rtl"
            value={titleAr}
            onChange={(e) => setTitleAr(e.target.value)}
          />
          <Input
            id="col-slug"
            label="Slug *"
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
          />
          <Input
            id="col-hook-en"
            label="Benefit Hook (EN)"
            value={hookEn}
            onChange={(e) => setHookEn(e.target.value)}
          />
          <Input
            id="col-hook-ar"
            label="Benefit Hook (AR)"
            dir="rtl"
            value={hookAr}
            onChange={(e) => setHookAr(e.target.value)}
          />
          <Select
            id="col-bento"
            label="Bento Tile Size"
            value={bentoSize}
            onChange={(e) => setBentoSize(e.target.value as BentoSize)}
          >
            <option value="hero">Hero (2×2)</option>
            <option value="tall">Tall (1×2)</option>
            <option value="wide">Wide (2×1)</option>
            <option value="small">Small (1×1)</option>
          </Select>

          <Select
            id="col-filter-cat"
            label="Filter: Category (optional)"
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
          >
            <option value="">Any category</option>
            <option value="clothing">Clothing</option>
            <option value="collars_leashes">Collars &amp; Leashes</option>
            <option value="toys">Toys</option>
            <option value="bowls_feeders">Bowls &amp; Feeders</option>
            <option value="beds_grooming">Beds &amp; Grooming</option>
            <option value="accessories">Accessories</option>
          </Select>

          <Select
            id="col-filter-pet"
            label="Filter: Pet Type (optional)"
            value={filterPet}
            onChange={(e) => setFilterPet(e.target.value)}
          >
            <option value="">Any pet</option>
            <option value="dog">Dogs</option>
            <option value="cat">Cats</option>
            <option value="bird">Birds</option>
            <option value="small_pet">Small Pets</option>
          </Select>

          <Input
            id="col-filter-tag"
            label="Filter: Product Tag (optional)"
            placeholder="e.g. winter"
            value={filterTag}
            onChange={(e) => setFilterTag(e.target.value)}
          />

          <Input
            id="col-href"
            label="Override Link (optional)"
            placeholder="Blank = /collections/{slug}"
            value={href}
            onChange={(e) => setHref(e.target.value)}
          />
          <Input
            id="col-sort"
            type="number"
            min="0"
            label="Sort Order"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
          />
          <div className="flex items-end gap-2">
            <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-peach px-4 text-xs font-bold text-chocolate hover:bg-blush/40">
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{uploading ? "Uploading..." : imageUrl ? "Replace Cover" : "Upload Cover"}</span>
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
          <span>{editId ? "Update Collection" : "Save Collection"}</span>
        </Button>
      </form>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {collections.map((c) => (
          <div
            key={c.id}
            className="flex flex-col justify-between gap-3 rounded-[22px] border border-chocolate/10 bg-white p-4 shadow-paw-soft"
          >
            <div className="flex items-start gap-3">
              {c.image_url ? (
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[12px] bg-peach/40">
                  <Image src={c.image_url} alt={c.title_en} fill sizes="64px" className="object-cover" />
                </div>
              ) : null}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <Badge variant="neutral">{c.bento_size}</Badge>
                  <Badge variant={c.is_active ? "success" : "low_stock"}>
                    {c.is_active ? "Active" : "Hidden"}
                  </Badge>
                </div>
                <p className="mt-1 font-display text-base font-bold text-chocolate">{c.title_en}</p>
                <p className="text-xs text-chocolate-soft">{c.hook_en}</p>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-chocolate/10 pt-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => loadForEdit(c)}>
                  Edit
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void toggleActive(c)}>
                  {c.is_active ? "Hide" : "Show"}
                </Button>
              </div>
              <button
                type="button"
                aria-label={`Delete ${c.title_en}`}
                onClick={() => void deleteCollection(c.id)}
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
