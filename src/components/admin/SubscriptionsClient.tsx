"use client";

import { useState } from "react";
import { CalendarClock, MessageCircle, PauseCircle, PlayCircle, XCircle } from "lucide-react";
import { formatKWD } from "@/lib/format/currency";
import type { AdminSubscriptionRow, AdminSubscriptionSummary } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export function SubscriptionsClient({
  initialSummary,
  migrationWarning,
}: {
  initialSummary: AdminSubscriptionSummary;
  migrationWarning?: string | null;
}) {
  const { toast } = useToast();
  const [summary, setSummary] = useState<AdminSubscriptionSummary>(initialSummary);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "paused" | "cancelled">("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const filtered = summary.subscriptions.filter(
    (s) => statusFilter === "all" || s.status === statusFilter,
  );

  const updateStatus = async (
    sub: AdminSubscriptionRow,
    nextStatus: "active" | "paused" | "cancelled",
  ) => {
    setUpdatingId(sub.id);
    try {
      const res = await fetch("/api/admin/subscriptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: sub.id, status: nextStatus }),
      });
      if (!res.ok) {
        toast("Could not update subscription status.", "error");
        return;
      }

      setSummary((prev) => {
        const nextList = prev.subscriptions.map((item) =>
          item.id === sub.id ? { ...item, status: nextStatus } : item,
        );
        return {
          ...prev,
          active_count: nextList.filter((i) => i.status === "active").length,
          paused_count: nextList.filter((i) => i.status === "paused").length,
          cancelled_count: nextList.filter((i) => i.status === "cancelled").length,
          subscriptions: nextList,
        };
      });
      toast(`Subscription marked ${nextStatus}`);
    } catch {
      toast("Network error updating subscription.", "error");
    } finally {
      setUpdatingId(null);
    }
  };

  const buildReminderWhatsApp = (sub: AdminSubscriptionRow) => {
    const digits = sub.phone.replace(/\D/g, "");
    const phone = digits.startsWith("965") ? digits : `965${digits}`;
    const itemsList = (sub.items ?? [])
      .map((i) => `${i.name_en}${i.size ? ` (${i.size})` : ""} × ${i.quantity}`)
      .join(", ");
    const msg = encodeURIComponent(
      `Hi ${sub.customer_name}! Your Pawvia repeat delivery (${itemsList}) is scheduled around ${
        sub.next_run_on ?? "upcoming"
      }. Reply YES to confirm dispatch!`,
    );
    return `https://wa.me/${phone}?text=${msg}`;
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-chocolate">
          Repeat Subscriptions &amp; Upcoming Dispatches
        </h1>
        <p className="text-sm text-chocolate-soft">
          Track active subscriber schedules and confirm repeat Kuwait deliveries via WhatsApp before dispatch.
        </p>
      </div>

      {migrationWarning && (
        <div className="rounded-[18px] border border-warning/40 bg-warning/15 px-4 py-3 text-xs font-semibold text-chocolate">
          Subscription summary RPC notice: {migrationWarning}. Ensure migration{" "}
          <code>0014_v2_admin.sql</code> has been executed in Supabase.
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-[22px] border border-chocolate/10 bg-white p-5 shadow-paw-soft">
          <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">Active</p>
          <p className="mt-1 font-display text-3xl font-bold text-chocolate">
            {summary.active_count}
          </p>
        </div>
        <div className="rounded-[22px] border border-chocolate/10 bg-white p-5 shadow-paw-soft">
          <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            Due Next 7 Days
          </p>
          <p className="mt-1 flex items-center gap-2 font-display text-3xl font-bold text-blush-deep">
            <CalendarClock className="h-6 w-6" aria-hidden="true" />
            <span>{summary.upcoming_7_days_count}</span>
          </p>
        </div>
        <div className="rounded-[22px] border border-chocolate/10 bg-white p-5 shadow-paw-soft">
          <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">Paused</p>
          <p className="mt-1 font-display text-3xl font-bold text-chocolate">
            {summary.paused_count}
          </p>
        </div>
        <div className="rounded-[22px] border border-chocolate/10 bg-white p-5 shadow-paw-soft">
          <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            Cancelled
          </p>
          <p className="mt-1 font-display text-3xl font-bold text-chocolate-soft">
            {summary.cancelled_count}
          </p>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(["all", "active", "paused", "cancelled"] as const).map((st) => (
          <Button
            key={st}
            variant={statusFilter === st ? "primary" : "ghost"}
            size="sm"
            onClick={() => setStatusFilter(st)}
          >
            {st.charAt(0).toUpperCase() + st.slice(1)}
          </Button>
        ))}
      </div>

      {/* Subscription Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-[24px] border border-chocolate/10 bg-white p-8 text-center text-sm text-chocolate-soft shadow-paw-soft">
          No subscriptions match this filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((sub) => (
            <div
              key={sub.id}
              className="flex flex-col justify-between gap-4 rounded-[22px] border border-chocolate/10 bg-white p-5 shadow-paw-soft lg:flex-row lg:items-center"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-bold text-chocolate">
                    {sub.customer_name}
                  </span>
                  {sub.phone && (
                    <span className="text-xs font-semibold text-chocolate-soft" dir="ltr">
                      {sub.phone}
                    </span>
                  )}
                  <Badge
                    variant={
                      sub.status === "active"
                        ? "success"
                        : sub.status === "paused"
                          ? "neutral"
                          : "sale"
                    }
                  >
                    {sub.status}
                  </Badge>
                  <Badge variant="bestseller">Every {sub.interval_weeks} weeks</Badge>
                </div>

                <p className="text-xs text-chocolate-soft">
                  Next dispatch:{" "}
                  <strong className="text-chocolate">
                    {sub.next_run_on ?? "Pending first order delivery"}
                  </strong>
                  {sub.order_number ? ` · Source Order ${sub.order_number}` : ""}
                </p>

                <div className="flex flex-wrap gap-2 pt-1">
                  {(sub.items ?? []).map((item, idx) => (
                    <span
                      key={idx}
                      className="rounded-full bg-cream px-3 py-1 text-xs font-semibold text-chocolate"
                    >
                      {item.name_en} {item.size ? `(${item.size})` : ""} × {item.quantity} ·{" "}
                      {formatKWD(item.unit_price_kwd, "en")}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {sub.phone && (
                  <a
                    href={buildReminderWhatsApp(sub)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#25D366] px-4 text-xs font-bold text-[#0F2A1A]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>WhatsApp Confirm</span>
                  </a>
                )}

                {sub.status === "active" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={updatingId === sub.id}
                    onClick={() => void updateStatus(sub, "paused")}
                  >
                    <PauseCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Pause</span>
                  </Button>
                )}

                {sub.status === "paused" && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={updatingId === sub.id}
                    onClick={() => void updateStatus(sub, "active")}
                  >
                    <PlayCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Resume</span>
                  </Button>
                )}

                {sub.status !== "cancelled" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    disabled={updatingId === sub.id}
                    onClick={() => void updateStatus(sub, "cancelled")}
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Cancel</span>
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
