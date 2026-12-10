import { redirect } from "next/navigation";

export default async function CareRedirectPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale}/care-corner`);
}
