import Link from "next/link";
import { AlertTriangle, ArrowUpRight, Package, Plus, ShoppingBag, Ticket } from "lucide-react";
import { formatKWD } from "@/lib/format/currency";
import { requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, OrderRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/Badge";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let orders: OrderRow[] = [];
  let lowStock: AdminLowStockRow[] = [];

  if (supabase) {
    const [ordersRes, lowStockRes] = await Promise.all([
      supabase
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase.rpc("admin_low_stock"),
    ]);

    orders = (ordersRes.data ?? []) as unknown as OrderRow[];
    lowStock = (lowStockRes.data ?? []) as unknown as AdminLowStockRow[];
  }

  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const nonCancelled = orders.filter((o) => o.status !== "cancelled");
  const todayOrders = nonCancelled.filter(
    (o) => new Date(o.created_at).getTime() >= startOfDay,
  );
  const monthOrders = nonCancelled.filter(
    (o) => new Date(o.created_at).getTime() >= startOfMonth,
  );

  const todayRevenue = todayOrders.reduce((sum, o) => sum + Number(o.total_kwd || 0), 0);
  const monthRevenue = monthOrders.reduce((sum, o) => sum + Number(o.total_kwd || 0), 0);
  const pendingOrders = orders.filter((o) => o.status === "pending");

  return (
    <AdminShell adminEmail={session.email} lowStockCount={lowStock.length}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-chocolate">Dashboard</h1>
            <p className="text-sm text-chocolate-soft">
              Kuwait storefront performance, pending orders, and inventory alerts.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/admin/products/new"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-chocolate px-5 text-sm font-bold text-cream shadow-paw-soft hover:bg-[#3a1d13]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New Product</span>
            </Link>
            <Link
              href="/admin/coupons"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-blush px-5 text-sm font-bold text-chocolate shadow-paw-soft hover:bg-[#ec879a]"
            >
              <Ticket className="h-4 w-4" aria-hidden="true" />
              <span>Manage Coupons</span>
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-[24px] border border-chocolate/10 bg-white p-5 shadow-paw-soft">
            <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
              Today&apos;s Orders / Revenue
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-chocolate">
              {todayOrders.length} · {formatKWD(todayRevenue, "en")}
            </p>
          </div>

          <div className="rounded-[24px] border border-chocolate/10 bg-white p-5 shadow-paw-soft">
            <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
              This Month
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-chocolate">
              {monthOrders.length} · {formatKWD(monthRevenue, "en")}
            </p>
          </div>

          <div className="rounded-[24px] border border-chocolate/10 bg-white p-5 shadow-paw-soft">
            <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
              Pending Orders
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-blush-deep">
              {pendingOrders.length}
            </p>
          </div>

          <div className="rounded-[24px] border border-chocolate/10 bg-white p-5 shadow-paw-soft">
            <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
              Low Stock Variants
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-warning">
              {lowStock.length}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Recent Orders */}
          <section className="rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-chocolate">
                <ShoppingBag className="h-5 w-5 text-blush-deep" aria-hidden="true" />
                <span>Recent Orders</span>
              </h2>
              <Link
                href="/admin/orders"
                className="inline-flex items-center gap-1 text-xs font-bold text-blush-deep hover:underline"
              >
                <span>View all</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {orders.length === 0 ? (
              <p className="mt-4 text-sm text-chocolate-soft">
                No orders yet. Checkout and WhatsApp orders arrive in Phase 4.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-chocolate/8">
                {orders.slice(0, 6).map((order) => (
                  <div
                    key={order.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <p className="font-bold text-chocolate">{order.order_number}</p>
                      <p className="text-xs text-chocolate-soft">
                        {order.customer_name} · {order.governorate}
                      </p>
                    </div>
                    <div className="text-end">
                      <p className="font-bold text-chocolate">
                        {formatKWD(order.total_kwd, "en")}
                      </p>
                      <Badge variant="neutral">{order.status}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Low Stock Alerts */}
          <section className="rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-chocolate">
                <AlertTriangle className="h-5 w-5 text-warning" aria-hidden="true" />
                <span>Low-Stock Alerts</span>
              </h2>
              <Link
                href="/admin/products"
                className="inline-flex items-center gap-1 text-xs font-bold text-blush-deep hover:underline"
              >
                <span>Products</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {lowStock.length === 0 ? (
              <p className="mt-4 text-sm text-chocolate-soft">
                All active product variants are above their low-stock thresholds.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {lowStock.slice(0, 8).map((item) => (
                  <Link
                    key={item.variant_id}
                    href={`/admin/products/${item.product_id}`}
                    className="flex items-center justify-between gap-3 rounded-[16px] bg-peach/50 px-3.5 py-2.5 text-xs transition-colors hover:bg-peach"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-chocolate">{item.product_name_en}</p>
                      <p className="text-chocolate-soft">
                        {item.size} · {item.color_name} ({item.variant_sku})
                      </p>
                    </div>
                    <Badge variant="low_stock">{item.stock_qty} left</Badge>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Quick Actions Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Link
            href="/admin/products"
            className="flex items-center gap-3 rounded-[20px] border border-chocolate/10 bg-white p-4 shadow-paw-soft hover:bg-peach/40"
          >
            <Package className="h-5 w-5 text-blush-deep" aria-hidden="true" />
            <div>
              <p className="font-display text-sm font-bold text-chocolate">Product Catalog</p>
              <p className="text-xs text-chocolate-soft">Edit photos, variants & 3D Studio</p>
            </div>
          </Link>
          <Link
            href="/admin/orders"
            className="flex items-center gap-3 rounded-[20px] border border-chocolate/10 bg-white p-4 shadow-paw-soft hover:bg-peach/40"
          >
            <ShoppingBag className="h-5 w-5 text-blush-deep" aria-hidden="true" />
            <div>
              <p className="font-display text-sm font-bold text-chocolate">Order Pipeline</p>
              <p className="text-xs text-chocolate-soft">Packing slips & WhatsApp updates</p>
            </div>
          </Link>
          <Link
            href="/admin/banners"
            className="flex items-center gap-3 rounded-[20px] border border-chocolate/10 bg-white p-4 shadow-paw-soft hover:bg-peach/40"
          >
            <Ticket className="h-5 w-5 text-blush-deep" aria-hidden="true" />
            <div>
              <p className="font-display text-sm font-bold text-chocolate">Banners & Offers</p>
              <p className="text-xs text-chocolate-soft">Schedule announcement & campaign banners</p>
            </div>
          </Link>
        </div>
      </div>
    </AdminShell>
  );
}
