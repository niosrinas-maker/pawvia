"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ClipboardCheck, Copy, Sparkles, Wand2, X } from "lucide-react";
import {
  applyAutoFillToEditorState,
  parseProductAutoFillJson,
  PRODUCT_IMPORT_AI_PROMPT,
  PRODUCT_IMPORT_TEMPLATE_JSON,
  type EditorAutoFillState,
} from "@/lib/product-import";
import type { ImportIssue } from "@/lib/product-import";
import { useSafeReducedMotion } from "@/lib/motion";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

interface PasteJsonAutoFillModalProps {
  open: boolean;
  onClose: () => void;
  editorMode: "create" | "edit";
  currentState: EditorAutoFillState;
  onApply: (nextState: EditorAutoFillState, toastSummary: string, hasWarnings: boolean) => void;
}

export function PasteJsonAutoFillModal({
  open,
  onClose,
  editorMode,
  currentState,
  onApply,
}: PasteJsonAutoFillModalProps) {
  const { toast } = useToast();
  const reduced = useSafeReducedMotion();
  const [rawText, setRawText] = useState("");
  const [overwriteExisting, setOverwriteExisting] = useState(editorMode === "create");
  const [errors, setErrors] = useState<ImportIssue[]>([]);
  const [copiedWhich, setCopiedWhich] = useState<"template" | "prompt" | null>(null);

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

  const handleCopy = async (kind: "template" | "prompt") => {
    const content =
      kind === "template" ? PRODUCT_IMPORT_TEMPLATE_JSON : PRODUCT_IMPORT_AI_PROMPT;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedWhich(kind);
      toast(
        kind === "template"
          ? "Copied example JSON template"
          : "Copied AI prompt (paste into any AI chat with supplier text)",
      );
      window.setTimeout(() => setCopiedWhich(null), 1800);
    } catch {
      toast("Clipboard permission blocked — copy manually from docs/console.", "error");
    }
  };

  const handleApply = () => {
    setErrors([]);
    const parsedPrice = Number.parseFloat(currentState.priceStr);
    const result = parseProductAutoFillJson(rawText, {
      currentCategory: currentState.category,
      currentSlug: currentState.slug,
      currentNameEn: currentState.nameEn,
      currentPriceKwd: Number.isFinite(parsedPrice) ? parsedPrice : null,
    });

    if (result.errors.length > 0) {
      setErrors(result.errors);
      return;
    }

    const applied = applyAutoFillToEditorState(currentState, result, {
      editorMode,
      overwriteExisting: editorMode === "create" ? true : overwriteExisting,
    });

    const baseMsg = `Filled ${applied.filledFieldsCount} field${
      applied.filledFieldsCount === 1 ? "" : "s"
    }, ${applied.appliedVariantsCount} variant${
      applied.appliedVariantsCount === 1 ? "" : "s"
    }`;
    const warningSuffix =
      result.warnings.length > 0
        ? ` (${result.warnings.length} warning${
            result.warnings.length === 1 ? "" : "s"
          }: ${result.warnings[0]!.message})`
        : "";

    onApply(applied.next, `${baseMsg}${warningSuffix}`, result.warnings.length > 0);
    onClose();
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
          aria-label="Paste JSON Auto-Fill"
          onClick={onClose}
        >
          <motion.div
            initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: reduced ? 0 : 0.24, ease: "easeOut" }}
            className="flex flex-col max-h-[90dvh] w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl text-start"
            data-testid="paste-json-modal"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Fixed Header */}
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-chocolate/10 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-chocolate text-start">
                Paste JSON Auto-Fill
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
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3 px-6 py-4">
        <p className="text-xs leading-relaxed text-chocolate-soft">
          Paste product JSON from a supplier sheet or AI chat. Existing uploaded photos, 3D model,
          animation preset, and active status are never changed, and nothing is saved until you click{" "}
          <strong>Save Product</strong>.
        </p>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void handleCopy("template")}
            data-testid="copy-json-template"
          >
            {copiedWhich === "template" ? (
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Copy Template</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleCopy("prompt")}
            data-testid="copy-ai-prompt"
          >
            {copiedWhich === "prompt" ? (
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Copy AI Prompt</span>
          </Button>
        </div>

        <textarea
          aria-label="Product JSON payload"
          data-testid="paste-json-textarea"
          rows={9}
          dir="ltr"
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            if (errors.length > 0) setErrors([]);
          }}
          placeholder='{ "name_en": "Winter Knit Sweater", "name_ar": "كنزة شتوية", ... }'
          className="w-full rounded-[16px] border border-chocolate/15 bg-cream p-3 font-mono text-xs text-chocolate placeholder:text-chocolate-soft/60 focus:border-blush-deep focus:outline-none"
        />

        {editorMode === "edit" && (
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-peach/55 px-3.5 py-1.5 text-xs font-bold text-chocolate">
            <input
              type="checkbox"
              checked={overwriteExisting}
              onChange={(e) => setOverwriteExisting(e.target.checked)}
              data-testid="paste-json-overwrite"
              className="h-4 w-4 accent-chocolate"
            />
            <span>Overwrite fields that already have values</span>
          </label>
        )}

        {errors.length > 0 && (
          <div
            role="alert"
            data-testid="paste-json-errors"
            className="max-h-36 space-y-1 overflow-y-auto rounded-[16px] border border-danger/30 bg-danger/10 p-3 text-xs text-danger"
          >
            {errors.map((err, idx) => (
              <p key={idx}>
                <strong className="font-mono">{err.path}:</strong> {err.message}
              </p>
            ))}
          </div>
        )}

            </div>

            {/* Fixed Footer */}
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-chocolate/10 bg-white px-6 py-4">
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleApply}
                data-testid="apply-json-autofill"
              >
                <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Apply to Form</span>
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
