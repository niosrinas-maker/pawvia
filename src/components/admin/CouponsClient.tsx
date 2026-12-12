"use client";

import { useState, type FormEvent } from "react";
import { Cake, Plus, Shuffle, Trash2 } from "lucide-react";
import { couponFormSchema } from "@/lib/admin/schemas";
import { formatKWD } from "@/lib/format/currency";
import type { CouponRow } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormFields";
import { useToast } from "@/components/ui/Toast";

function generateReadableCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 5; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)] ?? "X";
  }
  return `PAW${suffix}`;
}

export function CouponsClient({ initialCoupons }: { initialCoupons: CouponRow[] }) {
  const { toast } = useToast();
  const [coupons, setCoupons] = useState<CouponRow[]>(initialCoupons);

  const [code, setCode] = useState("");
  const [type, setType] = useState<"percent" | "fixed">("percent");
  const [value, setValue] = useState("10");
  const [minOrder, setMinOrder] = useState("0.000");
  const [maxUses, setMaxUses] = useState("");
  const [perCustomerLimit, setPerCustomerLimit] = useState("1");
  const [startsAt, setStartsAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [maxDiscountKwd, setMaxDiscountKwd] = useState("");
  const [stackable, setStackable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generatingBirthdays, setGeneratingBirthdays] = useState(false);

  const handleGenerateBirthdays = async () => {
    setGeneratingBirthdays(true);
    try {
      const res = await fetch("/api/admin/coupons/birthdays", { method: "POST" });
      const data = (await res.json()) as { count?: number; codes?: string[]; error?: string };
      if (!res.ok) {
        toast(data.error ?? "Failed to generate birthday coupons", "error");
        return;
      }
      toast(`Generated ${data.count ?? 0} birthday coupon(s) for pets celebrating this month`);
      if ((data.count ?? 0) > 0) {
        const listRes = await fetch("/api/admin/coupons");
        const listData = (await listRes.json()) as { coupons?: CouponRow[] };
        if (listData.coupons) setCoupons(listData.coupons);
      }
    } catch {
      toast("Network error generating birthday coupons", "error");
    } finally {
      setGeneratingBirthdays(false);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = couponFormSchema.safeParse({
      code: code.trim().toUpperCase(),
      type,
      value: Number.parseFloat(value),
      min_order_kwd: Number.parseFloat(minOrder) || 0,
      max_uses: maxUses.trim() ? Number.parseInt(maxUses, 10) : null,
      per_customer_limit: perCustomerLimit.trim()
        ? Number.parseInt(perCustomerLimit, 10)
        : null,
      starts_at: startsAt ? new Date(startsAt).toISOString() : null,
      expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      max_discount_kwd: maxDiscountKwd.trim() ? Number.parseFloat(maxDiscountKwd) : null,
      stackable,
      is_active: true,
    });

    if (!parsed.success) {
      toast(parsed.error.issues[0]?.message ?? "Invalid coupon details.", "error");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await res.json()) as { coupon?: CouponRow; error?: string };
      if (!res.ok || !data.coupon) {
        toast(data.error ?? "Failed to create coupon", "error");
        return;
      }

      setCoupons((prev) => {
        const idx = prev.findIndex((c) => c.id === data.coupon!.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = data.coupon!;
          return next;
        }
        return [data.coupon!, ...prev];
      });
      setCode("");
      toast(`Saved coupon ${data.coupon.code}`);
    } catch {
      toast("Network error saving coupon", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (coupon: CouponRow) => {
    const next = !coupon.is_active;
    try {
      const res = await fetch("/api/admin/coupons", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: coupon.id, is_active: next }),
      });
      if (!res.ok) {
        toast("Failed to toggle coupon", "error");
        return;
      }
      setCoupons((prev) =>
        prev.map((c) => (c.id === coupon.id ? { ...c, is_active: next } : c)),
      );
      toast(`${coupon.code} is now ${next ? "active" : "paused"}`);
    } catch {
      toast("Network error toggling coupon", "error");
    }
  };

  const handleDelete = async (coupon: CouponRow) => {
    try {
      const res = await fetch(`/api/admin/coupons?id=${coupon.id}`, { method: "DELETE" });
      if (!res.ok) {
        toast("Failed to delete coupon", "error");
        return;
      }
      setCoupons((prev) => prev.filter((c) => c.id !== coupon.id));
      toast(`Deleted coupon ${coupon.code}`);
    } catch {
      toast("Network error deleting coupon", "error");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-chocolate">Coupons & VIP Codes</h1>
          <p className="text-sm text-chocolate-soft">
            Create percentage or KWD fixed discounts, usage limits, and schedules.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          loading={generatingBirthdays}
          onClick={handleGenerateBirthdays}
        >
          <Cake className="h-4 w-4" aria-hidden="true" />
          <span>Generate Birthday Coupons</span>
        </Button>
      </div>

      {/* Create Form */}
      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft"
      >
        <h2 className="font-display text-lg font-bold text-chocolate">Create / Update Coupon</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Input
                id="cp-code"
                label="Code *"
                placeholder="PAW15"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
            </div>
            <button
              type="button"
              onClick={() => setCode(generateReadableCode())}
              title="Generate readable code"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-peach text-chocolate hover:bg-blush/50 cursor-pointer"
            >
              <Shuffle className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <Select
            id="cp-type"
            label="Discount Type"
            value={type}
            onChange={(e) => setType(e.target.value as "percent" | "fixed")}
          >
            <option value="percent">Percentage (%)</option>
            <option value="fixed">Fixed Amount (KWD)</option>
          </Select>

          <Input
            id="cp-val"
            type="number"
            step={type === "fixed" ? "0.001" : "1"}
            min="0.001"
            label={type === "percent" ? "Percent (%)" : "Amount (KWD)"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />

          <Input
            id="cp-min"
            type="number"
            step="0.001"
            min="0"
            label="Min Order (KWD)"
            value={minOrder}
            onChange={(e) => setMinOrder(e.target.value)}
          />

          <Input
            id="cp-max"
            type="number"
            min="1"
            label="Max Total Uses (optional)"
            value={maxUses}
            onChange={(e) => setMaxUses(e.target.value)}
          />

          <Input
            id="cp-per-cust"
            type="number"
            min="1"
            label="Per-Customer Limit"
            value={perCustomerLimit}
            onChange={(e) => setPerCustomerLimit(e.target.value)}
          />

          <Input
            id="cp-start"
            type="datetime-local"
            label="Starts At (optional)"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />

          <Input
            id="cp-end"
            type="datetime-local"
            label="Expires At (optional)"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
          />

          <Input
            id="cp-cap"
            type="number"
            step="0.001"
            min="0"
            label="Max Discount Cap (KWD, optional)"
            value={maxDiscountKwd}
            onChange={(e) => setMaxDiscountKwd(e.target.value)}
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-chocolate">
          <input
            type="checkbox"
            checked={stackable}
            onChange={(e) => setStackable(e.target.checked)}
            className="h-4 w-4 accent-chocolate"
          />
          <span>Allow stacking with 15% Bundle discounts (global 35% margin cap still applies)</span>
        </label>

        <Button type="submit" variant="primary" loading={saving}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Save Coupon</span>
        </Button>
      </form>

      {/* Coupons List */}
      <div className="space-y-3">
        {coupons.map((c) => (
          <div
            key={c.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-chocolate/10 bg-white p-4 shadow-paw-soft"
          >
            <div>
              <div className="flex items-center gap-2.5">
                <code className="font-mono text-base font-bold text-chocolate">{c.code}</code>
                <Badge variant={c.is_active ? "success" : "neutral"}>
                  {c.is_active ? "Active" : "Paused"}
                </Badge>
                <Badge variant="bestseller">
                  {c.type === "percent"
                    ? `${Number(c.value)}% off`
                    : `${formatKWD(c.value, "en")} off`}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-chocolate-soft">
                Uses: {c.uses_count}
                {c.max_uses ? ` / ${c.max_uses}` : ""} · Min order:{" "}
                {formatKWD(c.min_order_kwd, "en")}
                {c.max_discount_kwd ? ` · Max cap: ${formatKWD(c.max_discount_kwd, "en")}` : ""} ·{" "}
                {c.stackable ? "Stackable" : "Non-stackable with bundles"}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggle(c)}
                className="rounded-full bg-peach px-3.5 py-1.5 text-xs font-bold text-chocolate hover:bg-blush/50 cursor-pointer"
              >
                {c.is_active ? "Pause" : "Activate"}
              </button>
              <button
                type="button"
                aria-label={`Delete ${c.code}`}
                onClick={() => void handleDelete(c)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-danger/10 text-danger hover:bg-danger/20 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
