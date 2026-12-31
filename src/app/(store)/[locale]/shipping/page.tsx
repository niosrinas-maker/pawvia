import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { getLegalMeta } from "@/lib/legal";
import { isLivePaymentConfigured } from "@/lib/payments";
import { buildStoreMetadata } from "@/lib/seo";
import { getStoreSettings } from "@/lib/supabase/settings";
import { LegalPageView } from "@/components/layout/LegalPageView";
import { DeliveryPromiseBlock } from "@/components/ui/DeliveryPromiseBlock";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const meta = getLegalMeta("shipping", locale);
  return buildStoreMetadata({
    locale,
    path: "/shipping",
    title: meta.title,
    description: meta.description,
  });
}

export default async function ShippingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [livePaymentsEnabled, storeSettings] = await Promise.all([
    Promise.resolve(isLivePaymentConfigured()),
    getStoreSettings(),
  ]);

  return (
    <div className="space-y-2">
      <LegalPageView docKey="shipping" locale={locale} />
      <div className="mx-auto max-w-4xl px-4 pb-10 sm:px-6 lg:px-8">
        <DeliveryPromiseBlock
          locale={locale}
          variant="full"
          livePaymentsEnabled={livePaymentsEnabled}
          storeSettings={storeSettings}
        />
      </div>
    </div>
  );
}
