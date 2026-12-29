"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FolderUp,
  ImagePlus,
  Loader2,
  RefreshCw,
  Rocket,
  Upload,
  XCircle,
} from "lucide-react";
import {
  checkImageAspectRatio,
  compressProductImageFile,
  readImageDimensions,
} from "@/lib/admin/image-pipeline";
import {
  buildDefaultPhotoAlt,
  buildPhotoNamingCheatSheet,
  classifyPhotoDropBatch,
  evaluatePublishEligibility,
  type AmbiguousPhotoFile,
  type BulkPhotoCommitItem,
  type DuplicatePhotoSlotItem,
  type PhotoSlotKind,
  type StagedPhotoMatch,
  type UnmatchedPhotoFile,
} from "@/lib/product-import";
import { getAdminSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ProductMediaRow, ProductWithVariants } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { useToast } from "@/components/ui/Toast";

type UploadItemStatus =
  | "queued"
  | "compressing"
  | "uploading"
  | "saving"
  | "done"
  | "skipped"
  | "error"
  | "cancelled";

export interface StagedPhotoTask extends StagedPhotoMatch {
  previewUrl: string;
  status: UploadItemStatus;
  progress: number;
  uploadedUrl: string | null;
  compressedBytes: number | null;
  errorMessage: string | null;
  aspectWarning: string | null;
  aspectAccepted: boolean;
}

interface BulkPublishIneligibleItem {
  id: string;
  slug: string;
  name_en: string;
  reasons: string[];
}

const CONCURRENCY_LIMIT = 3;
const MATRIX_COLUMNS: Array<{ key: PhotoSlotKind; label: string }> = [
  { key: "main", label: "Studio / Main" },
  { key: "front", label: "Front" },
  { key: "side", label: "Side" },
  { key: "back", label: "Back" },
  { key: "lifestyle", label: "Lifestyle" },
  { key: "macro", label: "Macro" },
  { key: "detail", label: "Detail" },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function readDroppedEntries(dataTransfer: DataTransfer): Promise<File[]> {
  const items = Array.from(dataTransfer.items ?? []);
  type EntryLike = {
    isFile: boolean;
    isDirectory: boolean;
    file?: (cb: (f: File) => void, errCb?: () => void) => void;
    createReader?: () => {
      readEntries: (cb: (entries: EntryLike[]) => void, errCb?: () => void) => void;
    };
  };

  const getEntriesSupported = items.some(
    (item) =>
      typeof (item as unknown as { webkitGetAsEntry?: () => EntryLike | null }).webkitGetAsEntry ===
      "function",
  );

  if (!getEntriesSupported) {
    return Array.from(dataTransfer.files ?? []);
  }

  const collected: File[] = [];

  const traverse = async (entry: EntryLike): Promise<void> => {
    if (entry.isFile && entry.file) {
      await new Promise<void>((resolve) => {
        entry.file!(
          (f) => {
            collected.push(f);
            resolve();
          },
          () => resolve(),
        );
      });
      return;
    }

    if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      const readBatch = (): Promise<EntryLike[]> =>
        new Promise((resolve) => {
          reader.readEntries(
            (batch) => resolve(batch),
            () => resolve([]),
          );
        });

      let batch = await readBatch();
      while (batch.length > 0) {
        for (const child of batch) {
          await traverse(child);
        }
        batch = await readBatch();
      }
    }
  };

  for (const item of items) {
    const entry = (item as unknown as { webkitGetAsEntry?: () => EntryLike | null }).webkitGetAsEntry?.();
    if (entry) {
      await traverse(entry);
    } else {
      const file = item.getAsFile();
      if (file) collected.push(file);
    }
  }

  return collected.length > 0 ? collected : Array.from(dataTransfer.files ?? []);
}

interface QueueExecutionParams {
  queue: StagedPhotoTask[];
  productsById: Map<string, ProductWithVariants>;
  replaceExisting: boolean;
  flattenCream: boolean;
  signal: AbortSignal;
  updateTask: (taskId: string, patch: Partial<StagedPhotoTask>) => void;
  onSessionUploadBytes: (originalBytes: number, compressedBytes: number) => void;
  onProductImagesUpdated: (
    productId: string,
    images: ProductWithVariants["images"] | undefined,
    productMedia: ProductMediaRow[] | undefined,
  ) => void;
  onMarkQueuedCancelled: () => void;
  toast: (message: string, variant?: "success" | "warning" | "error") => void;
}

async function executeBulkUploadQueue(params: QueueExecutionParams): Promise<void> {
  const {
    queue,
    productsById,
    replaceExisting,
    flattenCream,
    signal,
    updateTask,
    onSessionUploadBytes,
    onProductImagesUpdated,
    onMarkQueuedCancelled,
    toast,
  } = params;

  const supabase = getAdminSupabaseBrowserClient();
  if (!supabase) {
    toast("Supabase browser configuration is missing.", "error");
    return;
  }

  const completedByProduct = new Map<
    string,
    Array<{ task: StagedPhotoTask; url: string }>
  >();

  let cursor = 0;

  const processOne = async (task: StagedPhotoTask): Promise<void> => {
    if (signal.aborted) {
      updateTask(task.id, { status: "cancelled", progress: 0 });
      return;
    }

    updateTask(task.id, { status: "compressing", progress: 10, errorMessage: null });

    const compressed = await compressProductImageFile(task.file, {
      slotName: task.parsed.canonicalSlot,
      flattenCream,
      onProgress: (pct) => {
        if (!signal.aborted) {
          updateTask(task.id, { progress: Math.max(10, Math.min(55, Math.round(pct * 0.55))) });
        }
      },
    });

    if (!compressed.ok) {
      updateTask(task.id, {
        status: "error",
        progress: 0,
        errorMessage: compressed.error,
      });
      return;
    }

    if (signal.aborted) {
      updateTask(task.id, { status: "cancelled", progress: 0 });
      return;
    }

    updateTask(task.id, {
      status: "uploading",
      progress: 65,
      compressedBytes: compressed.compressedBytes,
    });

    const timestamp = Date.now();
    const storagePath = `products/${task.productId}/${task.parsed.canonicalSlot}-${timestamp}.webp`;

    const { error: uploadErr } = await supabase.storage
      .from("product-images")
      .upload(storagePath, compressed.file, {
        contentType: "image/webp",
        upsert: false,
      });

    if (uploadErr) {
      updateTask(task.id, {
        status: "error",
        progress: 0,
        errorMessage: uploadErr.message,
      });
      return;
    }

    const { data: pubData } = supabase.storage
      .from("product-images")
      .getPublicUrl(storagePath);

    onSessionUploadBytes(compressed.originalBytes, compressed.compressedBytes);

    updateTask(task.id, {
      status: "saving",
      progress: 85,
      uploadedUrl: pubData.publicUrl,
    });

    const bucket = completedByProduct.get(task.productId) ?? [];
    bucket.push({ task, url: pubData.publicUrl });
    completedByProduct.set(task.productId, bucket);
  };

  const workers = Array.from(
    { length: Math.min(CONCURRENCY_LIMIT, queue.length) },
    async () => {
      while (!signal.aborted) {
        const idx = cursor;
        cursor += 1;
        if (idx >= queue.length) break;
        const item = queue[idx];
        if (item) {
          await processOne(item);
        }
      }
    },
  );

  await Promise.all(workers);

  if (signal.aborted) {
    onMarkQueuedCancelled();
  }

  let savedProductsCount = 0;
  let savedSlotsCount = 0;

  for (const [productId, items] of completedByProduct.entries()) {
    const prod = productsById.get(productId);
    if (!prod || items.length === 0) continue;

    const photosPayload: BulkPhotoCommitItem[] = items.map(({ task, url }) => {
      const alt = buildDefaultPhotoAlt(
        prod,
        task.parsed.slotKind,
        task.parsed.slotIndex,
        task.colorMatch.colorName,
      );
      return {
        slot: task.parsed.canonicalSlot,
        slotKind: task.parsed.slotKind,
        slotIndex: task.parsed.slotIndex,
        url,
        alt_en: alt.alt_en,
        alt_ar: alt.alt_ar,
        color_hex: task.colorMatch.colorHex,
        variant_id: task.colorMatch.variantId,
      };
    });

    try {
      const res = await fetch("/api/admin/products/bulk-photos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          replaceExisting,
          photos: photosPayload,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        images?: ProductWithVariants["images"];
        product_media?: ProductMediaRow[];
        appliedSlots?: string[];
        skippedSlots?: string[];
      };

      if (!res.ok || !json.ok) {
        for (const { task } of items) {
          updateTask(task.id, {
            status: "error",
            progress: 0,
            errorMessage: json.error ?? "Failed to update product images.",
          });
        }
        continue;
      }

      const appliedSet = new Set(json.appliedSlots ?? []);
      const skippedSet = new Set(json.skippedSlots ?? []);

      for (const { task } of items) {
        if (skippedSet.has(task.parsed.canonicalSlot) && !appliedSet.has(task.parsed.canonicalSlot)) {
          updateTask(task.id, { status: "skipped", progress: 100 });
        } else {
          updateTask(task.id, { status: "done", progress: 100 });
          savedSlotsCount += 1;
        }
      }

      onProductImagesUpdated(productId, json.images, json.product_media);
      savedProductsCount += 1;
    } catch {
      for (const { task } of items) {
        updateTask(task.id, {
          status: "error",
          progress: 0,
          errorMessage: "Network error saving product images.",
        });
      }
    }
  }

  if (signal.aborted) {
    toast("Upload cancelled.", "warning");
  } else if (savedProductsCount > 0) {
    toast(
      `Updated ${savedProductsCount} product${savedProductsCount === 1 ? "" : "s"} (${savedSlotsCount} photo slot${savedSlotsCount === 1 ? "" : "s"})`,
    );
  }
}

export function BulkPhotoImportClient({
  initialProducts,
}: {
  initialProducts: ProductWithVariants[];
}) {
  const { toast } = useToast();
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [activeController, setActiveController] = useState<AbortController | null>(null);

  const [products, setProducts] = useState<ProductWithVariants[]>(initialProducts);
  const [tasks, setTasks] = useState<StagedPhotoTask[]>([]);
  const [unmatched, setUnmatched] = useState<UnmatchedPhotoFile[]>([]);
  const [ambiguous, setAmbiguous] = useState<AmbiguousPhotoFile[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicatePhotoSlotItem[]>([]);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [flattenCream, setFlattenCream] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [ineligibleReport, setIneligibleReport] = useState<BulkPublishIneligibleItem[]>([]);
  const [sessionBytes, setSessionBytes] = useState({ raw: 0, compressed: 0, fileCount: 0 });

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute("webkitdirectory", "");
      folderInputRef.current.setAttribute("directory", "");
    }
  }, []);

  const previewUrlsRef = useRef<string[]>([]);
  useEffect(() => {
    previewUrlsRef.current = tasks.map((t) => t.previewUrl);
  }, [tasks]);

  useEffect(() => {
    return () => {
      for (const u of previewUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
    };
  }, []);

  const productsById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const handleStageFiles = (incomingFiles: File[]) => {
    if (incomingFiles.length === 0) return;

    for (const prev of tasks) {
      URL.revokeObjectURL(prev.previewUrl);
    }

    const { matched, unmatched: bad, ambiguous: ambig, duplicates: dups } = classifyPhotoDropBatch(
      incomingFiles,
      products,
    );

    const nextTasks: StagedPhotoTask[] = matched.map((m) => ({
      ...m,
      previewUrl: URL.createObjectURL(m.file),
      status: "queued",
      progress: 0,
      uploadedUrl: null,
      compressedBytes: null,
      errorMessage: null,
      aspectWarning: null,
      aspectAccepted: true,
    }));

    setTasks(nextTasks);
    setUnmatched(bad);
    setAmbiguous(ambig);
    setDuplicates(dups);
    setIneligibleReport([]);

    // Non-blocking pixel aspect-ratio decode check (never auto-crops)
    for (const taskItem of nextTasks) {
      void readImageDimensions(taskItem.file).then((dims) => {
        if (!dims) return;
        const ratioRes = checkImageAspectRatio(dims.width, dims.height, taskItem.parsed.slotKind);
        if (!ratioRes.matches && ratioRes.warning) {
          setTasks((prev) =>
            prev.map((t) =>
              t.id === taskItem.id
                ? { ...t, aspectWarning: ratioRes.warning, aspectAccepted: false }
                : t,
            ),
          );
        }
      });
    }

    const matchedDraftIds = Array.from(new Set(nextTasks.map((t) => t.productId))).filter((id) => {
      const p = productsById.get(id);
      return p && !p.is_active;
    });
    setSelectedIds(matchedDraftIds);

    toast(
      `Staged ${nextTasks.length} matched photo${nextTasks.length === 1 ? "" : "s"}${
        bad.length > 0 ? `, ${bad.length} unmatched` : ""
      }${ambig.length > 0 ? `, ${ambig.length} ambiguous` : ""}${
        dups.length > 0 ? `, ${dups.length} duplicate slot${dups.length === 1 ? "" : "s"}` : ""
      }`,
      bad.length > 0 || ambig.length > 0 || dups.length > 0 ? "warning" : "success",
    );
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = await readDroppedEntries(e.dataTransfer);
    handleStageFiles(files);
  };

  const downloadCheatSheet = () => {
    const content = buildPhotoNamingCheatSheet(products);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pawvia-photo-naming-cheat-sheet.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const updateTask = (taskId: string, patch: Partial<StagedPhotoTask>) => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t)));
  };

  const startUploadQueue = async (targetStatuses: UploadItemStatus[], singleTaskId?: string) => {
    const queue = singleTaskId
      ? tasks.filter((t) => t.id === singleTaskId)
      : tasks.filter((t) => targetStatuses.includes(t.status));
    if (queue.length === 0) return;

    const controller = new AbortController();
    setActiveController(controller);
    setIsUploading(true);

    try {
      await executeBulkUploadQueue({
        queue,
        productsById,
        replaceExisting,
        flattenCream,
        signal: controller.signal,
        updateTask,
        onSessionUploadBytes: (orig, comp) =>
          setSessionBytes((prev) => ({
            raw: prev.raw + orig,
            compressed: prev.compressed + comp,
            fileCount: prev.fileCount + 1,
          })),
        onProductImagesUpdated: (productId, nextImages, nextMedia) =>
          setProducts((prev) =>
            prev.map((p) =>
              p.id === productId
                ? {
                    ...p,
                    images: nextImages ?? p.images,
                    product_media: nextMedia ?? p.product_media,
                  }
                : p,
            ),
          ),
        onMarkQueuedCancelled: () =>
          setTasks((prev) =>
            prev.map((t) =>
              t.status === "queued" ? { ...t, status: "cancelled", progress: 0 } : t,
            ),
          ),
        toast,
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleBulkPublish = async () => {
    if (selectedIds.length === 0 || isPublishing) return;
    setIsPublishing(true);
    setIneligibleReport([]);

    try {
      const res = await fetch("/api/admin/products/bulk-publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productIds: selectedIds }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        published?: Array<{ id: string; slug: string; name_en: string }>;
        ineligible?: BulkPublishIneligibleItem[];
      };

      if (!res.ok || !data.ok) {
        toast(data.error ?? "Bulk publish failed.", "error");
        return;
      }

      const publishedIds = new Set((data.published ?? []).map((p) => p.id));
      if (publishedIds.size > 0) {
        setProducts((prev) =>
          prev.map((p) => (publishedIds.has(p.id) ? { ...p, is_active: true } : p)),
        );
      }

      setIneligibleReport(data.ineligible ?? []);

      if (publishedIds.size > 0 && (data.ineligible?.length ?? 0) === 0) {
        toast(`Published ${publishedIds.size} product${publishedIds.size === 1 ? "" : "s"} live.`);
      } else if (publishedIds.size > 0) {
        toast(
          `Published ${publishedIds.size}; ${data.ineligible?.length ?? 0} kept as drafts (see reasons below).`,
          "warning",
        );
      } else {
        toast("None of the selected products met publish requirements.", "warning");
      }
    } catch {
      toast("Network error while publishing products.", "error");
    } finally {
      setIsPublishing(false);
    }
  };

  const matrixProducts = useMemo(() => {
    const matchedIds = new Set(tasks.map((t) => t.productId));
    const matchedRows = Array.from(matchedIds)
      .map((id) => productsById.get(id))
      .filter((p): p is ProductWithVariants => Boolean(p));

    const otherDrafts = products.filter(
      (p) => !matchedIds.has(p.id) && (!p.is_active || isPlaceholderImageEntry(p.images?.main)),
    );

    return [...matchedRows, ...otherDrafts];
  }, [tasks, products, productsById]);

  const productsMissingMain = useMemo(() => {
    return products.filter((p) => {
      const hasExistingMain = Boolean(p.images?.main) && !isPlaceholderImageEntry(p.images?.main);
      const hasStagedMainOrFront = tasks.some(
        (t) =>
          t.productId === p.id &&
          (t.parsed.slotKind === "main" || t.parsed.slotKind === "front") &&
          t.status !== "error" &&
          t.status !== "cancelled",
      );
      return !hasExistingMain && !hasStagedMainOrFront;
    });
  }, [products, tasks]);

  const hasQueued = tasks.some((t) => t.status === "queued");
  const hasRetryable = tasks.some((t) => t.status === "error" || t.status === "cancelled");

  const savingsPct =
    sessionBytes.raw > 0
      ? Math.max(0, Math.round((1 - sessionBytes.compressed / sessionBytes.raw) * 100))
      : 0;

  const toggleSelected = (productId: string) => {
    setSelectedIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId],
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/admin/products?filter=drafts"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-chocolate-soft hover:text-chocolate"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Products &amp; Drafts</span>
          </Link>
          <h1 className="mt-1 font-display text-3xl font-bold text-chocolate">
            Bulk Photo Import
          </h1>
          <p className="text-sm text-chocolate-soft">
            Drop photos named by variant SKU, <code>photo_prefix</code>, or slug — compressed client-side preserving transparency and uploaded directly to Supabase Storage.
          </p>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={downloadCheatSheet}
          data-testid="download-photo-cheat-sheet"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Download Cheat Sheet</span>
        </Button>
      </div>

      {/* Naming Convention Guide + Storage Note */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-[22px] border border-chocolate/10 bg-white p-4 shadow-paw-soft lg:col-span-2">
          <p className="text-sm font-bold text-chocolate">SKU &amp; Slug Photo Naming Convention</p>
          <div className="mt-2 space-y-1.5 text-xs text-chocolate-soft">
            <p>
              Recommended SKU/Prefix:{" "}
              <code className="rounded bg-peach px-1.5 py-0.5 font-mono text-chocolate">
                {"{sku}-{slot}.{ext}"}
              </code>{" "}
              (or <code className="rounded bg-peach px-1.5 py-0.5 font-mono text-chocolate">{"{slug}__{color-name}__{slot}.{ext}"}</code>)
            </p>
            <p>
              Slots:{" "}
              <strong>studio / main</strong> (1:1), <strong>lifestyle</strong> (4:5),{" "}
              <strong>macro</strong> (4:5), <strong>front</strong>, <strong>side</strong>,{" "}
              <strong>back</strong>, <strong>detail</strong> (+ optional <code>-n</code> suffix).
            </p>
            <p>
              Matches priority: variant <code>sku</code> (auto-links color swatch) →{" "}
              <code>photo_prefix</code> → product <code>slug</code>.
            </p>
          </div>
        </div>

        <div className="rounded-[22px] border border-chocolate/10 bg-peach/50 p-4 text-xs text-chocolate">
          <p className="font-bold">Session Storage Estimate</p>
          <p className="mt-1 text-chocolate-soft" data-testid="session-storage-estimate">
            Uploaded this session: <strong>{sessionBytes.fileCount}</strong> file
            {sessionBytes.fileCount === 1 ? "" : "s"} ·{" "}
            <strong>{formatBytes(sessionBytes.compressed)}</strong> WebP
            {sessionBytes.raw > 0
              ? ` (from ${formatBytes(sessionBytes.raw)}, ${savingsPct}% smaller)`
              : ""}
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-chocolate-soft">
            Note: The Supabase free plan has a project storage limit — check your Supabase Dashboard under Storage if uploading large product batches.
          </p>
        </div>
      </div>

      {/* Drop Zone & Controls */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => void handleDrop(e)}
        data-testid="bulk-photo-dropzone"
        className={`rounded-[24px] border-2 border-dashed p-6 text-center transition-colors ${
          isDragging
            ? "border-blush-deep bg-peach/60"
            : "border-chocolate/20 bg-white hover:border-chocolate/35"
        }`}
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-peach text-chocolate">
          <ImagePlus className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-3 font-display text-lg font-bold text-chocolate">
          Drop photos or a product photo folder here
        </h2>
        <p className="mt-1 text-xs text-chocolate-soft">
          JPG, PNG, or WebP up to 10 MB each. Transparency preserved by default (concurrency 3).
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-chocolate px-5 py-2.5 text-xs font-bold text-cream hover:bg-[#3a1d13]">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Select Photos</span>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              data-testid="bulk-photo-files-input"
              onChange={(e) => {
                handleStageFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-blush px-5 py-2.5 text-xs font-bold text-chocolate hover:bg-blush/85">
            <FolderUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Select Folder</span>
            <input
              ref={folderInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              data-testid="bulk-photo-folder-input"
              onChange={(e) => {
                handleStageFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </label>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-4 border-t border-chocolate/10 pt-4">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-chocolate">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
              className="h-4 w-4 rounded accent-chocolate"
              data-testid="replace-existing-photos-checkbox"
            />
            <span>Replace existing photos in non-empty slots</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-chocolate">
            <input
              type="checkbox"
              checked={flattenCream}
              onChange={(e) => setFlattenCream(e.target.checked)}
              className="h-4 w-4 rounded accent-chocolate"
              data-testid="flatten-cream-checkbox"
            />
            <span>Flatten onto brand cream (#FAF6F0)</span>
          </label>

          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!hasQueued || isUploading}
            loading={isUploading}
            onClick={() => void startUploadQueue(["queued"])}
            data-testid="upload-all-photos-btn"
          >
            Upload Matched Photos
          </Button>

          {isUploading && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                activeController?.abort();
              }}
              data-testid="cancel-photo-upload-btn"
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </Button>
          )}

          {hasRetryable && !isUploading && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void startUploadQueue(["error", "cancelled"])}
              data-testid="retry-failed-photos-btn"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry Failed</span>
            </Button>
          )}
        </div>
      </div>

      {/* Publish Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-chocolate/10 bg-white px-4 py-3 shadow-paw-soft">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-chocolate">
            {selectedIds.length} product{selectedIds.length === 1 ? "" : "s"} selected
          </span>
          <button
            type="button"
            onClick={() =>
              setSelectedIds(
                matrixProducts
                  .filter((p) => !p.is_active && evaluatePublishEligibility(p).eligible)
                  .map((p) => p.id),
              )
            }
            className="text-xs font-bold text-chocolate underline hover:text-[#3a1d13] cursor-pointer"
          >
            Select all publish-ready drafts
          </button>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs font-semibold text-chocolate-soft hover:text-chocolate cursor-pointer"
            >
              Clear selection
            </button>
          )}
        </div>

        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={selectedIds.length === 0 || isPublishing}
          loading={isPublishing}
          onClick={() => void handleBulkPublish()}
          data-testid="publish-selected-btn"
        >
          <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Publish Selected</span>
        </Button>
      </div>

      {ineligibleReport.length > 0 && (
        <div
          className="rounded-[20px] border border-warning/40 bg-warning/10 p-4 text-xs"
          data-testid="publish-ineligible-report"
        >
          <p className="font-bold text-chocolate">
            Kept as Drafts ({ineligibleReport.length} did not meet publish requirements):
          </p>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-chocolate-soft">
            {ineligibleReport.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/admin/products/${item.id}`}
                  className="font-bold text-chocolate hover:underline"
                >
                  {item.name_en} ({item.slug})
                </Link>
                : {item.reasons.join("; ")}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Product x Slot Matrix */}
      <div className="overflow-x-auto rounded-[24px] border border-chocolate/10 bg-white shadow-paw-soft">
        <table className="w-full min-w-[820px] border-collapse text-start text-xs">
          <thead>
            <tr className="border-b border-chocolate/10 bg-cream/70 text-chocolate">
              <th className="p-3 text-start font-bold">Select &amp; Product</th>
              {MATRIX_COLUMNS.map((col) => (
                <th key={col.key} className="p-3 text-center font-bold">
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-chocolate/10">
            {matrixProducts.length === 0 ? (
              <tr>
                <td colSpan={MATRIX_COLUMNS.length + 1} className="p-6 text-center text-chocolate-soft">
                  All products already have photos and are active. Drop files above to update or add slots.
                </td>
              </tr>
            ) : (
              matrixProducts.map((product) => {
                const productTasks = tasks.filter((t) => t.productId === product.id);
                const eligibility = evaluatePublishEligibility(product);
                const checked = selectedIds.includes(product.id);

                return (
                  <tr key={product.id} data-testid={`photo-matrix-row-${product.slug}`}>
                    <td className="p-3 align-top">
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelected(product.id)}
                          aria-label={`Select ${product.name_en}`}
                          className="mt-1 h-4 w-4 rounded accent-chocolate"
                          data-testid={`select-product-${product.slug}`}
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              href={`/admin/products/${product.id}`}
                              className="font-display text-sm font-bold text-chocolate hover:text-berry"
                            >
                              {product.name_en}
                            </Link>
                            {product.is_active ? (
                              <Badge variant="success">Active</Badge>
                            ) : isPlaceholderImageEntry(product.images?.main) ? (
                              <Badge variant="low_stock">Draft · needs photos</Badge>
                            ) : (
                              <Badge variant="neutral">Draft</Badge>
                            )}
                          </div>
                          <p className="font-mono text-[11px] text-chocolate-soft">{product.slug}</p>
                          {!product.is_active && !eligibility.eligible && (
                            <p className="text-[11px] text-danger">
                              Needs: {eligibility.reasons.join(", ")}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    {MATRIX_COLUMNS.map((col) => {
                      const colTasks = productTasks.filter((t) => t.parsed.slotKind === col.key);

                      let existingPreviewEntry: ProductWithVariants["images"]["main"] | null = null;
                      if (
                        col.key === "main" ||
                        col.key === "front" ||
                        col.key === "side" ||
                        col.key === "back"
                      ) {
                        const raw = product.images?.[col.key];
                        if (raw && !isPlaceholderImageEntry(raw)) existingPreviewEntry = raw;
                      } else if (col.key === "lifestyle") {
                        const first = product.images?.lifestyle?.[0];
                        if (first && !isPlaceholderImageEntry(first)) existingPreviewEntry = first;
                      } else {
                        const extra = (product.product_media ?? []).find((m) => m.kind === col.key);
                        if (extra) existingPreviewEntry = extra.url;
                      }

                      return (
                        <td key={col.key} className="p-2 align-top text-center">
                          <div className="flex flex-col items-center gap-1.5">
                            {colTasks.length > 0 ? (
                              colTasks.map((t) => (
                                <div
                                  key={t.id}
                                  className="w-24 rounded-[12px] border border-chocolate/15 bg-cream/60 p-1.5"
                                >
                                  <div className="relative mx-auto h-14 w-14 overflow-hidden rounded-[8px] bg-white">
                                    <Image
                                      src={t.uploadedUrl ?? t.previewUrl}
                                      alt={t.parsed.canonicalSlot}
                                      fill
                                      unoptimized
                                      sizes="56px"
                                      className="object-contain"
                                    />
                                  </div>
                                  <p className="mt-1 truncate text-[10px] font-bold text-chocolate">
                                    {t.parsed.canonicalSlot}
                                  </p>
                                  <span className="inline-block rounded bg-white/80 px-1 text-[9px] text-chocolate-soft">
                                    by {t.matchedBy === "variant_sku" ? "SKU" : t.matchedBy === "photo_prefix" ? "prefix" : "slug"}
                                  </span>
                                  {t.colorMatch.colorName && (
                                    <span className="ms-0.5 inline-block rounded-full bg-peach px-1.5 text-[9px] font-semibold text-chocolate">
                                      {t.colorMatch.colorName}
                                    </span>
                                  )}
                                  {t.aspectWarning && (
                                    <div
                                      className="mt-1 rounded bg-warning/20 px-1 py-0.5 text-[9px] text-chocolate"
                                      data-testid={`aspect-warning-${t.id}`}
                                      title={t.aspectWarning}
                                    >
                                      <span>Ratio mismatch</span>
                                      {!t.aspectAccepted && (
                                        <button
                                          type="button"
                                          onClick={() => updateTask(t.id, { aspectAccepted: true })}
                                          className="ms-1 font-bold underline cursor-pointer"
                                        >
                                          Upload anyway
                                        </button>
                                      )}
                                    </div>
                                  )}
                                  {t.colorMatch.warning && (
                                    <p className="text-[9px] text-warning" title={t.colorMatch.warning}>
                                      color ignored
                                    </p>
                                  )}
                                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-chocolate/10">
                                    <div
                                      className={`h-full transition-all ${
                                        t.status === "error"
                                          ? "bg-danger"
                                          : t.status === "done"
                                            ? "bg-success"
                                            : "bg-chocolate"
                                      }`}
                                      style={{ width: `${t.progress}%` }}
                                    />
                                  </div>
                                  <div className="mt-0.5 flex items-center justify-center gap-1 text-[9px]">
                                    {t.status === "compressing" ||
                                    t.status === "uploading" ||
                                    t.status === "saving" ? (
                                      <Loader2 className="h-3 w-3 animate-spin text-chocolate" />
                                    ) : t.status === "done" ? (
                                      <span className="inline-flex items-center gap-0.5 font-bold text-success-text">
                                        <CheckCircle2 className="h-3 w-3" />
                                        Saved
                                      </span>
                                    ) : t.status === "skipped" ? (
                                      <span className="font-semibold text-chocolate-soft">
                                        Kept existing
                                      </span>
                                    ) : t.status === "error" || t.status === "cancelled" ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          updateTask(t.id, { status: "queued" });
                                          void startUploadQueue(["queued"], t.id);
                                        }}
                                        className="font-bold text-danger hover:underline cursor-pointer"
                                        title={t.errorMessage ?? undefined}
                                      >
                                        Retry
                                      </button>
                                    ) : (
                                      <span className="text-chocolate-soft">Queued</span>
                                    )}
                                  </div>
                                </div>
                              ))
                            ) : existingPreviewEntry ? (
                              <div className="relative h-14 w-14 overflow-hidden rounded-[10px] border border-chocolate/10 bg-cream">
                                <CroppedImage
                                  entry={existingPreviewEntry}
                                  alt={`${product.name_en} ${col.label}`}
                                />
                              </div>
                            ) : (
                              <span className="text-[11px] text-chocolate-soft/50">—</span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Diagnostics Lists */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {/* Ambiguous Prefixes */}
        <div
          className="rounded-[22px] border border-chocolate/10 bg-white p-4 shadow-paw-soft"
          data-testid="ambiguous-files-list"
        >
          <p className="flex items-center gap-1.5 text-sm font-bold text-chocolate">
            <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
            <span>Ambiguous ({ambiguous.length})</span>
          </p>
          {ambiguous.length === 0 ? (
            <p className="mt-2 text-xs text-chocolate-soft">No ambiguous prefixes.</p>
          ) : (
            <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto text-xs">
              {ambiguous.map((item) => (
                <li key={item.id} className="rounded-[10px] bg-warning/10 p-2">
                  <p className="truncate font-mono font-bold text-chocolate">{item.file.name}</p>
                  <p className="text-[11px] text-chocolate-soft">{item.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Unmatched Files */}
        <div
          className="rounded-[22px] border border-chocolate/10 bg-white p-4 shadow-paw-soft"
          data-testid="unmatched-files-list"
        >
          <p className="flex items-center gap-1.5 text-sm font-bold text-chocolate">
            <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
            <span>Unmatched ({unmatched.length})</span>
          </p>
          {unmatched.length === 0 ? (
            <p className="mt-2 text-xs text-chocolate-soft">No unmatched files.</p>
          ) : (
            <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto text-xs">
              {unmatched.map((item) => (
                <li key={item.id} className="rounded-[10px] bg-cream p-2">
                  <p className="truncate font-mono font-bold text-chocolate">{item.file.name}</p>
                  <p className="text-[11px] text-danger">{item.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Duplicate Slots */}
        <div
          className="rounded-[22px] border border-chocolate/10 bg-white p-4 shadow-paw-soft"
          data-testid="duplicate-slots-list"
        >
          <p className="flex items-center gap-1.5 text-sm font-bold text-chocolate">
            <AlertTriangle className="h-4 w-4 text-chocolate" aria-hidden="true" />
            <span>Duplicates ({duplicates.length})</span>
          </p>
          {duplicates.length === 0 ? (
            <p className="mt-2 text-xs text-chocolate-soft">No duplicate slot filenames.</p>
          ) : (
            <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto text-xs">
              {duplicates.map((item) => (
                <li key={item.id} className="rounded-[10px] bg-peach/40 p-2">
                  <p className="truncate font-mono font-bold text-chocolate">{item.file.name}</p>
                  <p className="text-[11px] text-chocolate-soft">{item.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Still Missing Main Photo */}
        <div
          className="rounded-[22px] border border-chocolate/10 bg-white p-4 shadow-paw-soft"
          data-testid="missing-main-list"
        >
          <p className="text-sm font-bold text-chocolate">
            Missing Main Photo ({productsMissingMain.length})
          </p>
          {productsMissingMain.length === 0 ? (
            <p className="mt-2 text-xs font-semibold text-success-text">
              All catalog products have a main (or front fallback) photo!
            </p>
          ) : (
            <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto text-xs">
              {productsMissingMain.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 rounded-[10px] bg-cream p-2">
                  <span className="truncate font-mono text-chocolate">{p.slug}</span>
                  <Link
                    href={`/admin/products/${p.id}`}
                    className="shrink-0 font-bold text-chocolate underline hover:text-[#3a1d13]"
                  >
                    Edit
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
