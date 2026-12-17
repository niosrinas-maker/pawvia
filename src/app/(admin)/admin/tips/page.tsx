import { requireAdminSession } from "@/lib/supabase/admin";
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

  if (supabase) {
    const [tipsRes, lowRes] = await Promise.all([
      supabase.from("pet_tips").select("*").order("sort_order", { ascending: true }),
      supabase.rpc("admin_low_stock"),
    ]);
    tips = (tipsRes.data ?? []) as unknown as PetTipRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
  }

  return (
    <AdminShell adminEmail={session.email} lowStockCount={lowStockCount}>
      <TipsClient initialTips={tips} />
    </AdminShell>
  );
}
