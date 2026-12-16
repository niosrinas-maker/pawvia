import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildStoreMetadata } from "@/lib/seo";
import { createSessionServerClient } from "@/lib/supabase/server";
import { getStoreSettings } from "@/lib/supabase/settings";
import type { OrderRow, PetProfileRow, SubscriptionRow } from "@/types/db";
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

  const [supabase, storeSettings] = await Promise.all([
    createSessionServerClient(),
    getStoreSettings(),
  ]);
  let userSummary: { id: string; email: string } | null = null;
  let orders: OrderRow[] = [];
  let pets: PetProfileRow[] = [];
  let referralCode: string | null = null;
  let creditBalanceKwd = 0;
  let rewardBalancePoints = 0;
  let subscriptions: SubscriptionRow[] = [];

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      userSummary = { id: user.id, email: user.email ?? "" };

      const [ordersRes, petsRes, refRes, creditRes, rewardsRes, subsRes] = await Promise.all([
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
        supabase
          .from("my_reward_balance")
          .select("balance_points")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("subscriptions")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false }),
      ]);

      orders = (ordersRes.data ?? []) as unknown as OrderRow[];
      pets = (petsRes.data ?? []) as unknown as PetProfileRow[];
      referralCode = typeof refRes.data === "string" ? refRes.data : null;
      creditBalanceKwd = (creditRes.data ?? []).reduce(
        (sum, row) => sum + Number(row.amount_kwd || 0),
        0,
      );
      if (!rewardsRes.error && rewardsRes.data && typeof rewardsRes.data.balance_points === "number") {
        rewardBalancePoints = rewardsRes.data.balance_points;
      }
      if (!subsRes.error && Array.isArray(subsRes.data)) {
        subscriptions = subsRes.data as unknown as SubscriptionRow[];
      }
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
      rewardBalancePoints={Math.max(0, rewardBalancePoints)}
      subscriptions={subscriptions}
      storeSettings={storeSettings}
    />
  );
}
