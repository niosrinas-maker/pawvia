import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildStoreMetadata } from "@/lib/seo";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { OrderRow, PetProfileRow } from "@/types/db";
import { AccountClient } from "@/components/account/AccountClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "meta" });
  return buildStoreMetadata({
    locale,
    path: "/account",
    title: tMeta("accountTitle"),
    description: tMeta("accountDescription"),
    robots: { index: false, follow: false },
  });
}

export default async function AccountPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const supabase = await createSessionServerClient();
  let userSummary: { id: string; email: string } | null = null;
  let orders: OrderRow[] = [];
  let pets: PetProfileRow[] = [];
  let referralCode: string | null = null;
  let creditBalanceKwd = 0;

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      userSummary = { id: user.id, email: user.email ?? "" };

      const [ordersRes, petsRes, refRes, creditRes] = await Promise.all([
        supabase.rpc("my_orders"),
        supabase
          .from("pet_profiles")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true }),
        supabase.rpc("get_or_create_referral_code"),
        supabase
          .from("store_credit_ledger")
          .select("amount_kwd")
          .eq("user_id", user.id),
      ]);

      orders = (ordersRes.data ?? []) as unknown as OrderRow[];
      pets = (petsRes.data ?? []) as unknown as PetProfileRow[];
      referralCode = typeof refRes.data === "string" ? refRes.data : null;
      creditBalanceKwd = (creditRes.data ?? []).reduce(
        (sum, row) => sum + Number(row.amount_kwd || 0),
        0,
      );
    }
  }

  return (
    <AccountClient
      locale={locale}
      user={userSummary}
      orders={orders}
      pets={pets}
      referralCode={referralCode}
      creditBalanceKwd={Math.max(0, creditBalanceKwd)}
    />
  );
}
