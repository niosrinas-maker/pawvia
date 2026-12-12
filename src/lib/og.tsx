import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { STORE_CONFIG, urlSlugToCategory } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import { resolveImageUrl } from "@/lib/images";
import { getProductBySlug } from "@/lib/supabase/catalog";
import { isPlaceholderImageEntry } from "@/components/ui/CroppedImage";

export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;

function guessMimeType(filePathOrUrl: string): string {
  const clean = filePathOrUrl.split("?")[0]?.toLowerCase() ?? "";
  if (clean.endsWith(".png")) return "image/png";
  if (clean.endsWith(".webp")) return "image/webp";
  if (clean.endsWith(".gif")) return "image/gif";
  if (clean.endsWith(".svg")) return "image/svg+xml";
  return "image/jpeg";
}

async function toSatoriSafeDataUrl(buf: Buffer, mime: string): Promise<string> {
  if (mime === "image/jpeg" || mime === "image/png" || mime === "image/gif") {
    return `data:${mime};base64,${buf.toString("base64")}`;
  }

  // @vercel/og's resvg renderer does not rasterize WebP/AVIF inside SVG <image>; convert to PNG via sharp.
  const sharpModule = await import("sharp");
  const sharpFn = sharpModule.default;
  const pngBuffer = await sharpFn(buf)
    .resize(920, 1020, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  return `data:image/png;base64,${pngBuffer.toString("base64")}`;
}

export async function loadImageDataUrl(src: string | null | undefined): Promise<string | null> {
  if (!src || src.startsWith("placeholder://")) return null;

  try {
    if (src.startsWith("/")) {
      const safeRel = src.replace(/^\/+/, "");
      const absPath = path.join(process.cwd(), "public", safeRel);
      const buf = await readFile(absPath);
      const mime = guessMimeType(safeRel);
      return await toSatoriSafeDataUrl(buf, mime);
    }

    if (src.startsWith("http://") || src.startsWith("https://")) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch(src, { signal: controller.signal });
        if (!res.ok) return null;
        const mime = res.headers.get("content-type")?.split(";")[0]?.trim() || guessMimeType(src);
        const buf = Buffer.from(await res.arrayBuffer());
        return await toSatoriSafeDataUrl(buf, mime);
      } finally {
        clearTimeout(timeout);
      }
    }
  } catch {
    return null;
  }

  return null;
}

export async function renderBrandOgImage(options?: {
  badge?: string;
  heading?: string;
  subline?: string;
}): Promise<ImageResponse> {
  const logoDataUrl = await loadImageDataUrl("/brand/pawvia-logo.jpg");

  const badge = options?.badge ?? "KUWAIT BOUTIQUE PET SHOP";
  const heading = options?.heading ?? STORE_CONFIG.brandName;
  const subline =
    options?.subline ?? "Happy Pets, Happier You — Boutique Knitwear & Accessories in Kuwait";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "56px 72px",
          background: "linear-gradient(135deg, #FFF9F3 0%, #FDE8E4 62%, #F9D6DC 100%)",
          color: "#4A271B",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        {/* Left column */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            maxWidth: "660px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              alignSelf: "flex-start",
              padding: "10px 22px",
              borderRadius: "9999px",
              background: "#F299A9",
              color: "#4A271B",
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: "0.06em",
            }}
          >
            {badge}
          </div>

          <div
            style={{
              display: "flex",
              marginTop: "24px",
              fontSize: 64,
              fontWeight: 800,
              lineHeight: 1.08,
              color: "#4A271B",
            }}
          >
            {heading}
          </div>

          <div
            style={{
              display: "flex",
              marginTop: "20px",
              fontSize: 28,
              lineHeight: 1.35,
              color: "#7A5547",
            }}
          >
            {subline}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "18px",
              marginTop: "36px",
              fontSize: 21,
              fontWeight: 700,
              color: "#4A271B",
            }}
          >
            <div
              style={{
                display: "flex",
                padding: "10px 20px",
                borderRadius: "9999px",
                background: "#FFFFFF",
                border: "2px solid rgba(74,39,27,0.12)",
              }}
            >
              Same-Day & Next-Day Kuwait Delivery
            </div>
            <div
              style={{
                display: "flex",
                padding: "10px 20px",
                borderRadius: "9999px",
                background: "#4A271B",
                color: "#FFF9F3",
              }}
            >
              KWD Pricing
            </div>
          </div>
        </div>

        {/* Right circular logo */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "340px",
            height: "340px",
            borderRadius: "9999px",
            background: "#FFFFFF",
            border: "10px solid #F299A9",
            overflow: "hidden",
            boxShadow: "0 24px 60px rgba(74, 39, 27, 0.16)",
          }}
        >
          {logoDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoDataUrl}
              alt="Pawvia"
              width={340}
              height={340}
              style={{ width: "340px", height: "340px", objectFit: "cover" }}
            />
          ) : (
            <div style={{ display: "flex", fontSize: 54, fontWeight: 800, color: "#4A271B" }}>
              Pawvia
            </div>
          )}
        </div>
      </div>
    ),
    { ...OG_IMAGE_SIZE },
  );
}

export async function renderProductOgImage(options: {
  name: string;
  categoryLabel: string;
  priceKwd: number;
  salePriceKwd: number | null;
  imagePath: string | null;
}): Promise<ImageResponse> {
  const [productImageUrl, logoDataUrl] = await Promise.all([
    loadImageDataUrl(options.imagePath),
    loadImageDataUrl("/brand/pawvia-logo.jpg"),
  ]);

  const effectiveImage = productImageUrl ?? logoDataUrl;
  const hasSale =
    typeof options.salePriceKwd === "number" && options.salePriceKwd < options.priceKwd;
  const displayPrice = formatKWD(
    hasSale && options.salePriceKwd !== null ? options.salePriceKwd : options.priceKwd,
    "en",
  );
  const originalPrice = hasSale ? formatKWD(options.priceKwd, "en") : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "48px 64px",
          background: "linear-gradient(135deg, #FFF9F3 0%, #FDE8E4 100%)",
          color: "#4A271B",
          fontFamily: "sans-serif",
        }}
      >
        {/* Product Photo Frame */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "460px",
            height: "510px",
            borderRadius: "36px",
            background: "#FFFFFF",
            border: "4px solid rgba(74, 39, 27, 0.1)",
            overflow: "hidden",
            boxShadow: "0 20px 50px rgba(74, 39, 27, 0.12)",
          }}
        >
          {effectiveImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={effectiveImage}
              alt={options.name}
              width={460}
              height={510}
              style={{ width: "460px", height: "510px", objectFit: "cover" }}
            />
          ) : (
            <div style={{ display: "flex", fontSize: 40, fontWeight: 800, color: "#4A271B" }}>
              Pawvia
            </div>
          )}
        </div>

        {/* Details Column */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            width: "550px",
            height: "510px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            {logoDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoDataUrl}
                alt="Pawvia"
                width={52}
                height={52}
                style={{
                  width: "52px",
                  height: "52px",
                  borderRadius: "9999px",
                  border: "2px solid #F299A9",
                  objectFit: "cover",
                }}
              />
            )}
            <div
              style={{
                display: "flex",
                fontSize: 24,
                fontWeight: 800,
                color: "#4A271B",
              }}
            >
              Pawvia Kuwait
            </div>
            <div
              style={{
                display: "flex",
                padding: "6px 16px",
                borderRadius: "9999px",
                background: "#FDE8E4",
                border: "1px solid rgba(217, 86, 110, 0.35)",
                color: "#D9566E",
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              {options.categoryLabel}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              marginTop: "28px",
              fontSize: 48,
              fontWeight: 800,
              lineHeight: 1.14,
              color: "#4A271B",
            }}
          >
            {options.name}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "18px",
              marginTop: "32px",
            }}
          >
            <div
              style={{
                display: "flex",
                padding: "14px 28px",
                borderRadius: "9999px",
                background: "#4A271B",
                color: "#FFF9F3",
                fontSize: 34,
                fontWeight: 800,
              }}
            >
              {displayPrice}
            </div>

            {originalPrice && (
              <div
                style={{
                  display: "flex",
                  fontSize: 26,
                  fontWeight: 600,
                  color: "#7A5547",
                  textDecoration: "line-through",
                }}
              >
                {originalPrice}
              </div>
            )}
          </div>

          <div
            style={{
              display: "flex",
              marginTop: "32px",
              fontSize: 22,
              fontWeight: 600,
              color: "#7A5547",
            }}
          >
            Same-day & next-day delivery across Kuwait · 7-day exchanges
          </div>
        </div>
      </div>
    ),
    { ...OG_IMAGE_SIZE },
  );
}

const CATEGORY_OG_COPY: Record<string, { heading: string; subline: string }> = {
  clothing: {
    heading: "Clothing & Winter Wear",
    subline: "Cozy knit sweaters & plush hooded coats tailored for dogs & cats in Kuwait",
  },
  collars_leashes: {
    heading: "Collars & Leashes",
    subline: "Durable boutique collars, harnesses & leashes delivered across Kuwait",
  },
  toys: {
    heading: "Pet Toys",
    subline: "Playful chew toys & interactive favorites for happy dogs & cats in Kuwait",
  },
  bowls_feeders: {
    heading: "Bowls & Feeders",
    subline: "Ceramic bowls & elevated feeders delivered across all six Kuwait governorates",
  },
  beds_grooming: {
    heading: "Beds & Grooming",
    subline: "Soft donut beds & gentle grooming essentials for pets in Kuwait",
  },
  accessories: {
    heading: "Pet Accessories",
    subline: "Boutique everyday pet essentials priced in KWD with fast Kuwait delivery",
  },
};

const PET_OG_COPY: Record<string, { heading: string; subline: string }> = {
  dogs: {
    heading: "Dogs Collection",
    subline: "Cozy winter knits, harnesses, collars & playful favorites for dogs in Kuwait",
  },
  cats: {
    heading: "Cats Collection",
    subline: "Soft cable-knit sweaters, plush beds & boutique picks for cats in Kuwait",
  },
  birds: {
    heading: "Birds Collection",
    subline: "Perches, natural treats & bowls curated for pet birds in Kuwait",
  },
  "small-pets": {
    heading: "Small Pets Collection",
    subline: "Gentle hideouts & cozy accessories for small pets in Kuwait",
  },
};

export async function renderCategoryOgImage(categorySlug: string): Promise<ImageResponse> {
  const typed = urlSlugToCategory(categorySlug);
  const copy = typed ? CATEGORY_OG_COPY[typed] : undefined;

  return renderBrandOgImage({
    badge: "PAWVIA KUWAIT COLLECTION",
    heading: copy?.heading ?? "Pawvia Pet Collection",
    subline: copy?.subline ?? "Boutique pet accessories & winter wear delivered across Kuwait",
  });
}

export async function renderPetOgImage(petSlug: string): Promise<ImageResponse> {
  const copy = PET_OG_COPY[petSlug];
  return renderBrandOgImage({
    badge: "SHOP BY PET · KUWAIT",
    heading: copy?.heading ?? "Pawvia Pet Picks",
    subline: copy?.subline ?? "Tailored boutique accessories for pets across Kuwait",
  });
}

export async function renderProductOgImageBySlug(slug: string): Promise<ImageResponse> {
  const { product } = await getProductBySlug(slug);
  if (!product) {
    return renderBrandOgImage();
  }

  const categoryCopy = CATEGORY_OG_COPY[product.category];
  const preferredEntry =
    product.images.front && !isPlaceholderImageEntry(product.images.front)
      ? product.images.front
      : product.images.main;
  const imagePath = isPlaceholderImageEntry(preferredEntry)
    ? "/brand/pawvia-logo.jpg"
    : resolveImageUrl(preferredEntry);

  return renderProductOgImage({
    name: product.name_en,
    categoryLabel: categoryCopy?.heading ?? "Pawvia Boutique",
    priceKwd: product.price_kwd,
    salePriceKwd: product.sale_price_kwd,
    imagePath,
  });
}
