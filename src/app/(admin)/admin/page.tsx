import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Ticket,
} from "lucide-react";
import { STORE_CONFIG } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import { isSentryConfigured } from "@/lib/monitoring";
import {
  areOnlinePaymentsAvailable,
  getPaymentProviderName,
  isLivePaymentConfigured,
} from "@/lib/payments";
import { getAdminProductCount, requireAdminSession } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { AdminLowStockRow, OrderRow } from "@/types/db";
import { AdminShell } from "@/components/admin/AdminShell";
import { ReleaseExpiredHoldsButton } from "@/components/admin/ReleaseExpiredHoldsButton";
import { Badge } from "@/components/ui/Badge";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const session = await requireAdminSession();
  const supabase = await createSessionServerClient();

  let orders: OrderRow[] = [];
  let lowStock: AdminLowStockRow[] = [];
  let productCount = 0;

  if (supabase) {
    const [ordersRes, lowStockRes, pCount] = await Promise.all([
      supabase
        .from("orders")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase.rpc("admin_low_stock"),
      getAdminProductCount(supabase),
    ]);

    orders = (ordersRes.data ?? []) as unknown as OrderRow[];
    lowStock = (lowStockRes.data ?? []) as unknown as AdminLowStockRow[];
    productCount = pCount;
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
  const awaitingPaymentOrders = orders.filter((o) => o.status === "awaiting_payment");

  const providerName = getPaymentProviderName();
  const livePaymentReady = isLivePaymentConfigured();
  const onlinePayAvailable = areOnlinePaymentsAvailable();
  const webhookSecretSet = Boolean(process.env.PAYMENT_WEBHOOK_SECRET?.trim());
  const serviceRoleSet = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
  const cronSecretSet = Boolean(process.env.CRON_SECRET?.trim());
  const sentryConfigured = isSentryConfigured();
  const otpProviderName = (process.env.COD_OTP_PROVIDER ?? "mock").trim().toLowerCase();

  return (
    <AdminShell
      adminEmail={session.email}
      lowStockCount={lowStock.length}
      productCount={productCount}
    >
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
            <p className="mt-2 font-display text-2xl font-bold text-berry">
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
                className="inline-flex items-center gap-1 text-xs font-bold text-berry hover:underline"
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
                className="inline-flex items-center gap-1 text-xs font-bold text-berry hover:underline"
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

        {/* Payments & Go-Live Health Card */}
        <section className="rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-chocolate">
                <ShieldCheck className="h-5 w-5 text-blush-deep" aria-hidden="true" />
                <span>Payments &amp; Go-Live Health</span>
              </h2>
              <p className="text-xs text-chocolate-soft">
                Gateway mode, webhook integrity, 15-minute stock holds ({awaitingPaymentOrders.length}{" "}
                awaiting payment), COD OTP &amp; monitoring.
              </p>
            </div>
            <ReleaseExpiredHoldsButton />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[16px] bg-cream/80 p-3.5 text-xs">
              <p className="font-bold uppercase tracking-wider text-chocolate-soft">
                Gateway Provider
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="font-mono text-sm font-bold uppercase text-chocolate">
                  {providerName}
                </span>
                <Badge
                  variant={livePaymentReady ? "success" : onlinePayAvailable ? "low_stock" : "neutral"}
                >
                  {livePaymentReady
                    ? "Live Keys Active"
                    : onlinePayAvailable
                      ? "Dev Sandbox"
                      : "Mock Blocked (Prod)"}
                </Badge>
              </div>
              <p className="mt-1 text-[11px] text-chocolate-soft">
                {onlinePayAvailable
                  ? "KNET / Card shown in checkout"
                  : "COD & WhatsApp only until live keys are added"}
              </p>
            </div>

            <div className="rounded-[16px] bg-cream/80 p-3.5 text-xs">
              <p className="font-bold uppercase tracking-wider text-chocolate-soft">
                Webhook &amp; Service Key
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Badge variant={webhookSecretSet ? "success" : "sale"}>
                  Webhook Secret: {webhookSecretSet ? "Set" : "Missing (Fail-Closed)"}
                </Badge>
                <Badge variant={serviceRoleSet ? "success" : "low_stock"}>
                  Service Role: {serviceRoleSet ? "Set" : "Missing"}
                </Badge>
              </div>
            </div>

            <div className="rounded-[16px] bg-cream/80 p-3.5 text-xs">
              <p className="font-bold uppercase tracking-wider text-chocolate-soft">
                COD Policy &amp; Cron Holds
              </p>
              <p className="mt-1.5 font-semibold text-chocolate">
                Rounding: {STORE_CONFIG.codRoundingStepKwd.toFixed(3)} KWD · Hold:{" "}
                {STORE_CONFIG.orderHoldMinutes}m
              </p>
              <p className="mt-1 text-[11px] text-chocolate-soft">
                COD OTP:{" "}
                {STORE_CONFIG.codOtpEnabled
                  ? `Enabled >= ${formatKWD(STORE_CONFIG.codOtpThresholdKwd, "en")} (${otpProviderName})`
                  : "Disabled (optional)"}
                {" · "}Cron secret: {cronSecretSet ? "Configured" : "Not set"}
              </p>
            </div>

            <div className="rounded-[16px] bg-cream/80 p-3.5 text-xs">
              <p className="font-bold uppercase tracking-wider text-chocolate-soft">
                Telemetry &amp; Caps
              </p>
              <p className="mt-1.5 font-semibold text-chocolate">
                Global Discount Cap: {STORE_CONFIG.maxTotalDiscountPercentOfSubtotal}%
              </p>
              <p className="mt-1 text-[11px] text-chocolate-soft">
                Sentry DSN: {sentryConfigured ? "Active" : "Optional (not set)"} · Vercel
                Analytics/Speed Insights wired
              </p>
            </div>
          </div>
        </section>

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
