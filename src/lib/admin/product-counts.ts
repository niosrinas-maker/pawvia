export interface AdminProductCounts {
  all: number;
  drafts: number;
  active: number;
}

export function summarizeAdminProductCounts(
  products: ReadonlyArray<{ is_active: boolean }>,
): AdminProductCounts {
  const drafts = products.filter((p) => !p.is_active).length;
  const active = products.length - drafts;
  return {
    all: products.length,
    drafts,
    active,
  };
}
