import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, ReviewRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { ReviewsModerationClient } from "@/components/admin/ReviewsModerationClient";

export const dynamic = "force-dynamic";

export default async function AdminReviewsPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let reviews: ReviewRow[] = [];
  let lowStockCount = 0;
  let productCount = 0;

  if (supabase) {
    const [revRes, lowRes, pCount] = await Promise.all([
      supabase.from("reviews").select("*").order("created_at", { ascending: false }),
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);
    reviews = (revRes.data ?? []) as unknown as ReviewRow[];
    lowStockCount = ((lowRes.data ?? []) as unknown as AdminLowStockRow[]).length;
    productCount = pCount;
  }

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStockCount}
      productCount={productCount}
    >
      <ReviewsModerationClient initialReviews={reviews} />
    </AdminShell>
  );
}
