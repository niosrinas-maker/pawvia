import { unstable_cache } from "next/cache";
import { DEMO_PET_TIPS } from "@/lib/demo-data";
import { createPublicServerClient } from "@/lib/supabase/server";
import type { PetTipRow } from "@/types/db";

async function fetchActivePetTipsUncached(): Promise<PetTipRow[]> {
  const supabase = createPublicServerClient();
  if (!supabase) return DEMO_PET_TIPS;

  try {
    const { data, error } = await supabase
      .from("pet_tips")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error || !data || data.length === 0) {
      return DEMO_PET_TIPS;
    }

    return data as unknown as PetTipRow[];
  } catch {
    return DEMO_PET_TIPS;
  }
}

const getCachedPetTips = unstable_cache(
  async () => fetchActivePetTipsUncached(),
  ["active-pet-tips"],
  { revalidate: 300, tags: ["collection-counts", "catalog-counts"] },
);

export async function getActivePetTips(): Promise<PetTipRow[]> {
  return getCachedPetTips();
}
