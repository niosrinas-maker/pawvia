"use client";

import { useState, type FormEvent } from "react";
import { Award, Repeat, Ruler, Save, Truck, Zap } from "lucide-react";
import { storeSettingsBundleSchema } from "@/lib/admin/schemas";
import { KUWAIT_GOVERNORATES } from "@/lib/kuwait";
import type { StoreSettingsBundle } from "@/types/db";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Input } from "@/components/ui/FormFields";
import { useToast } from "@/components/ui/Toast";

export function SettingsClient({ initialSettings }: { initialSettings: StoreSettingsBundle }) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  // Delivery & Express
  const [standardFeeStr, setStandardFeeStr] = useState(
    initialSettings.delivery.standard_fee_kwd.toFixed(3),
  );
  const [freeThresholdStr, setFreeThresholdStr] = useState(
    initialSettings.delivery.free_threshold_kwd.toFixed(3),
  );
  const [expressEnabled, setExpressEnabled] = useState(initialSettings.express.enabled);
  const [expressFeeStr, setExpressFeeStr] = useState(
    initialSettings.express.fee_kwd.toFixed(3),
  );
  const [cutoffTime, setCutoffTime] = useState(initialSettings.express.cutoff_time);
  const [serviceHours, setServiceHours] = useState(initialSettings.express.service_hours);
  const [promiseMinutesStr, setPromiseMinutesStr] = useState(
    initialSettings.express.promise_minutes ? String(initialSettings.express.promise_minutes) : "",
  );
  const [areaSlugs, setAreaSlugs] = useState<string[]>(initialSettings.express.area_slugs);

  // Rewards
  const [rewardsEnabled, setRewardsEnabled] = useState(initialSettings.rewards.enabled);
  const [pointsPerKwdStr, setPointsPerKwdStr] = useState(
    String(initialSettings.rewards.points_per_kwd),
  );
  const [kwdPer100Str, setKwdPer100Str] = useState(
    initialSettings.rewards.kwd_per_100_points.toFixed(3),
  );

  // Subscriptions
  const [subEnabled, setSubEnabled] = useState(initialSettings.subscription.enabled);
  const [intervals, setIntervals] = useState<Array<2 | 4 | 6>>(
    initialSettings.subscription.intervals,
  );
  const [subDiscountStr, setSubDiscountStr] = useState(
    String(initialSettings.subscription.default_discount_percent),
  );

  // Sizing
  const [bedClearanceStr, setBedClearanceStr] = useState(
    String(initialSettings.sizing.bed_clearance_cm),
  );

  const toggleInterval = (weeks: 2 | 4 | 6) => {
    setIntervals((prev) =>
      prev.includes(weeks)
        ? prev.length > 1
          ? prev.filter((w) => w !== weeks)
          : prev
        : ([...prev, weeks].sort((a, b) => a - b) as Array<2 | 4 | 6>),
    );
  };

  const toggleArea = (areaNameEn: string) => {
    setAreaSlugs((prev) =>
      prev.includes(areaNameEn) ? prev.filter((a) => a !== areaNameEn) : [...prev, areaNameEn],
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const payload: StoreSettingsBundle = {
      delivery: {
        standard_fee_kwd: Number.parseFloat(standardFeeStr) || 0,
        free_threshold_kwd: Number.parseFloat(freeThresholdStr) || 0,
      },
      express: {
        enabled: expressEnabled,
        fee_kwd: Number.parseFloat(expressFeeStr) || 0,
        cutoff_time: cutoffTime.trim(),
        service_hours: serviceHours.trim(),
        area_slugs: areaSlugs,
        promise_minutes: promiseMinutesStr.trim() ? Number.parseInt(promiseMinutesStr, 10) : null,
      },
      rewards: {
        enabled: rewardsEnabled,
        points_per_kwd: Math.max(0, Number.parseInt(pointsPerKwdStr, 10) || 0),
        kwd_per_100_points: Number.parseFloat(kwdPer100Str) || 0,
      },
      subscription: {
        enabled: subEnabled,
        intervals,
        default_discount_percent: Number.parseFloat(subDiscountStr) || 0,
      },
      sizing: {
        bed_clearance_cm: Math.max(0, Number.parseInt(bedClearanceStr, 10) || 0),
      },
    };

    const parsed = storeSettingsBundleSchema.safeParse(payload);
    if (!parsed.success) {
      toast(parsed.error.issues[0]?.message ?? "Check settings fields.", "error");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast(data.error ?? "Failed to save store settings.", "error");
        return;
      }
      toast("Store settings saved and cache refreshed!");
    } catch {
      toast("Network error saving store settings.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-chocolate">Store Settings</h1>
          <p className="text-sm text-chocolate-soft">
            Configure Kuwait delivery, Express cutoff &amp; coverage, Rewards, Subscribe &amp; Save,
            and Pet Sizing defaults.
          </p>
        </div>
        <Button type="submit" variant="primary" loading={saving}>
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>Save Settings</span>
        </Button>
      </div>

      {/* Delivery & Express */}
      <section className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold text-chocolate">
          <Truck className="h-5 w-5 text-blush-deep" aria-hidden="true" />
          <span>Delivery &amp; Express Service</span>
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            id="set-std-fee"
            type="number"
            step="0.001"
            min="0"
            label="Standard Delivery Fee (KWD)"
            value={standardFeeStr}
            onChange={(e) => setStandardFeeStr(e.target.value)}
          />
          <Input
            id="set-free-thresh"
            type="number"
            step="0.001"
            min="0"
            label="Free Shipping Threshold (KWD)"
            value={freeThresholdStr}
            onChange={(e) => setFreeThresholdStr(e.target.value)}
          />
          <Input
            id="set-exp-fee"
            type="number"
            step="0.001"
            min="0"
            label="Express Fee (KWD)"
            value={expressFeeStr}
            onChange={(e) => setExpressFeeStr(e.target.value)}
          />
          <Input
            id="set-exp-mins"
            type="number"
            min="10"
            max="1440"
            label="Promise Minutes (optional)"
            placeholder="e.g. 90"
            value={promiseMinutesStr}
            onChange={(e) => setPromiseMinutesStr(e.target.value)}
          />
          <Input
            id="set-exp-cutoff"
            label="Express Cutoff Time (HH:MM AST)"
            placeholder="17:00"
            value={cutoffTime}
            onChange={(e) => setCutoffTime(e.target.value)}
          />
          <Input
            id="set-exp-hours"
            label="Express Service Hours (HH:MM-HH:MM)"
            placeholder="09:00-21:00"
            value={serviceHours}
            onChange={(e) => setServiceHours(e.target.value)}
          />
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-peach/65 px-4 py-2 text-xs font-bold text-chocolate">
          <input
            type="checkbox"
            checked={expressEnabled}
            onChange={(e) => setExpressEnabled(e.target.checked)}
            className="h-4 w-4 accent-chocolate"
          />
          <Zap className="h-3.5 w-3.5 text-blush-deep" aria-hidden="true" />
          <span>Enable Express Same-Day Delivery in Kuwait</span>
        </label>

        <div className="space-y-2 border-t border-chocolate/10 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-chocolate">
              Covered Express Kuwait Areas ({areaSlugs.length === 0 ? "All areas covered" : `${areaSlugs.length} selected`})
            </p>
            {areaSlugs.length > 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setAreaSlugs([])}>
                Allow All Areas
              </Button>
            )}
          </div>
          <div className="space-y-2 max-h-56 overflow-y-auto rounded-[16px] bg-cream/65 p-3">
            {KUWAIT_GOVERNORATES.map((gov) => (
              <div key={gov.id} className="space-y-1">
                <p className="text-[11px] font-bold uppercase text-chocolate-soft">{gov.name_en}</p>
                <div className="flex flex-wrap gap-1.5">
                  {gov.areas.map((area) => (
                    <Chip
                      key={area.id}
                      selected={areaSlugs.includes(area.name_en)}
                      onClick={() => toggleArea(area.name_en)}
                    >
                      {area.name_en}
                    </Chip>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Rewards + Subscriptions + Sizing */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Rewards */}
        <section className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-chocolate">
            <Award className="h-5 w-5 text-blush-deep" aria-hidden="true" />
            <span>Rewards Program</span>
          </h2>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-peach/65 px-4 py-2 text-xs font-bold text-chocolate">
            <input
              type="checkbox"
              checked={rewardsEnabled}
              onChange={(e) => setRewardsEnabled(e.target.checked)}
              className="h-4 w-4 accent-chocolate"
            />
            <span>Enable Pawvia Rewards</span>
          </label>
          <Input
            id="set-pts-kwd"
            type="number"
            min="0"
            label="Points Earned per 1.000 KWD"
            value={pointsPerKwdStr}
            onChange={(e) => setPointsPerKwdStr(e.target.value)}
          />
          <Input
            id="set-kwd-100"
            type="number"
            step="0.001"
            min="0"
            label="Store Credit per 100 pts (KWD)"
            value={kwdPer100Str}
            onChange={(e) => setKwdPer100Str(e.target.value)}
          />
        </section>

        {/* Subscribe & Save */}
        <section className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-chocolate">
            <Repeat className="h-5 w-5 text-blush-deep" aria-hidden="true" />
            <span>Subscribe &amp; Save</span>
          </h2>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-peach/65 px-4 py-2 text-xs font-bold text-chocolate">
            <input
              type="checkbox"
              checked={subEnabled}
              onChange={(e) => setSubEnabled(e.target.checked)}
              className="h-4 w-4 accent-chocolate"
            />
            <span>Enable Repeat Subscriptions</span>
          </label>
          <div>
            <p className="mb-2 text-xs font-bold text-chocolate">Allowed Repeat Intervals</p>
            <div className="flex flex-wrap gap-2">
              {([2, 4, 6] as const).map((w) => (
                <Chip key={w} selected={intervals.includes(w)} onClick={() => toggleInterval(w)}>
                  Every {w} weeks
                </Chip>
              ))}
            </div>
          </div>
          <Input
            id="set-sub-disc"
            type="number"
            step="0.5"
            min="0"
            max="30"
            label="Default Discount % (0–30)"
            value={subDiscountStr}
            onChange={(e) => setSubDiscountStr(e.target.value)}
          />
        </section>

        {/* Sizing */}
        <section className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-chocolate">
            <Ruler className="h-5 w-5 text-blush-deep" aria-hidden="true" />
            <span>Pet Size Finder</span>
          </h2>
          <Input
            id="set-bed-clearance"
            type="number"
            min="0"
            max="60"
            label="Bed Comfort Clearance (cm)"
            hint="Added onto pet body length when matching beds & loungers"
            value={bedClearanceStr}
            onChange={(e) => setBedClearanceStr(e.target.value)}
          />
        </section>
      </div>
    </form>
  );
}
