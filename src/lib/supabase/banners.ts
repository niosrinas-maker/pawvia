import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createPublicServerClient } from "@/lib/supabase/server";
import type { BannerPlacement, BannerRow } from "@/types/db";

async function fetchActiveBannerUncached(placement: BannerPlacement): Promise<BannerRow | null> {
  const supabase = createPublicServerClient();
  if (!supabase) return null;

  try {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from("banners")
      .select("*")
      .eq("placement", placement)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });

    if (error || !data || data.length === 0) return null;

    const valid = (data as unknown as BannerRow[]).find((b) => {
      const started = !b.starts_at || b.starts_at <= nowIso;
      const notEnded = !b.ends_at || b.ends_at >= nowIso;
      return started && notEnded;
    });

    return valid ?? null;
  } catch {
    return null;
  }
}

const getCachedBanner = unstable_cache(
  async (placement: BannerPlacement) => fetchActiveBannerUncached(placement),
  ["active-banner-by-placement"],
  { revalidate: 60, tags: ["catalog-counts"] },
);

export const getActiveBanner = cache(async (placement: BannerPlacement): Promise<BannerRow | null> => {
  return getCachedBanner(placement);
});
