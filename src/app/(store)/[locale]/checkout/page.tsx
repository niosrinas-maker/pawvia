import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildStoreMetadata } from "@/lib/seo";
import { areOnlinePaymentsAvailable } from "@/lib/payments";
import { createSessionServerClient } from "@/lib/supabase/server";
import { getStoreSettings } from "@/lib/supabase/settings";
import { CheckoutClient } from "@/components/checkout/CheckoutClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "meta" });
  return buildStoreMetadata({
    locale,
    path: "/checkout",
    title: tMeta("checkoutTitle"),
    description: tMeta("checkoutDescription"),
    robots: { index: false, follow: false },
  });
}

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  let email: string | undefined;
  let availableCreditKwd = 0;
  let isSignedIn = false;

  const [supabase, storeSettings] = await Promise.all([
    createSessionServerClient(),
    getStoreSettings(),
  ]);
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      isSignedIn = true;
      email = user.email ?? undefined;
      const { data: ledger } = await supabase
        .from("store_credit_ledger")
        .select("amount_kwd")
        .eq("user_id", user.id);
      if (ledger) {
        availableCreditKwd = ledger.reduce(
          (sum, row) => sum + Number(row.amount_kwd || 0),
          0,
        );
      }
    }
  }

  return (
    <CheckoutClient
      locale={locale}
      onlinePaymentsAvailable={areOnlinePaymentsAvailable()}
      storeSettings={storeSettings}
      isSignedIn={isSignedIn}
      prefill={{ email, availableCreditKwd: Math.max(0, availableCreditKwd) }}
    />
  );
}
