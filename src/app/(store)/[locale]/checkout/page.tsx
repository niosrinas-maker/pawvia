import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { createSessionServerClient } from "@/lib/supabase/server";
import { CheckoutClient } from "@/components/checkout/CheckoutClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "ar" ? "إتمام الطلب" : "Kuwait Checkout",
    alternates: {
      canonical: `/${locale}/checkout`,
      languages: { en: "/en/checkout", ar: "/ar/checkout" },
    },
  };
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

  const supabase = await createSessionServerClient();
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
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
      prefill={{ email, availableCreditKwd: Math.max(0, availableCreditKwd) }}
    />
  );
}
