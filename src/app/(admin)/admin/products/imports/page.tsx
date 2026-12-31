import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, ImportBatchRow, ImportChangeRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { ImportHistoryClient } from "@/components/admin/ImportHistoryClient";

export const dynamic = "force-dynamic";

export default async function AdminImportHistoryPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let batches: ImportBatchRow[] = [];
  let changes: ImportChangeRow[] = [];
  let lowStockCount = 0;
  let productCount = 0;

  if (supabase) {
    const [batchRes, changeRes, lowRes, pCount] = await Promise.all([
      supabase
        .from("import_batches")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("import_changes")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);
    batches = (batchRes.data ?? []) as unknown as ImportBatchRow[];
    changes = (changeRes.data ?? []) as unknown as ImportChangeRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
    productCount = pCount;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={productCount}
    >
      <ImportHistoryClient initialBatches={batches} initialChanges={changes} />
    </AdminShell>
  );
}
