import type { Metadata } from "next";
import { CheckCircle2, MessageCircle, Truck } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { formatKWD } from "@/lib/format/currency";
import { buildStoreMetadata } from "@/lib/seo";
import { createSessionServerClient } from "@/lib/supabase/server";
import { buildCartWhatsAppUrl } from "@/lib/whatsapp";
import type { OrderRow } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; orderNumber: string }>;
}): Promise<Metadata> {
  const { locale, orderNumber } = await params;
  const tMeta = await getTranslations({ locale, namespace: "meta" });
  const decoded = decodeURIComponent(orderNumber);
  return buildStoreMetadata({
    locale,
    path: `/orders/${encodeURIComponent(decoded)}`,
    title: tMeta("orderTitle", { orderNumber: decoded }),
    description: tMeta("orderDescription"),
    robots: { index: false, follow: false },
  });
}

export default async function OrderConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; orderNumber: string }>;
  searchParams: Promise<{ phone?: string; token?: string }>;
}) {
  const { locale, orderNumber } = await params;
  const { phone = "", token = "" } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("checkout");
  const tCart = await getTranslations("cart");

  const supabase = await createSessionServerClient();
  let order: OrderRow | null = null;
  const decodedOrder = decodeURIComponent(orderNumber);

  if (supabase) {
    const { data: initialData, error } = await supabase.rpc("get_order_public", {
      p_order_number: decodedOrder,
      p_token: token || phone || null,
    });
    let data = initialData;
    if (error?.code === "PGRST202") {
      const legacy = await supabase.rpc("get_order_public", {
        p_order_number: decodedOrder,
        p_phone: phone,
      });
      data = legacy.data;
    }
    if (data && (data as OrderRow).id) {
      order = data as OrderRow;
    }
  }

  if (!order) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-14">
        <EmptyState
          title={t("orderNotFoundTitle")}
          description={t("orderNotFoundBody")}
          action={
            <Link
              href="/shop"
              className="inline-flex h-11 items-center justify-center rounded-full bg-chocolate px-6 text-sm font-bold text-cream"
            >
              {tCart("browseShop")}
            </Link>
          }
        />
      </main>
    );
  }

  const shareUrl = buildCartWhatsAppUrl(locale, {
    items: (order.items ?? []).map((i) => ({
      nameEn: i.name_en,
      nameAr: i.name_ar,
      size: i.size,
      colorName: i.color_name,
      quantity: i.quantity,
      unitPriceKwd: i.unit_price_kwd,
    })),
    pricing: {
      subtotalKwd: Number(order.subtotal_kwd),
      bundleDiscountKwd: 0,
      appliedBundles: [],
      couponDiscountKwd: Number(order.discount_kwd),
      totalDiscountKwd: Number(order.discount_kwd),
      netMerchandiseKwd: Number(order.subtotal_kwd) - Number(order.discount_kwd),
      deliveryFeeKwd: Number(order.delivery_fee_kwd),
      creditUsedKwd: Number(order.credit_used_kwd),
      totalKwd: Number(order.total_kwd),
      amountForFreeDeliveryKwd: 0,
      freeDeliveryProgressPercent: 100,
      qualifiesForFreeDelivery: Number(order.delivery_fee_kwd) === 0,
    },
    couponCode: order.coupon_code,
    orderNumber: order.order_number,
    areaLabel: `${order.governorate} - ${order.area}`,
  });

  const isArabic = locale === "ar";

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="space-y-6 rounded-[28px] border border-chocolate/10 bg-white p-6 shadow-paw-card sm:p-10 text-start">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-chocolate/10 pb-5">
          <div className="flex items-start gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-success/15 text-success-text">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold text-chocolate sm:text-3xl">
                {t("confirmTitle")}
              </h1>
              <p className="mt-1 text-sm font-bold text-berry">{order.order_number}</p>
            </div>
          </div>

          <div className="flex gap-2">
            <Badge variant={order.payment_status === "paid" ? "success" : "neutral"}>
              {order.payment_status}
            </Badge>
            <Badge variant="bestseller">{order.status}</Badge>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-[18px] bg-peach/60 px-4 py-3 text-sm text-chocolate">
          <Truck className="h-5 w-5 shrink-0 text-blush-deep" aria-hidden="true" />
          <span>
            {order.delivery_type === "express"
              ? t("confirmEtaExpress")
              : order.delivery_slot
                ? `${t("confirmEtaScheduled")} (${order.delivery_slot})`
                : t("confirmEtaStandard")}
          </span>
        </div>

        <div className="divide-y divide-chocolate/8">
          {(order.items ?? []).map((item, idx) => (
            <div key={idx} className="flex items-center justify-between gap-3 py-3 text-sm">
              <div>
                <p className="font-bold text-chocolate">
                  {isArabic ? item.name_ar : item.name_en}
                </p>
                <p className="text-xs text-chocolate-soft">
                  {[item.size, item.color_name].filter(Boolean).join(" · ")} × {item.quantity}
                </p>
              </div>
              <span className="font-bold text-chocolate">
                {formatKWD(item.line_total_kwd, locale)}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-1.5 border-t border-chocolate/10 pt-4 text-sm">
          <div className="flex justify-between text-chocolate-soft">
            <span>{tCart("subtotal")}</span>
            <span>{formatKWD(order.subtotal_kwd, locale)}</span>
          </div>
          {Number(order.discount_kwd) > 0 && (
            <div className="flex justify-between font-semibold text-success-text">
              <span>{t("discounts")}</span>
              <span>-{formatKWD(order.discount_kwd, locale)}</span>
            </div>
          )}
          <div className="flex justify-between text-chocolate-soft">
            <span>{tCart("deliveryEstimate")}</span>
            <span>{formatKWD(order.delivery_fee_kwd, locale)}</span>
          </div>
          {Number(order.credit_used_kwd) > 0 && (
            <div className="flex justify-between font-semibold text-success-text">
              <span>{t("creditApplied")}</span>
              <span>-{formatKWD(order.credit_used_kwd, locale)}</span>
            </div>
          )}
          <div className="flex justify-between pt-2 font-display text-xl font-bold text-chocolate">
            <span>{tCart("total")}</span>
            <span>{formatKWD(order.total_kwd, locale)}</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <a
            href={shareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-[#25D366] px-6 text-sm font-bold text-[#0F2A1A]"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span>{t("shareWhatsApp")}</span>
          </a>

          <Link
            href="/shop"
            className="inline-flex h-11 items-center justify-center rounded-full bg-chocolate px-6 text-sm font-bold text-cream"
          >
            {t("continueShopping")}
          </Link>
        </div>
      </div>
    </main>
  );
}
