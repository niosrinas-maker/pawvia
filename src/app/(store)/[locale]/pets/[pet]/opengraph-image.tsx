import { renderPetOgImage } from "@/lib/og";

export const alt = "Pawvia Kuwait Pet Collection";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string; pet: string }>;
}) {
  const { pet } = await params;
  return renderPetOgImage(pet);
}
