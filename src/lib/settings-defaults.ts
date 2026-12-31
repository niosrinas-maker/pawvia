import { STORE_CONFIG } from "@/lib/config";
import type { StoreSettingsBundle } from "@/types/db";

export const DEFAULT_STORE_SETTINGS: StoreSettingsBundle = {
  delivery: {
    standard_fee_kwd: STORE_CONFIG.standardDeliveryFeeKwd,
    free_threshold_kwd: STORE_CONFIG.freeDeliveryThresholdKwd,
  },
  express: {
    enabled: false,
    fee_kwd: STORE_CONFIG.expressDeliveryFeeKwd,
    cutoff_time: `${String(STORE_CONFIG.expressCutoffHourKuwait).padStart(2, "0")}:00`,
    service_hours: "09:00-21:00",
    area_slugs: [],
    promise_minutes: null,
  },
  rewards: {
    enabled: false,
    points_per_kwd: 1,
    kwd_per_100_points: 1.0,
  },
  subscription: {
    enabled: false,
    intervals: [2, 4, 6],
    default_discount_percent: 10,
  },
  sizing: {
    bed_clearance_cm: 15,
  },
};
