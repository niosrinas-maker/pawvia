"use client";

import { useEffect, useMemo, useState } from "react";
import { MapPin, MessageCircle, Printer, Search, XCircle } from "lucide-react";
import { formatKWD } from "@/lib/format/currency";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { OrderRow, OrderStatus } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Overlay";
import { useToast } from "@/components/ui/Toast";

const STATUS_PIPELINE: OrderStatus[] = [
  "pending",
  "packed",
  "out_for_delivery",
  "delivered",
];

const STATUS_LABELS: Record<OrderStatus, string> = {
  awaiting_payment: "Awaiting Payment",
  pending: "Pending",
  packed: "Packed",
  out_for_delivery: "Out for Delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export function OrdersClient({ initialOrders }: { initialOrders: OrderRow[] }) {
  const { toast } = useToast();
  const [orders, setOrders] = useState<OrderRow[]>(initialOrders);
  const [selectedOrder, setSelectedOrder] = useState<OrderRow | null>(
    initialOrders[0] ?? null,
  );
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [govFilter, setGovFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [cancelTarget, setCancelTarget] = useState<OrderRow | null>(null);

  // Supabase Realtime subscription for incoming orders
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    fetch("/api/admin/realtime-token")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { accessToken?: string | null } | null) => {
        if (!active || !data?.accessToken) return;
        supabase.realtime.setAuth(data.accessToken);
        channel = supabase
          .channel("admin-orders-feed")
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "orders" },
            (payload) => {
              const newOrder = payload.new as OrderRow;
              setOrders((prev) =>
                prev.some((o) => o.id === newOrder.id) ? prev : [newOrder, ...prev],
              );
              toast(`New order ${newOrder.order_number} received!`);
            },
          )
          .subscribe();
      })
      .catch(() => {
        // Realtime optional if network blocks websocket
      });

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [toast]);

  const governorates = useMemo(
    () => Array.from(new Set(orders.map((o) => o.governorate).filter(Boolean))),
    [orders],
  );

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (paymentFilter !== "all" && o.payment_status !== paymentFilter) return false;
      if (govFilter !== "all" && o.governorate !== govFilter) return false;
      if (dateFrom && o.created_at.slice(0, 10) < dateFrom) return false;
      if (dateTo && o.created_at.slice(0, 10) > dateTo) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        return (
          o.order_number.toLowerCase().includes(q) ||
          o.phone.toLowerCase().includes(q) ||
          o.customer_name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, statusFilter, paymentFilter, govFilter, dateFrom, dateTo, query]);

  const handleStatusUpdate = async (order: OrderRow, nextStatus: OrderStatus) => {
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: order.id, status: nextStatus }),
      });
      if (!res.ok) {
        toast("Failed to update order status", "error");
        return;
      }
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o)),
      );
      setSelectedOrder((prev) =>
        prev && prev.id === order.id ? { ...prev, status: nextStatus } : prev,
      );
      toast(`Order ${order.order_number} marked ${STATUS_LABELS[nextStatus]}`);
    } catch {
      toast("Network error updating order status", "error");
    }
  };

  const buildCustomerWhatsApp = (order: OrderRow) => {
    const digits = order.phone.replace(/\D/g, "");
    const phone = digits.startsWith("965") ? digits : `965${digits}`;
    const msg = encodeURIComponent(
      `Hi ${order.customer_name}! Your Pawvia order ${order.order_number} (${formatKWD(
        order.total_kwd,
        "en",
      )}) is currently: ${STATUS_LABELS[order.status]}.`,
    );
    return `https://wa.me/${phone}?text=${msg}`;
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="print:hidden">
        <h1 className="font-display text-3xl font-bold text-chocolate">Orders</h1>
        <p className="text-sm text-chocolate-soft">
          Track Kuwait deliveries, print packing slips, and message customers on WhatsApp.
        </p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-[20px] border border-chocolate/10 bg-white p-4 shadow-paw-soft print:hidden sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search
            className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-chocolate-soft"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Order #, phone, customer..."
            className="w-full rounded-full border border-chocolate/15 bg-cream py-2 ps-10 pe-4 text-sm text-chocolate"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by order status"
          className="rounded-full border border-chocolate/15 bg-cream px-3 py-2 text-xs font-bold text-chocolate"
        >
          <option value="all">All Statuses</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>

        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
          aria-label="Filter by payment status"
          className="rounded-full border border-chocolate/15 bg-cream px-3 py-2 text-xs font-bold text-chocolate"
        >
          <option value="all">All Payments</option>
          <option value="pending">Pending</option>
          <option value="paid">Paid</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
        </select>

        <select
          value={govFilter}
          onChange={(e) => setGovFilter(e.target.value)}
          aria-label="Filter by governorate"
          className="rounded-full border border-chocolate/15 bg-cream px-3 py-2 text-xs font-bold text-chocolate"
        >
          <option value="all">All Governorates</option>
          {governorates.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="From date"
            className="w-full rounded-full border border-chocolate/15 bg-cream px-2.5 py-2 text-xs"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="To date"
            className="w-full rounded-full border border-chocolate/15 bg-cream px-2.5 py-2 text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Orders List */}
        <div className="space-y-2.5 print:hidden lg:col-span-5">
          {filtered.length === 0 ? (
            <div className="rounded-[22px] border border-chocolate/10 bg-white p-6 text-center text-sm text-chocolate-soft shadow-paw-soft">
              No orders match your filters yet.
            </div>
          ) : (
            filtered.map((order) => {
              const active = selectedOrder?.id === order.id;
              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => setSelectedOrder(order)}
                  className={`w-full rounded-[20px] border p-4 text-start transition-all cursor-pointer ${
                    active
                      ? "border-chocolate bg-peach/65 shadow-paw-card"
                      : "border-chocolate/10 bg-white shadow-paw-soft hover:bg-cream"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-chocolate">
                      {order.order_number}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {order.express_requested && (
                        <Badge variant="sale">Express</Badge>
                      )}
                      {(order.items ?? []).some((i) => i.purchase_type === "subscription") && (
                        <Badge variant="bestseller">Sub</Badge>
                      )}
                      <Badge
                        variant={
                          order.status === "delivered"
                            ? "success"
                            : order.status === "cancelled"
                              ? "sale"
                              : "neutral"
                        }
                      >
                        {STATUS_LABELS[order.status]}
                      </Badge>
                    </div>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-chocolate">
                    {order.customer_name} · {order.phone}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-xs text-chocolate-soft">
                    <span>
                      {order.governorate} — {order.area}
                    </span>
                    <span className="font-bold text-chocolate">
                      {formatKWD(order.total_kwd, "en")}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Order Detail + Printable Packing Slip */}
        <div className="lg:col-span-7">
          {selectedOrder ? (
            <div className="space-y-5 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-card print:border-none print:shadow-none">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-chocolate/10 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-blush-deep">
                    Pawvia Packing Slip & Order Detail
                  </p>
                  <h2 className="mt-1 flex flex-wrap items-center gap-2 font-display text-2xl font-bold text-chocolate">
                    <span>{selectedOrder.order_number}</span>
                    {selectedOrder.express_requested && (
                      <Badge variant="sale">Express Requested</Badge>
                    )}
                  </h2>
                  <p className="text-xs text-chocolate-soft">
                    {new Date(selectedOrder.created_at).toLocaleString("en-KW")} ·{" "}
                    {selectedOrder.payment_method.toUpperCase()} ({selectedOrder.payment_status})
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 print:hidden">
                  <Button variant="ghost" size="sm" onClick={() => window.print()}>
                    <Printer className="h-4 w-4" aria-hidden="true" />
                    <span>Print Slip</span>
                  </Button>
                  <a
                    href={buildCustomerWhatsApp(selectedOrder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#25D366] px-4 text-xs font-bold text-[#0F2A1A]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Message Customer</span>
                  </a>
                </div>
              </div>

              {/* Status Pipeline */}
              <div className="space-y-2 print:hidden">
                <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
                  Status Pipeline
                </p>
                <div className="flex flex-wrap gap-2">
                  {STATUS_PIPELINE.map((st) => (
                    <Button
                      key={st}
                      variant={selectedOrder.status === st ? "primary" : "ghost"}
                      size="sm"
                      onClick={() => void handleStatusUpdate(selectedOrder, st)}
                    >
                      {STATUS_LABELS[st]}
                    </Button>
                  ))}
                  {selectedOrder.status !== "cancelled" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger"
                      onClick={() => setCancelTarget(selectedOrder)}
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Cancel</span>
                    </Button>
                  )}
                </div>
              </div>

              {/* Customer & Kuwait Address */}
              <div className="grid grid-cols-1 gap-4 rounded-[18px] bg-cream p-4 sm:grid-cols-2">
                <div className="text-xs leading-relaxed text-chocolate-soft">
                  <p className="font-bold text-chocolate">Customer</p>
                  <p>{selectedOrder.customer_name}</p>
                  <p>{selectedOrder.phone}</p>
                  {selectedOrder.email && <p>{selectedOrder.email}</p>}
                  <p className="mt-1">
                    Delivery: {selectedOrder.delivery_type}{" "}
                    {selectedOrder.delivery_slot ? `(${selectedOrder.delivery_slot})` : ""}
                  </p>
                </div>
                <div className="text-xs leading-relaxed text-chocolate-soft">
                  <p className="font-bold text-chocolate">Kuwait Address</p>
                  <p>
                    {selectedOrder.governorate}, {selectedOrder.area}
                  </p>
                  <p>
                    Block {selectedOrder.block}, St {selectedOrder.street}
                    {selectedOrder.avenue ? `, Ave ${selectedOrder.avenue}` : ""}
                  </p>
                  <p>
                    House/Bldg {selectedOrder.house_building}
                    {selectedOrder.floor_flat ? `, Floor/Flat ${selectedOrder.floor_flat}` : ""}
                  </p>
                  {selectedOrder.paci_number && <p>PACI: {selectedOrder.paci_number}</p>}
                  {selectedOrder.map_lat !== null && selectedOrder.map_lng !== null && (
                    <a
                      href={`https://maps.google.com/?q=${selectedOrder.map_lat},${selectedOrder.map_lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 font-bold text-blush-deep hover:underline print:hidden"
                    >
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Open Map Pin</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Items Snapshot */}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
                  Items
                </p>
                <div className="divide-y divide-chocolate/8 rounded-[18px] border border-chocolate/10 px-4">
                  {(selectedOrder.items ?? []).map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div>
                        <p className="flex flex-wrap items-center gap-1.5 font-bold text-chocolate">
                          <span>{item.name_en}</span>
                          {item.purchase_type === "subscription" && (
                            <Badge variant="bestseller">
                              Subscription{item.interval_weeks ? ` · Every ${item.interval_weeks}w` : ""}
                            </Badge>
                          )}
                        </p>
                        <p className="text-xs text-chocolate-soft">
                          {item.size ?? ""} {item.color_name ? `· ${item.color_name}` : ""} ×{" "}
                          {item.quantity}
                        </p>
                      </div>
                      <span className="font-bold text-chocolate">
                        {formatKWD(item.line_total_kwd, "en")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals */}
              <div className="space-y-1.5 border-t border-chocolate/10 pt-3 text-sm">
                <div className="flex justify-between text-chocolate-soft">
                  <span>Subtotal</span>
                  <span>{formatKWD(selectedOrder.subtotal_kwd, "en")}</span>
                </div>
                <div className="flex justify-between text-chocolate-soft">
                  <span>Discount {selectedOrder.coupon_code ? `(${selectedOrder.coupon_code})` : ""}</span>
                  <span>-{formatKWD(selectedOrder.discount_kwd, "en")}</span>
                </div>
                <div className="flex justify-between text-chocolate-soft">
                  <span>Delivery Fee</span>
                  <span>{formatKWD(selectedOrder.delivery_fee_kwd, "en")}</span>
                </div>
                {Number(selectedOrder.credit_used_kwd) > 0 && (
                  <div className="flex justify-between text-chocolate-soft">
                    <span>Store Credit Used</span>
                    <span>-{formatKWD(selectedOrder.credit_used_kwd, "en")}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 font-display text-lg font-bold text-chocolate">
                  <span>Total</span>
                  <span>{formatKWD(selectedOrder.total_kwd, "en")}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-[24px] border border-chocolate/10 bg-white p-8 text-center text-sm text-chocolate-soft shadow-paw-soft">
              Select an order to inspect details and print its packing slip.
            </div>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Cancel Order?"
      >
        <p className="text-sm text-chocolate-soft">
          Mark order <strong>{cancelTarget?.order_number}</strong> as cancelled?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setCancelTarget(null)}>
            Keep Order
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              if (cancelTarget) {
                void handleStatusUpdate(cancelTarget, "cancelled");
              }
              setCancelTarget(null);
            }}
          >
            Confirm Cancel
          </Button>
        </div>
      </Modal>
    </div>
  );
}
