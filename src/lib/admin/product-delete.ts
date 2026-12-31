export interface DraftDeleteCandidate {
  id: string;
  is_active: boolean;
}

export interface DraftDeleteReferenceCounts {
  referencingOrderCount: number;
  referencingSubscriptionCount: number;
}

export interface DraftDeleteGuardResult {
  canDelete: boolean;
  status: 200 | 409;
  reason: string | null;
}

export function formatDraftDeleteConflictMessage(
  counts: DraftDeleteReferenceCounts,
): string {
  const parts: string[] = [];
  if (counts.referencingOrderCount > 0) {
    parts.push(
      `${counts.referencingOrderCount} order${counts.referencingOrderCount === 1 ? "" : "s"}`,
    );
  }
  if (counts.referencingSubscriptionCount > 0) {
    parts.push(
      `${counts.referencingSubscriptionCount} subscription${counts.referencingSubscriptionCount === 1 ? "" : "s"}`,
    );
  }
  return `Cannot permanently delete this draft because it is referenced by ${parts.join(" and ")}.`;
}

export function evaluateDraftDeleteGuard(
  product: DraftDeleteCandidate,
  counts: DraftDeleteReferenceCounts,
): DraftDeleteGuardResult {
  if (product.is_active) {
    return {
      canDelete: false,
      status: 409,
      reason:
        "Only inactive Draft products can be permanently deleted. Deactivate the product first.",
    };
  }

  if (counts.referencingOrderCount > 0 || counts.referencingSubscriptionCount > 0) {
    return {
      canDelete: false,
      status: 409,
      reason: formatDraftDeleteConflictMessage(counts),
    };
  }

  return {
    canDelete: true,
    status: 200,
    reason: null,
  };
}

export function countOrderItemsReferencingProduct(
  rows: Array<{ items?: unknown }>,
  productId: string,
  variantIds: readonly string[],
): number {
  const variantSet = new Set(variantIds);
  let total = 0;

  for (const row of rows) {
    if (!Array.isArray(row.items)) continue;
    const matched = row.items.some((entry) => {
      if (!entry || typeof entry !== "object") return false;
      const item = entry as { product_id?: unknown; variant_id?: unknown };
      if (item.product_id === productId) return true;
      if (typeof item.variant_id === "string" && variantSet.has(item.variant_id)) {
        return true;
      }
      return false;
    });
    if (matched) total += 1;
  }

  return total;
}
