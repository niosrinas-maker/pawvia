"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Download, Edit, FileSpreadsheet, History, ImagePlus, Plus, Search, Trash2 } from "lucide-react";
import { summarizeAdminProductCounts } from "@/lib/admin/product-counts";
import { formatKWD } from "@/lib/format/currency";
import type { ProductCategory, ProductWithVariants } from "@/types/db";
import { BulkCsvImportModal } from "@/components/admin/BulkCsvImportModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { Modal } from "@/components/ui/Overlay";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";
import { useToast } from "@/components/ui/Toast";

export type ProductsStatusFilter = "all" | "drafts" | "active";

export function ProductsListClient({
  initialProducts,
  initialStatusFilter = "all",
}: {
  initialProducts: ProductWithVariants[];
  initialStatusFilter?: ProductsStatusFilter;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [products, setProducts] = useState(initialProducts);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<ProductsStatusFilter>(initialStatusFilter);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductWithVariants | null>(null);
  const [deletingDraft, setDeletingDraft] = useState(false);

  const counts = summarizeAdminProductCounts(products);
  const draftCount = counts.drafts;

  const filtered = products.filter((p) => {
    if (statusFilter === "drafts" && p.is_active) {
      return false;
    }
    if (statusFilter === "active" && !p.is_active) {
      return false;
    }
    if (categoryFilter !== "all" && p.category !== (categoryFilter as ProductCategory)) {
      return false;
    }
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      p.name_en.toLowerCase().includes(q) ||
      p.name_ar.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q)
    );
  });

  const refreshProducts = async () => {
    try {
      const res = await fetch("/api/admin/products");
      if (res.ok) {
        const data = (await res.json()) as { products?: ProductWithVariants[] };
        if (data.products) setProducts(data.products);
      }
    } catch {
      // fallback to Next router refresh
    }
    router.refresh();
  };

  const handleToggleActive = async (product: ProductWithVariants) => {
    const nextActive = !product.is_active;
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (!res.ok) {
        toast("Failed to update status", "error");
        return;
      }
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, is_active: nextActive } : p)),
      );
      toast(`${product.name_en} is now ${nextActive ? "active" : "hidden"}`);
    } catch {
      toast("Network error updating product status", "error");
    }
  };

  const handleDuplicate = async (product: ProductWithVariants) => {
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "duplicate" }),
      });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) {
        toast(data.error ?? "Failed to duplicate", "error");
        return;
      }
      toast("Product duplicated as draft");
      router.push(`/admin/products/${data.id}`);
      router.refresh();
    } catch {
      toast("Network error duplicating product", "error");
    }
  };

  const handleSoftDelete = async () => {
    if (!deleteTarget || !deleteTarget.is_active) return;
    try {
      const res = await fetch(`/api/admin/products/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        toast(data.error ?? "Failed to archive product", "error");
        return;
      }
      setProducts((prev) =>
        prev.map((p) => (p.id === deleteTarget.id ? { ...p, is_active: false } : p)),
      );
      toast(`${deleteTarget.name_en} deactivated (soft-deleted)`);
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast("Network error archiving product", "error");
    }
  };

  const handlePermanentDeleteDraft = async () => {
    if (!deleteTarget || deleteTarget.is_active) return;
    setDeletingDraft(true);
    try {
      const res = await fetch(`/api/admin/products/${deleteTarget.id}?permanent=true`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast(data.error ?? "Failed to delete draft product", "error");
        return;
      }
      setProducts((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      toast(`${deleteTarget.name_en} permanently deleted`);
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast("Network error deleting draft product", "error");
    } finally {
      setDeletingDraft(false);
    }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-chocolate">Products</h1>
          <p className="text-sm text-chocolate-soft">
            Manage catalog items, stock variants, multi-angle crops, and 3D presets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/api/admin/products/export"
            download
            data-testid="export-catalog-btn"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-chocolate/15 bg-white px-4 text-sm font-bold text-chocolate hover:bg-peach/60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export Catalog</span>
          </a>
          <Link
            href="/admin/products/imports"
            data-testid="open-import-history-link"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-chocolate/15 bg-white px-4 text-sm font-bold text-chocolate hover:bg-peach/60"
          >
            <History className="h-4 w-4" aria-hidden="true" />
            <span>Import History</span>
          </Link>
          <Link
            href="/admin/products/photos"
            data-testid="open-bulk-photos-link"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-chocolate/15 bg-white px-4 text-sm font-bold text-chocolate hover:bg-peach/60"
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            <span>Bulk Photo Import</span>
          </Link>
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => setBulkOpen(true)}
            data-testid="open-bulk-csv-btn"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            <span>Bulk CSV Import</span>
          </Button>
          <Link
            href="/admin/products/new"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-chocolate px-5 text-sm font-bold text-cream shadow-paw-soft hover:bg-[#3a1d13]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Product</span>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-[20px] border border-chocolate/10 bg-white p-4 shadow-paw-soft">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-chocolate-soft"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name or SKU..."
              className="w-full rounded-full border border-chocolate/15 bg-cream py-2 ps-10 pe-4 text-sm text-chocolate focus:border-blush-deep focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-full border border-chocolate/15 bg-cream px-4 py-2 text-sm font-semibold text-chocolate"
          >
            <option value="all">All Categories</option>
            <option value="clothing">Clothing</option>
            <option value="collars_leashes">Collars & Leashes</option>
            <option value="toys">Toys</option>
            <option value="bowls_feeders">Bowls & Feeders</option>
            <option value="beds_grooming">Beds & Grooming</option>
            <option value="accessories">Accessories</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "all", label: `All (${counts.all})` },
                { id: "drafts", label: `Drafts & Needs Photos (${counts.drafts})` },
                { id: "active", label: `Active (${counts.active})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`products-filter-${tab.id}`}
                onClick={() => {
                  setStatusFilter(tab.id);
                  const nextUrl =
                    tab.id === "all" ? "/admin/products" : `/admin/products?filter=${tab.id}`;
                  router.replace(nextUrl, { scroll: false });
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? "bg-chocolate text-cream"
                    : "bg-cream text-chocolate hover:bg-peach"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {(statusFilter === "drafts" || draftCount > 0) && (
            <Link
              href="/admin/products/photos"
              data-testid="drafts-attach-photos-link"
              className="inline-flex items-center gap-1.5 rounded-full bg-peach px-3.5 py-1.5 text-xs font-bold text-chocolate hover:bg-blush/60"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Attach photos by filename</span>
            </Link>
          )}
        </div>
      </div>

      {/* Product Rows */}
      <div className="space-y-3">
        {filtered.map((p) => {
          const totalStock = (p.product_variants ?? []).reduce((sum, v) => sum + v.stock_qty, 0);
          const hasPlaceholder = isPlaceholderImageEntry(p.images?.main);
          return (
            <div
              key={p.id}
              className="flex flex-col justify-between gap-4 rounded-[22px] border border-chocolate/10 bg-white p-4 shadow-paw-soft sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[14px] bg-peach">
                  {hasPlaceholder ? (
                    <ProductPlaceholder category={p.category} compact />
                  ) : (
                    <CroppedImage entry={p.images.main} alt={p.name_en} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/products/${p.id}`}
                      className="max-w-full truncate font-display text-base font-bold text-chocolate hover:text-berry"
                    >
                      {p.name_en}
                    </Link>
                    {p.is_active ? (
                      <Badge variant="success">Active</Badge>
                    ) : hasPlaceholder ? (
                      <Badge variant="low_stock">Draft · needs photos</Badge>
                    ) : (
                      <Badge variant="neutral">Draft</Badge>
                    )}
                    <Badge variant="neutral">{p.animation_config?.preset ?? "levitation"}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-chocolate-soft">
                    SKU: {p.sku} · {formatKWD(p.sale_price_kwd ?? p.price_kwd, "en")} ·{" "}
                    {totalStock} in stock ({p.product_variants?.length ?? 0} variants)
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleActive(p)}
                  className="rounded-full bg-peach px-3.5 py-1.5 text-xs font-bold text-chocolate hover:bg-blush/50 cursor-pointer"
                >
                  {p.is_active ? "Deactivate" : "Activate"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDuplicate(p)}
                  aria-label={`Duplicate ${p.name_en}`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cream text-chocolate hover:bg-peach cursor-pointer"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                </button>
                <Link
                  href={`/admin/products/${p.id}`}
                  aria-label={`Edit ${p.name_en}`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-chocolate text-cream hover:bg-[#3a1d13]"
                >
                  <Edit className="h-4 w-4" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(p)}
                  title={p.is_active ? "Deactivate Product" : "Delete Draft"}
                  aria-label={
                    p.is_active ? `Deactivate ${p.name_en}` : `Delete draft ${p.name_en}`
                  }
                  data-testid={p.is_active ? `deactivate-${p.id}` : `delete-draft-${p.id}`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger/10 text-danger hover:bg-danger/20 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deletingDraft) setDeleteTarget(null);
        }}
        title={
          deleteTarget?.is_active
            ? "Deactivate Product?"
            : "Permanently delete this draft?"
        }
      >
        {deleteTarget?.is_active ? (
          <>
            <p className="text-sm text-chocolate-soft">
              This sets <strong>{deleteTarget.name_en}</strong> to inactive (`is_active = false`)
              so it is hidden from the storefront while preserving order history.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={() => void handleSoftDelete()}>
                Deactivate
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-chocolate-soft">
              This permanently removes draft <strong>{deleteTarget?.name_en}</strong> along with
              its variants and media. Drafts referenced by existing orders or subscriptions cannot
              be deleted.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                disabled={deletingDraft}
                onClick={() => setDeleteTarget(null)}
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
          </>
        )}
      </Modal>

      <BulkCsvImportModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        onImported={(res) => {
          void refreshProducts();
          const importedTotal = res.created_products + (res.updated_products ?? 0);
          const updatedVariants = res.updated_variants ?? 0;
          if (importedTotal > 0) {
            toast(
              `Imported ${importedTotal} product${importedTotal === 1 ? "" : "s"} (${res.created_variants + updatedVariants} variants)${
                res.skipped_rows.length > 0 ? ` · ${res.skipped_rows.length} skipped` : ""
              }`,
              "success",
              {
                label: "View drafts",
                href: "/admin/products?filter=drafts",
                onClick: () => setStatusFilter("drafts"),
              },
            );
          } else if (updatedVariants > 0) {
            toast(`Updated ${updatedVariants} variant${updatedVariants === 1 ? "" : "s"}`);
          } else {
            toast(
              `No new products imported (${res.skipped_rows.length} skipped).`,
              "warning",
            );
          }
        }}
      />
    </div>
  );
}
