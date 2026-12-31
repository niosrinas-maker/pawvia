import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, AdminSubscriptionSummary } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { SubscriptionsClient } from "@/components/admin/SubscriptionsClient";

export const dynamic = "force-dynamic";

const EMPTY_SUMMARY: AdminSubscriptionSummary = {
  active_count: 0,
  paused_count: 0,
  cancelled_count: 0,
  upcoming_7_days_count: 0,
  subscriptions: [],
};

export default async function AdminSubscriptionsPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let summary: AdminSubscriptionSummary = EMPTY_SUMMARY;
  let migrationWarning: string | null = null;
  let lowStockCount = 0;
  let productCount = 0;

  if (supabase) {
    const [subRes, lowRes, pCount] = await Promise.all([
      supabase.rpc("admin_subscription_summary"),
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);
    if (subRes.error || !subRes.data) {
      migrationWarning = subRes.error?.message ?? "RPC returned empty.";
    } else {
      summary = subRes.data as unknown as AdminSubscriptionSummary;
    }
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
    productCount = pCount;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={productCount}
    >
      <SubscriptionsClient initialSummary={summary} migrationWarning={migrationWarning} />
    </AdminShell>
  );
}
