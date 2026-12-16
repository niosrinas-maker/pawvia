import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isLivePaymentConfigured } from "@/lib/payments";
import { buildStoreMetadata } from "@/lib/seo";
import { createSessionServerClient } from "@/lib/supabase/server";
import { getStoreSettings } from "@/lib/supabase/settings";
import { CartContent } from "@/components/cart/CartContent";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "meta" });
  return buildStoreMetadata({
    locale,
    path: "/cart",
    title: tMeta("cartTitle"),
    description: tMeta("cartDescription"),
    robots: { index: false, follow: false },
  });
}

export default async function CartPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("cart");

  const [livePaymentsEnabled, storeSettings, sessionSb] = await Promise.all([
    Promise.resolve(isLivePaymentConfigured()),
    getStoreSettings(),
    createSessionServerClient(),
  ]);
  const isSignedIn = sessionSb
    ? Boolean((await sessionSb.auth.getUser()).data.user)
    : false;

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="mb-6 font-display text-3xl font-bold text-chocolate text-start">
        {t("title")}
      </h1>
      <CartContent
        locale={locale}
        livePaymentsEnabled={livePaymentsEnabled}
        storeSettings={storeSettings}
        isSignedIn={isSignedIn}
      />
    </main>
  );
}
