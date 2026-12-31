import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, CareArticleRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { CareAdminClient } from "@/components/admin/CareAdminClient";

export const dynamic = "force-dynamic";

export default async function AdminCarePage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let articles: CareArticleRow[] = [];
  let lowStockCount = 0;
  let productCount = 0;

  if (supabase) {
    const [artRes, lowRes, pCount] = await Promise.all([
      supabase.from("care_articles").select("*").order("created_at", { ascending: false }),
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);
    articles = (artRes.data ?? []) as unknown as CareArticleRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
    productCount = pCount;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={productCount}
    >
      <CareAdminClient initialArticles={articles} />
    </AdminShell>
  );
}
