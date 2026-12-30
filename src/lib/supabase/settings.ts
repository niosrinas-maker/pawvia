import { cache } from "react";
import { unstable_cache } from "next/cache";
import { DEFAULT_STORE_SETTINGS } from "@/lib/settings-defaults";
import { SEEDED_BREEDS } from "@/lib/size-finder-breeds";
import { createPublicServerClient } from "@/lib/supabase/server";
import type { BreedRow, StoreSettingsBundle } from "@/types/db";

export { DEFAULT_STORE_SETTINGS };

function mergeSettingsRows(rows: Array<{ key: string; value: unknown }>): StoreSettingsBundle {
  const result: StoreSettingsBundle = {
    delivery: { ...DEFAULT_STORE_SETTINGS.delivery },
    express: { ...DEFAULT_STORE_SETTINGS.express },
    rewards: { ...DEFAULT_STORE_SETTINGS.rewards },
    subscription: { ...DEFAULT_STORE_SETTINGS.subscription },
    sizing: { ...DEFAULT_STORE_SETTINGS.sizing },
  };

  for (const row of rows) {
    if (!row.value || typeof row.value !== "object") continue;
    const obj = row.value as Record<string, unknown>;

    if (row.key === "delivery") {
      if (typeof obj.standard_fee_kwd === "number") {
        result.delivery.standard_fee_kwd = obj.standard_fee_kwd;
      }
      if (typeof obj.free_threshold_kwd === "number") {
        result.delivery.free_threshold_kwd = obj.free_threshold_kwd;
      }
    } else if (row.key === "express") {
      if (typeof obj.enabled === "boolean") result.express.enabled = obj.enabled;
      if (typeof obj.fee_kwd === "number") result.express.fee_kwd = obj.fee_kwd;
      if (typeof obj.cutoff_time === "string") result.express.cutoff_time = obj.cutoff_time;
      if (typeof obj.service_hours === "string") result.express.service_hours = obj.service_hours;
      if (Array.isArray(obj.area_slugs)) {
        result.express.area_slugs = obj.area_slugs.filter(
          (a): a is string => typeof a === "string",
        );
      }
      if (typeof obj.promise_minutes === "number" || obj.promise_minutes === null) {
        result.express.promise_minutes = obj.promise_minutes;
      }
    } else if (row.key === "rewards") {
      if (typeof obj.enabled === "boolean") result.rewards.enabled = obj.enabled;
      if (typeof obj.points_per_kwd === "number") {
        result.rewards.points_per_kwd = obj.points_per_kwd;
      }
      if (typeof obj.kwd_per_100_points === "number") {
        result.rewards.kwd_per_100_points = obj.kwd_per_100_points;
      }
    } else if (row.key === "subscription") {
      if (typeof obj.enabled === "boolean") result.subscription.enabled = obj.enabled;
      if (Array.isArray(obj.intervals)) {
        const parsed = obj.intervals.filter(
          (v): v is 2 | 4 | 6 => v === 2 || v === 4 || v === 6,
        );
        if (parsed.length > 0) result.subscription.intervals = parsed;
      }
      if (typeof obj.default_discount_percent === "number") {
        result.subscription.default_discount_percent = obj.default_discount_percent;
      }
    } else if (row.key === "sizing") {
      if (typeof obj.bed_clearance_cm === "number") {
        result.sizing.bed_clearance_cm = obj.bed_clearance_cm;
      }
    }
  }

  return result;
}

async function fetchStoreSettingsUncached(): Promise<StoreSettingsBundle> {
  const supabase = createPublicServerClient();
  if (!supabase) return DEFAULT_STORE_SETTINGS;

  try {
    const { data, error } = await supabase.from("store_settings").select("key, value");
    if (error || !data || data.length === 0) {
      return DEFAULT_STORE_SETTINGS;
    }
    return mergeSettingsRows(data as Array<{ key: string; value: unknown }>);
  } catch {
    return DEFAULT_STORE_SETTINGS;
  }
}

const getCachedStoreSettings = unstable_cache(
  async () => fetchStoreSettingsUncached(),
  ["pawvia-store-settings"],
  { revalidate: 300, tags: ["store-settings", "catalog-counts"] },
);

export const getStoreSettings = cache(async (): Promise<StoreSettingsBundle> => {
  return getCachedStoreSettings();
});

async function fetchBreedsUncached(species?: "dog" | "cat"): Promise<BreedRow[]> {
  const fallback = species
    ? SEEDED_BREEDS.filter((b) => b.species === species)
    : SEEDED_BREEDS;

  const supabase = createPublicServerClient();
  if (!supabase) return fallback;

  try {
    let query = supabase.from("breeds").select("*").order("name_en", { ascending: true });
    if (species) {
      query = query.eq("species", species);
    }
    const { data, error } = await query;
    if (error || !data || data.length === 0) {
      return fallback;
    }
    return data as unknown as BreedRow[];
  } catch {
    return fallback;
  }
}

const getCachedBreeds = unstable_cache(
  async (species: string) => fetchBreedsUncached(species === "all" ? undefined : (species as "dog" | "cat")),
  ["pawvia-breeds-directory"],
  { revalidate: 300, tags: ["store-settings"] },
);

export const getBreeds = cache(async (species?: "dog" | "cat"): Promise<BreedRow[]> => {
  return getCachedBreeds(species ?? "all");
});
