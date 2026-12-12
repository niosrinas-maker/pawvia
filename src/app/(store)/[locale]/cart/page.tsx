import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isLivePaymentConfigured } from "@/lib/payments";
import { CartContent } from "@/components/cart/CartContent";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "ar" ? "سلة التسوق" : "Shopping Cart",
    alternates: {
      canonical: `/${locale}/cart`,
      languages: { en: "/en/cart", ar: "/ar/cart" },
    },
  };
}

export default async function CartPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("cart");

  const livePaymentsEnabled = isLivePaymentConfigured();

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="mb-6 font-display text-3xl font-bold text-chocolate text-start">
        {t("title")}
      </h1>
      <CartContent locale={locale} livePaymentsEnabled={livePaymentsEnabled} />
    </main>
  );
}
