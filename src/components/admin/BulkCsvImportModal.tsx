"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ShieldAlert,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { IMPORT_MAX_FILE_BYTES } from "@/lib/admin/schemas";
import {
  buildSampleProductCsv,
  parseProductsCsv,
  type BulkImportMode,
  type ImportDiffRow,
  type ParsedCsvImportResult,
  type RiskyChangeFlag,
  type StaleConflictRow,
} from "@/lib/product-import";
import { formatKWD } from "@/lib/format/currency";
import { useSafeReducedMotion } from "@/lib/motion";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

interface BulkImportApiResponse {
  batch_id?: string | null;
  dryRun?: boolean;
  created_products: number;
  updated_products?: number;
  created_variants: number;
  updated_variants?: number;
  actionable_count?: number;
  skipped_rows: Array<{ row: number; slug: string; reason: string }>;
  diff_rows?: ImportDiffRow[];
  risky_flags?: RiskyChangeFlag[];
  conflicts?: StaleConflictRow[];
  errors: Array<{ path: string; message: string; row?: number }>;
}

interface BulkCsvImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (result: BulkImportApiResponse) => void;
}

const IMPORT_MODE_OPTIONS: Array<{
  id: BulkImportMode;
  label: string;
  desc: string;
}> = [
  {
    id: "create_drafts",
    label: "Create new products (drafts)",
    desc: "Skips existing slugs; imports new products as inactive drafts with no photos.",
  },
  {
    id: "update_prices_stock",
    label: "Update prices & stock (safe live update)",
    desc: "Modifies ONLY price_kwd, sale_price_kwd, stock_qty, and low_stock_threshold on existing products.",
  },
  {
    id: "update_drafts_full",
    label: "Update draft products fully",
    desc: "Updates importable fields ONLY on products with is_active = false; skips live products.",
  },
];

export function BulkCsvImportModal({ open, onClose, onImported }: BulkCsvImportModalProps) {
  const { toast } = useToast();
  const reduced = useSafeReducedMotion();
  const [fileName, setFileName] = useState<string>("");
  const [csvText, setCsvText] = useState<string>("");
  const [mode, setMode] = useState<BulkImportMode>("create_drafts");
  const [stockMode, setStockMode] = useState<"add" | "set">("add");
  const [overwriteConflicts, setOverwriteConflicts] = useState(false);
  const [reviewedRisky, setReviewedRisky] = useState(false);

  const [fileSizeErrorPreview, setFileSizeErrorPreview] = useState<ParsedCsvImportResult | null>(null);
  const [dryRunResult, setDryRunResult] = useState<BulkImportApiResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverResponse, setServerResponse] = useState<BulkImportApiResponse | null>(null);
  const dryRunSeqRef = useRef(0);

  const preview = useMemo<ParsedCsvImportResult | null>(() => {
    if (!csvText) return fileSizeErrorPreview;
    return parseProductsCsv(csvText, { mode });
  }, [csvText, mode, fileSizeErrorPreview]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  const handleDownloadSample = () => {
    const csv = buildSampleProductCsv();
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "pawvia-products-sample.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const triggerDryRun = async (
    nextText: string,
    nextMode: BulkImportMode,
    nextStockMode: "add" | "set",
    nextOverwrite: boolean,
    nextFileName: string,
  ) => {
    setReviewedRisky(false);
    const seq = ++dryRunSeqRef.current;

    if (!nextText) {
      setDryRunResult(null);
      setLoadingPreview(false);
      return;
    }

    const clientParsed = parseProductsCsv(nextText, { mode: nextMode });
    const hasParseErrs =
      clientParsed.errors.length > 0 ||
      clientParsed.groups.some((g) => g.errors.length > 0);
    if (hasParseErrs) {
      setDryRunResult(null);
      setLoadingPreview(false);
      return;
    }

    setLoadingPreview(true);
    try {
      const res = await fetch("/api/admin/products/bulk-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          csvText: nextText,
          mode: nextMode,
          stockMode: nextStockMode,
          overwriteConflicts: nextOverwrite,
          dryRun: true,
          fileName: nextFileName || undefined,
        }),
      });
      const json = (await res.json()) as BulkImportApiResponse;
      if (seq === dryRunSeqRef.current) {
        setDryRunResult(json);
      }
    } catch {
      if (seq === dryRunSeqRef.current) {
        setDryRunResult(null);
      }
    } finally {
      if (seq === dryRunSeqRef.current) {
        setLoadingPreview(false);
      }
    }
  };

  const processFile = async (file: File | undefined) => {
    if (!file) return;
    setServerResponse(null);
    setFileName(file.name);

    if (file.size > IMPORT_MAX_FILE_BYTES) {
      setCsvText("");
      setDryRunResult(null);
      setFileSizeErrorPreview({
        totalRows: 0,
        groups: [],
        warnings: [],
        errors: [
          {
            path: "file",
            message: `File size (${Math.round(file.size / 1024)} KB) exceeds the 1 MB maximum limit.`,
          },
        ],
        detectedDelimiter: ",",
      });
      return;
    }

    setFileSizeErrorPreview(null);
    const text = await file.text();
    setCsvText(text);
    void triggerDryRun(text, mode, stockMode, overwriteConflicts, file.name);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    void processFile(e.target.files?.[0]);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    void processFile(e.dataTransfer.files?.[0]);
  };

  const previewErrorsCount = preview
    ? preview.errors.length + preview.groups.reduce((acc, g) => acc + g.errors.length, 0)
    : 0;
  const previewWarningsCount = preview
    ? preview.warnings.length + preview.groups.reduce((acc, g) => acc + g.warnings.length, 0)
    : 0;
  const validGroupsCount = preview
    ? preview.groups.filter((g) => g.errors.length === 0).length
    : 0;

  const dryRunErrorsCount = dryRunResult?.errors?.length ?? 0;
  const riskyFlags = dryRunResult?.risky_flags ?? [];
  const conflicts = dryRunResult?.conflicts ?? [];
  const diffRows = dryRunResult?.diff_rows ?? [];
  const needsRiskReview = riskyFlags.length > 0;

  const canSubmit =
    Boolean(csvText) &&
    preview !== null &&
    previewErrorsCount === 0 &&
    dryRunErrorsCount === 0 &&
    !loadingPreview &&
    (!needsRiskReview || reviewedRisky);

  const handleSubmit = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setServerResponse(null);

    try {
      const res = await fetch("/api/admin/products/bulk-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          csvText,
          mode,
          stockMode,
          overwriteConflicts,
          reviewedRisky,
          dryRun: false,
          fileName: fileName || undefined,
        }),
      });
      const data = (await res.json()) as BulkImportApiResponse;
      setServerResponse(data);

      if (!res.ok || (data.errors && data.errors.length > 0)) {
        toast(data.errors[0]?.message ?? "Bulk import failed validation.", "error");
        return;
      }

      onImported(data);
      if (data.skipped_rows.length === 0 && (data.conflicts?.length ?? 0) === 0) {
        setCsvText("");
        setFileSizeErrorPreview(null);
        setDryRunResult(null);
        setFileName("");
        onClose();
      }
    } catch {
      toast("Network error running bulk CSV import.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Bulk CSV Import & Safe Updates"
          onClick={onClose}
        >
          <motion.div
            initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: reduced ? 0 : 0.24, ease: "easeOut" }}
            className="flex flex-col max-h-[90dvh] w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl text-start"
            data-testid="bulk-csv-modal"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Fixed Header */}
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-chocolate/10 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-chocolate text-start">
                Bulk CSV Import &amp; Safe Updates
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-peach text-chocolate transition-colors hover:bg-blush/50 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4 px-6 py-4">
        {/* Sample Download & UTF-8 Guidance */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] bg-peach/55 p-3.5 text-xs text-chocolate">
          <div className="max-w-md space-y-1">
            <p className="font-bold">UTF-8 &amp; Google Sheets Plain-Text Tip</p>
            <p className="leading-relaxed text-chocolate-soft">
              Format <code>sku</code> and <code>barcode</code> columns as{" "}
              <strong>Plain text</strong> before saving as <strong>CSV (UTF-8)</strong> so long numbers stay intact. Separate lists with <code>|</code>.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleDownloadSample}
            data-testid="download-sample-csv"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download Sample CSV</span>
          </Button>
        </div>

        {/* Mode Radio Buttons */}
        <div className="space-y-2 rounded-[18px] border border-chocolate/10 bg-cream/60 p-3 text-xs">
          <p className="font-bold text-chocolate">Import Mode</p>
          <div className="space-y-1.5">
            {IMPORT_MODE_OPTIONS.map((opt) => (
              <label
                key={opt.id}
                className="flex cursor-pointer items-start gap-2.5 rounded-[12px] bg-white p-2.5 border border-chocolate/10"
              >
                <input
                  type="radio"
                  name="bulk-import-mode"
                  value={opt.id}
                  checked={mode === opt.id}
                  onChange={() => {
                    setMode(opt.id);
                    void triggerDryRun(csvText, opt.id, stockMode, overwriteConflicts, fileName);
                  }}
                  data-testid={`import-mode-${opt.id}`}
                  className="mt-0.5 accent-chocolate"
                />
                <span>
                  <strong className="block text-chocolate">{opt.label}</strong>
                  <span className="text-[11px] text-chocolate-soft">{opt.desc}</span>
                </span>
              </label>
            ))}
          </div>

          {mode !== "create_drafts" && (
            <div className="mt-2 flex flex-wrap items-center gap-4 border-t border-chocolate/10 pt-2">
              {mode === "update_prices_stock" && (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-bold text-chocolate">Stock update:</span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="stock-mode"
                      value="add"
                      checked={stockMode === "add"}
                      onChange={() => {
                        setStockMode("add");
                        void triggerDryRun(csvText, mode, "add", overwriteConflicts, fileName);
                      }}
                      data-testid="stock-mode-add"
                      className="accent-chocolate"
                    />
                    <span>Add to current stock (recommended)</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="stock-mode"
                      value="set"
                      checked={stockMode === "set"}
                      onChange={() => {
                        setStockMode("set");
                        void triggerDryRun(csvText, mode, "set", overwriteConflicts, fileName);
                      }}
                      data-testid="stock-mode-set"
                      className="accent-chocolate"
                    />
                    <span className="text-danger font-semibold">
                      Set stock to value (can overwrite recent order deductions)
                    </span>
                  </label>
                </div>
              )}

              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-chocolate">
                <input
                  type="checkbox"
                  checked={overwriteConflicts}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setOverwriteConflicts(checked);
                    void triggerDryRun(csvText, mode, stockMode, checked, fileName);
                  }}
                  data-testid="overwrite-conflicts-checkbox"
                  className="h-4 w-4 accent-chocolate"
                />
                <span>Overwrite stale conflicts (changed since export)</span>
              </label>
            </div>
          )}
        </div>

        {/* File Drop Zone */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="flex flex-col items-center justify-center gap-2 rounded-[20px] border-2 border-dashed border-chocolate/20 bg-cream/70 p-4 text-center"
        >
          <FileSpreadsheet className="h-6 w-6 text-chocolate" aria-hidden="true" />
          <p className="text-xs font-bold text-chocolate">
            {fileName ? `Selected: ${fileName}` : "Drop a .csv file here (max 1 MB, max 500 rows)"}
          </p>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-chocolate px-4 py-2 text-xs font-bold text-cream hover:bg-[#3a1d13]">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Choose CSV File</span>
            <input
              type="file"
              accept=".csv,text/csv"
              data-testid="bulk-csv-file-input"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>

        {/* Preview & Server Diff / Risk / Conflict Summary */}
        {preview && (
          <div className="space-y-3" data-testid="bulk-csv-preview">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="neutral">{preview.totalRows} rows parsed</Badge>
              {previewWarningsCount > 0 && (
                <Badge variant="low_stock">{previewWarningsCount} warnings</Badge>
              )}
              {(previewErrorsCount > 0 || dryRunErrorsCount > 0) && (
                <Badge variant="sale">{previewErrorsCount + dryRunErrorsCount} errors</Badge>
              )}
              {conflicts.length > 0 && (
                <Badge variant="low_stock">{conflicts.length} stale conflicts</Badge>
              )}
              {riskyFlags.length > 0 && (
                <Badge variant="sale">{riskyFlags.length} risky flags</Badge>
              )}
            </div>

            {preview.errors.length > 0 && (
              <div className="max-h-32 space-y-1 overflow-y-auto rounded-[14px] border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
                {preview.errors.map((err, idx) => (
                  <p key={idx}>
                    {err.row ? `Row ${err.row} · ` : ""}
                    <strong className="font-mono">{err.path}:</strong> {err.message}
                  </p>
                ))}
              </div>
            )}

            {dryRunResult?.errors && dryRunResult.errors.length > 0 && (
              <div className="max-h-32 space-y-1 overflow-y-auto rounded-[14px] border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
                {dryRunResult.errors.map((err, idx) => (
                  <p key={idx}>
                    {err.row ? `Row ${err.row} · ` : ""}
                    <strong className="font-mono">{err.path}:</strong> {err.message}
                  </p>
                ))}
              </div>
            )}

            {/* Diff Preview Table */}
            {diffRows.length > 0 && (
              <div
                className="max-h-52 overflow-auto rounded-[16px] border border-chocolate/10 bg-white"
                data-testid="bulk-csv-diff-table"
              >
                <table className="w-full text-start text-xs">
                  <thead className="sticky top-0 z-10 bg-[#FAF6F0] text-[11px] uppercase text-chocolate">
                    <tr>
                      <th className="border-b border-chocolate/10 bg-[#FAF6F0] px-3 py-2 text-start">
                        Slug / SKU
                      </th>
                      <th className="border-b border-chocolate/10 bg-[#FAF6F0] px-3 py-2 text-start">
                        Field
                      </th>
                      <th className="border-b border-chocolate/10 bg-[#FAF6F0] px-3 py-2 text-start">
                        Old → New
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-chocolate/8">
                    {diffRows.map((d, idx) => (
                      <tr key={idx} className={d.isRisky ? "bg-danger/5" : ""}>
                        <td className="px-3 py-1.5 font-mono text-[11px]">
                          {d.slug}
                          {d.sku ? ` · ${d.sku}` : ""}
                        </td>
                        <td className="px-3 py-1.5 font-bold text-chocolate">{d.field}</td>
                        <td className="px-3 py-1.5 font-mono text-[11px]">
                          <span className="text-chocolate-soft">{d.oldValue}</span>
                          {" → "}
                          <strong className={d.isRisky ? "text-danger" : "text-chocolate"}>
                            {d.newValue}
                          </strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Fallback parsed product preview if diffRows empty before server response */}
            {diffRows.length === 0 && preview.groups.length > 0 && (
              <div className="max-h-48 overflow-auto rounded-[16px] border border-chocolate/10 bg-white">
                <table className="w-full text-start text-xs">
                  <thead className="sticky top-0 z-10 bg-[#FAF6F0] text-[11px] uppercase text-chocolate">
                    <tr>
                      <th className="border-b border-chocolate/10 bg-[#FAF6F0] px-3 py-2 text-start">
                        Product / Slug
                      </th>
                      <th className="border-b border-chocolate/10 bg-[#FAF6F0] px-3 py-2 text-start">
                        Price
                      </th>
                      <th className="border-b border-chocolate/10 bg-[#FAF6F0] px-3 py-2 text-start">
                        Rows / Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-chocolate/8">
                    {preview.groups.map((grp, idx) => (
                      <tr key={`${grp.slug}-${idx}`}>
                        <td className="px-3 py-2">
                          <p className="font-bold text-chocolate">
                            {grp.product?.name_en || grp.slug}
                          </p>
                          <p className="font-mono text-[11px] text-chocolate-soft">{grp.slug}</p>
                          {grp.errors.map((e, eIdx) => (
                            <p key={eIdx} className="text-[11px] text-danger">
                              {e.row ? `Row ${e.row}: ` : ""}
                              {e.message}
                            </p>
                          ))}
                        </td>
                        <td className="px-3 py-2" dir="ltr">
                          {grp.product
                            ? formatKWD(grp.product.price_kwd, "en")
                            : grp.priceKwdInput !== null
                              ? formatKWD(grp.priceKwdInput, "en")
                              : "—"}
                        </td>
                        <td className="px-3 py-2">
                          {grp.errors.length > 0 ? (
                            <span className="inline-flex items-center gap-1 font-bold text-danger">
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Error
                            </span>
                          ) : grp.warnings.length > 0 ? (
                            <span className="inline-flex items-center gap-1 font-bold text-warning">
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              Warning
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-bold text-success-text">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Parsed
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Risky Changes Confirmation */}
            {riskyFlags.length > 0 && (
              <div
                className="space-y-2 rounded-[16px] border border-danger/40 bg-danger/10 p-3 text-xs text-chocolate"
                data-testid="risky-changes-panel"
              >
                <p className="flex items-center gap-1.5 font-bold text-danger">
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  <span>Flagged Risky Changes ({riskyFlags.length})</span>
                </p>
                <ul className="list-disc space-y-0.5 ps-5 text-[11px]">
                  {riskyFlags.map((flag, i) => (
                    <li key={i}>
                      Row {flag.row}: {flag.message}
                    </li>
                  ))}
                </ul>
                <label className="inline-flex cursor-pointer items-center gap-2 pt-1 font-bold text-chocolate">
                  <input
                    type="checkbox"
                    checked={reviewedRisky}
                    onChange={(e) => setReviewedRisky(e.target.checked)}
                    data-testid="reviewed-risky-checkbox"
                    className="h-4 w-4 accent-chocolate"
                  />
                  <span>I reviewed these changes</span>
                </label>
              </div>
            )}

            {/* Stale Conflicts */}
            {conflicts.length > 0 && (
              <div
                className="rounded-[16px] border border-warning/40 bg-warning/10 p-3 text-xs text-chocolate"
                data-testid="stale-conflicts-panel"
              >
                <p className="font-bold">
                  Stale Conflicts ({conflicts.length} skipped unless &quot;Overwrite stale conflicts&quot; is ticked):
                </p>
                <ul className="mt-1 list-disc space-y-0.5 ps-5 text-[11px] text-chocolate-soft">
                  {conflicts.map((c, i) => (
                    <li key={i}>
                      Row {c.row} ({c.sku ?? c.slug}) — exported {c.csvUpdatedAt}, DB updated {c.dbUpdatedAt}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Server Feedback */}
        {serverResponse && (
          <div
            data-testid="bulk-csv-server-result"
            className="space-y-2 rounded-[16px] border border-chocolate/15 bg-cream p-3 text-xs"
          >
            <p className="font-bold text-chocolate">
              Created {serverResponse.created_products} products · Updated{" "}
              {serverResponse.updated_products ?? 0} products · {serverResponse.updated_variants ?? 0}{" "}
              variants updated
            </p>
            {serverResponse.skipped_rows.length > 0 && (
              <ul className="max-h-28 list-disc space-y-1 overflow-y-auto ps-5 text-chocolate-soft">
                {serverResponse.skipped_rows.map((s, idx) => (
                  <li key={idx}>
                    Row {s.row} (<code>{s.slug}</code>): {s.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

            </div>

            {/* Fixed Footer */}
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-chocolate/10 bg-white px-6 py-4">
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                Close
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={!canSubmit || submitting}
                loading={submitting}
                onClick={() => void handleSubmit()}
                data-testid="submit-bulk-csv"
              >
                {mode === "create_drafts"
                  ? `Import ${validGroupsCount} Product${validGroupsCount === 1 ? "" : "s"} as Drafts`
                  : "Confirm & Apply Import"}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
