import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildStoreMetadata } from "@/lib/seo";
import { createSessionServerClient } from "@/lib/supabase/server";
import type { PetProfileRow } from "@/types/db";
import { PetsClient } from "@/components/account/PetsClient";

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
    path: "/account/pets",
    title: tMeta("petsProfileTitle"),
    description: tMeta("petsProfileDescription"),
    robots: { index: false, follow: false },
  });
}

export default async function AccountPetsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const supabase = await createSessionServerClient();
  if (!supabase) {
    redirect(`/${locale}/account`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/${locale}/account`);
  }

  const { data } = await supabase
    .from("pet_profiles")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  return (
    <PetsClient
      locale={locale}
      initialPets={(data ?? []) as unknown as PetProfileRow[]}
    />
  );
}
