import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, PetTipRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { TipsClient } from "@/components/admin/TipsClient";

export const dynamic = "force-dynamic";

export default async function AdminTipsPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let tips: PetTipRow[] = [];
  let lowStockCount = 0;
  let productCount = 0;

  if (supabase) {
    const [tipsRes, lowRes, pCount] = await Promise.all([
      supabase.from("pet_tips").select("*").order("sort_order", { ascending: true }),
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);
    tips = (tipsRes.data ?? []) as unknown as PetTipRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
    productCount = pCount;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={productCount}
    >
      <TipsClient initialTips={tips} />
    </AdminShell>
  );
}
