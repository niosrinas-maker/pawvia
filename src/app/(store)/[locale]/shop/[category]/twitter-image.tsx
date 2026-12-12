import { renderCategoryOgImage } from "@/lib/og";

export const alt = "Pawvia Kuwait Category Collection";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string; category: string }>;
}) {
  const { category } = await params;
  return renderCategoryOgImage(category);
}
