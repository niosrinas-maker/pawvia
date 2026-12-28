"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronRight, History, RotateCcw } from "lucide-react";
import type { ImportBatchRow, ImportChangeRow } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

interface UndoApiResponse {
  ok?: boolean;
  error?: string;
  undo_batch_id?: string;
  restored_count?: number;
  deleted_drafts_count?: number;
  skipped_count?: number;
  skipped_details?: Array<{
    entity: string;
    entity_id: string;
    field: string;
    reason: string;
  }>;
}

const MODE_LABELS: Record<ImportBatchRow["mode"], { label: string; variant: "neutral" | "success" | "low_stock" | "sale" }> = {
  create_drafts: { label: "Create Drafts", variant: "neutral" },
  update_prices_stock: { label: "Update Prices & Stock", variant: "success" },
  update_drafts_full: { label: "Update Drafts", variant: "low_stock" },
  undo: { label: "Undo Batch", variant: "sale" },
};

export function ImportHistoryClient({
  initialBatches,
  initialChanges,
}: {
  initialBatches: ImportBatchRow[];
  initialChanges: ImportChangeRow[];
}) {
  const { toast } = useToast();
  const [batches, setBatches] = useState<ImportBatchRow[]>(initialBatches);
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [lastUndoReport, setLastUndoReport] = useState<UndoApiResponse | null>(null);

  const changesByBatch = useMemo(() => {
    const map = new Map<string, ImportChangeRow[]>();
    for (const c of initialChanges) {
      const arr = map.get(c.batch_id) ?? [];
      arr.push(c);
      map.set(c.batch_id, arr);
    }
    return map;
  }, [initialChanges]);

  const undoneSourceIds = useMemo(() => {
    const ids = new Set<string>();
    for (const b of batches) {
      if (b.mode === "undo" && typeof b.summary?.undone_batch_id === "string") {
        ids.add(b.summary.undone_batch_id);
      }
    }
    return ids;
  }, [batches]);

  const handleUndo = async (batch: ImportBatchRow) => {
    if (undoingId || batch.mode === "undo") return;
    setUndoingId(batch.id);
    setLastUndoReport(null);

    try {
      const res = await fetch(`/api/admin/products/imports/${batch.id}/undo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const json = (await res.json()) as UndoApiResponse;

      if (!res.ok || !json.ok) {
        toast(json.error ?? "Undo failed.", "error");
        return;
      }

      setLastUndoReport(json);
      if (json.undo_batch_id) {
        const undoBatch: ImportBatchRow = {
          id: json.undo_batch_id,
          admin_user_id: batch.admin_user_id,
          mode: "undo",
          file_name: `undo:${batch.file_name ?? batch.id}`,
          file_sha256: null,
          summary: {
            undone_batch_id: batch.id,
            restored_count: json.restored_count ?? 0,
            deleted_drafts_count: json.deleted_drafts_count ?? 0,
            skipped_count: json.skipped_count ?? 0,
          },
          created_at: new Date().toISOString(),
        };
        setBatches((prev) => [undoBatch, ...prev]);
      }

      toast(
        `Undo complete: restored ${json.restored_count ?? 0} fields, removed ${
          json.deleted_drafts_count ?? 0
        } untouched drafts${(json.skipped_count ?? 0) > 0 ? ` (${json.skipped_count} skipped)` : ""}`,
        (json.skipped_count ?? 0) > 0 ? "warning" : "success",
      );
    } catch {
      toast("Network error running batch undo.", "error");
    } finally {
      setUndoingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/admin/products"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-chocolate-soft hover:text-chocolate"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Products</span>
          </Link>
          <h1 className="mt-1 flex items-center gap-2 font-display text-3xl font-bold text-chocolate">
            <History className="h-7 w-7 text-chocolate" aria-hidden="true" />
            <span>Import History &amp; Safe Undo</span>
          </h1>
          <p className="text-sm text-chocolate-soft">
            Audit CSV batches recorded in <code>import_batches</code> and safely revert unmodified fields or unused drafts.
          </p>
        </div>
      </div>

      {lastUndoReport && (
        <div
          className="rounded-[20px] border border-chocolate/15 bg-peach/50 p-4 text-xs text-chocolate"
          data-testid="undo-result-banner"
        >
          <p className="font-bold">
            Undo summary: {lastUndoReport.restored_count ?? 0} field(s) restored,{" "}
            {lastUndoReport.deleted_drafts_count ?? 0} draft(s) removed,{" "}
            {lastUndoReport.skipped_count ?? 0} skipped.
          </p>
          {lastUndoReport.skipped_details && lastUndoReport.skipped_details.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 ps-5 text-chocolate-soft">
              {lastUndoReport.skipped_details.map((s, idx) => (
                <li key={idx}>
                  <code className="font-mono">{s.entity}.{s.field}</code> — {s.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {batches.length === 0 ? (
        <div className="rounded-[24px] border border-chocolate/10 bg-white p-10 text-center text-sm text-chocolate-soft shadow-paw-soft">
          No CSV import batches recorded yet.
        </div>
      ) : (
        <div className="space-y-3" data-testid="import-batches-list">
          {batches.map((batch) => {
            const meta = MODE_LABELS[batch.mode] ?? MODE_LABELS.create_drafts;
            const summary = batch.summary ?? {};
            const batchChanges = changesByBatch.get(batch.id) ?? [];
            const expanded = expandedBatchId === batch.id;
            const alreadyUndone = undoneSourceIds.has(batch.id);

            return (
              <div
                key={batch.id}
                data-testid={`import-batch-${batch.id}`}
                className="rounded-[22px] border border-chocolate/10 bg-white p-4 shadow-paw-soft"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                      {alreadyUndone && <Badge variant="neutral">Undone</Badge>}
                      <span className="font-display text-sm font-bold text-chocolate">
                        {batch.file_name || "CSV Import"}
                      </span>
                    </div>
                    <p className="text-xs text-chocolate-soft">
                      {new Date(batch.created_at).toLocaleString()} ·{" "}
                      {batch.file_sha256 ? `sha256: ${batch.file_sha256.slice(0, 12)}… · ` : ""}
                      {Object.entries(summary)
                        .filter(([k]) => k !== "undone_batch_id")
                        .map(([k, v]) => `${k.replaceAll("_", " ")}: ${String(v)}`)
                        .join(" · ")}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {batchChanges.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setExpandedBatchId(expanded ? null : batch.id)}
                      >
                        {expanded ? (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{batchChanges.length} changes</span>
                      </Button>
                    )}

                    {batch.mode !== "undo" && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={alreadyUndone || undoingId !== null}
                        loading={undoingId === batch.id}
                        onClick={() => void handleUndo(batch)}
                        data-testid={`undo-batch-${batch.id}`}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{alreadyUndone ? "Already Undone" : "Undo"}</span>
                      </Button>
                    )}
                  </div>
                </div>

                {expanded && batchChanges.length > 0 && (
                  <div className="mt-3 max-h-56 overflow-auto rounded-[14px] border border-chocolate/10 bg-cream/60 p-3 text-xs">
                    <table className="w-full text-start">
                      <thead>
                        <tr className="text-[11px] uppercase text-chocolate-soft">
                          <th className="py-1 pe-3 text-start">Entity</th>
                          <th className="py-1 pe-3 text-start">Field</th>
                          <th className="py-1 pe-3 text-start">Old Value</th>
                          <th className="py-1 text-start">New Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-chocolate/8 font-mono text-[11px]">
                        {batchChanges.map((ch) => (
                          <tr key={ch.id}>
                            <td className="py-1 pe-3">{ch.entity}</td>
                            <td className="py-1 pe-3 font-bold">{ch.field}</td>
                            <td className="py-1 pe-3 text-chocolate-soft">
                              {JSON.stringify(ch.old_value)}
                            </td>
                            <td className="py-1 text-chocolate">
                              {JSON.stringify(ch.new_value)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
