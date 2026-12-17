import { requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import { getStoreSettings } from "@/lib/supabase/settings";
import type { AdminLowStockRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { SettingsClient } from "@/components/admin/SettingsClient";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let lowStockCount = 0;
  const settings = await getStoreSettings();

  if (supabase) {
    const lowRes = await supabase.rpc("admin_low_stock");
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
  }

  return (
    <AdminShell adminEmail={session.email} lowStockCount={lowStockCount}>
      <SettingsClient initialSettings={settings} />
    </AdminShell>
  );
}
