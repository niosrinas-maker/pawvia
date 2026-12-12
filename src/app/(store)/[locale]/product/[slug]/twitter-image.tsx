import { renderProductOgImageBySlug } from "@/lib/og";

export const alt = "Pawvia Kuwait Product";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { slug } = await params;
  return renderProductOgImageBySlug(slug);
}
