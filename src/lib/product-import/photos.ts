import { validateImageUpload } from "@/lib/admin/upload-validation";
import { isPlaceholderImageEntry } from "@/lib/images";
import type {
  ImageEntry,
  ProductImages,
  ProductMediaKind,
  ProductMediaRow,
  ProductVariantRow,
  ProductWithVariants,
} from "@/types/db";

export type SinglePhotoSlotKind = "main" | "front" | "side" | "back";
export type MultiPhotoSlotKind = "lifestyle" | "macro" | "detail";
export type PhotoSlotKind = SinglePhotoSlotKind | MultiPhotoSlotKind;

export interface ParsedPhotoFilename {
  ok: true;
  rawFileName: string;
  prefix: string;
  slug: string;
  colorNameRaw: string | null;
  slotKind: PhotoSlotKind;
  slotIndex: number | null;
  canonicalSlot: string;
  ext: string;
}

export interface FailedPhotoFilename {
  ok: false;
  rawFileName: string;
  error: string;
}

export type PhotoFilenameParseResult = ParsedPhotoFilename | FailedPhotoFilename;

export interface ColorSwatchMatchResult {
  colorHex: string | null;
  colorName: string | null;
  variantId: string | null;
  warning: string | null;
}

export interface BulkPhotoCommitItem {
  slot: string;
  slotKind: PhotoSlotKind;
  slotIndex: number | null;
  url: string;
  alt_en: string;
  alt_ar: string;
  color_hex: string | null;
  variant_id: string | null;
}

export interface ProductPhotoMergeResult {
  nextImages: ProductImages;
  nextMedia: Array<{
    id?: string;
    kind: ProductMediaKind;
    url: string;
    alt_en: string;
    alt_ar: string;
    color_hex: string | null;
    variant_id: string | null;
    sort_order: number;
  }>;
  appliedSlots: string[];
  skippedSlots: string[];
  usedFrontAsMain: boolean;
}

export interface PublishEligibilityResult {
  eligible: boolean;
  reasons: string[];
}

export interface StagedPhotoMatch {
  id: string;
  file: File;
  parsed: ParsedPhotoFilename;
  productId: string;
  productSlug: string;
  matchedBy: "variant_sku" | "photo_prefix" | "slug";
  colorMatch: ColorSwatchMatchResult;
  duplicateKey: string;
}

export interface UnmatchedPhotoFile {
  id: string;
  file: File;
  reason: string;
  parsedSlug: string | null;
}

export interface AmbiguousPhotoFile {
  id: string;
  file: File;
  prefix: string;
  matchingSlugs: string[];
  reason: string;
}

export interface DuplicatePhotoSlotItem {
  id: string;
  file: File;
  productSlug: string;
  canonicalSlot: string;
  keptFileName: string;
  reason: string;
}

const GENERAL_CHEAT_SHEET_HEADER = `PAWVIA BULK PHOTO NAMING CHEAT SHEET
======================================

Supported filename patterns:
  1. Prefix + Slot (recommended for SKU matching):
     {sku}-{slot}[-n].{ext}      or   {sku}__{slot}[-n].{ext}
     {photo_prefix}-{slot}[-n].{ext}
     {slug}-{slot}[-n].{ext}     or   {slug}__{slot}[-n].{ext}

  2. Optional swatch color linking (Prompt 2 compatible):
     {slug}__{color-name}__{slot}.{ext}

Prefix resolution priority:
  variant SKU  ->  product photo_prefix  ->  product slug

Allowed slots (case-insensitive):
  - studio (alias of main) / main   Main studio image (recommended 1:1 square)
  - front / side / back             Additional flat-lay / angle shots
  - lifestyle / lifestyle-1..n      On-pet lifestyle photos (recommended 4:5 portrait)
  - macro / macro-1..n              Fabric/texture close-up (recommended 4:5 portrait)
  - detail / detail-1..n            Hardware/stitch detail shots

Allowed formats & alpha behavior:
  - .jpg, .jpeg, .png, .webp up to 10 MB (browser-compressed to <= 1600px WebP)
  - PNG/WebP transparency is preserved by default unless "Flatten onto brand cream (#FAF6F0)" is enabled.
`;

export function buildPhotoNamingCheatSheet(products: ProductWithVariants[] = []): string {
  const drafts = products.filter(
    (p) => !p.is_active || isPlaceholderImageEntry(p.images?.main),
  );

  if (drafts.length === 0) {
    return `${GENERAL_CHEAT_SHEET_HEADER}
Examples:
  PWV-COAT-BLK-M-studio.webp
  PWV-COAT-BLK-M-lifestyle.webp
  PWV-COAT-BLK-M-macro.webp
  nordic-fair-isle-knit-sweater__black__front.jpg
`;
  }

  const lines: string[] = [
    GENERAL_CHEAT_SHEET_HEADER,
    "EXACT FILENAMES FOR CURRENT DRAFTS:",
    "----------------------------------",
  ];

  for (const prod of drafts.slice(0, 40)) {
    lines.push(`\n# ${prod.name_en} (slug: ${prod.slug}${prod.photo_prefix ? `, photo_prefix: ${prod.photo_prefix}` : ""})`);
    if (prod.product_variants && prod.product_variants.length > 0) {
      for (const v of prod.product_variants) {
        lines.push(`  - Variant [${v.size} / ${v.color_name}] SKU ${v.sku}:`);
        lines.push(`      ${v.sku}-studio.webp`);
        lines.push(`      ${v.sku}-lifestyle.webp`);
        lines.push(`      ${v.sku}-macro.webp`);
      }
    } else {
      const prefix = prod.photo_prefix || prod.slug;
      lines.push(`  - ${prefix}-studio.webp`);
      lines.push(`  - ${prefix}-lifestyle.webp`);
      lines.push(`  - ${prefix}-macro.webp`);
    }
  }

  return `${lines.join("\n")}\n`;
}

export const BULK_PHOTO_NAMING_CHEAT_SHEET = buildPhotoNamingCheatSheet([]);

const PREFIX_REGEX = /^[a-z0-9][a-z0-9_-]*$/;
const ALLOWED_RAW_EXT = new Set(["jpg", "jpeg", "png", "webp"]);
const TRAILING_SLOT_HYPHEN_RE =
  /^(.+)-(lifestyle|studio|detail|front|macro|main|side|back)(?:-([1-9]\d*))?$/i;

export function parsePhotoSlotToken(rawSlot: string): {
  slotKind: PhotoSlotKind;
  slotIndex: number | null;
  canonicalSlot: string;
} | null {
  const token = rawSlot.trim().toLowerCase();
  if (token === "main" || token === "studio") {
    return { slotKind: "main", slotIndex: null, canonicalSlot: "main" };
  }
  if (token === "front" || token === "side" || token === "back") {
    return { slotKind: token, slotIndex: null, canonicalSlot: token };
  }
  if (token === "lifestyle" || token === "macro" || token === "detail") {
    return { slotKind: token, slotIndex: 1, canonicalSlot: `${token}-1` };
  }

  const indexedMatch = token.match(/^(lifestyle|macro|detail)-([1-9]\d*)$/);
  if (indexedMatch && indexedMatch[1] && indexedMatch[2]) {
    const slotKind = indexedMatch[1] as MultiPhotoSlotKind;
    const slotIndex = Number.parseInt(indexedMatch[2], 10);
    return {
      slotKind,
      slotIndex,
      canonicalSlot: `${slotKind}-${slotIndex}`,
    };
  }

  return null;
}

/**
 * Parses:
 * - `{prefix}-{slot}[-n].{ext}` (longest trailing known slot token; supports hyphenated SKUs)
 * - `{prefix}__{slot}[-n].{ext}` (tolerates spaces around `__`)
 * - `{slug}__{color-name}__{slot}.{ext}` (Prompt 2 backward compatibility)
 */
export function parseProductPhotoFilename(rawPathOrName: string): PhotoFilenameParseResult {
  const rawFileName = rawPathOrName.split(/[/\\]/).pop()?.trim() ?? "";
  if (!rawFileName) {
    return { ok: false, rawFileName: rawPathOrName, error: "Empty filename." };
  }

  const dotIdx = rawFileName.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === rawFileName.length - 1) {
    return {
      ok: false,
      rawFileName,
      error: "Filename has no image extension (.jpg, .jpeg, .png, .webp).",
    };
  }

  const stem = rawFileName.slice(0, dotIdx).trim();
  const ext = rawFileName.slice(dotIdx + 1).trim().toLowerCase();
  if (!ALLOWED_RAW_EXT.has(ext)) {
    return {
      ok: false,
      rawFileName,
      error: `Unsupported extension ".${ext}". Use .jpg, .jpeg, .png, or .webp.`,
    };
  }

  // Case 1: Explicit `__` delimiter
  if (stem.includes("__")) {
    const segments = stem.split("__").map((part) => part.trim());
    if (segments.length > 3) {
      return {
        ok: false,
        rawFileName,
        error: 'Too many "__" segments. Expected {prefix}__{slot}.{ext} or {slug}__{color}__{slot}.{ext}.',
      };
    }

    const prefixCandidate = (segments[0] ?? "").trim();
    const prefixLower = prefixCandidate.toLowerCase();
    if (!prefixLower || !PREFIX_REGEX.test(prefixLower)) {
      return {
        ok: false,
        rawFileName,
        error: `Invalid prefix/slug "${prefixCandidate}" before "__".`,
      };
    }

    const colorNameRaw = segments.length === 3 ? segments[1] || null : null;
    const rawSlot = segments.length === 3 ? segments[2] ?? "" : segments[1] ?? "";
    if (!rawSlot) {
      return {
        ok: false,
        rawFileName,
        error: 'Missing slot name after "__".',
      };
    }

    const parsedSlot = parsePhotoSlotToken(rawSlot);
    if (!parsedSlot) {
      return {
        ok: false,
        rawFileName,
        error: `Unknown slot "${rawSlot}". Allowed: studio, main, front, side, back, lifestyle[-n], macro[-n], detail[-n].`,
      };
    }

    return {
      ok: true,
      rawFileName,
      prefix: prefixCandidate,
      slug: prefixLower,
      colorNameRaw,
      slotKind: parsedSlot.slotKind,
      slotIndex: parsedSlot.slotIndex,
      canonicalSlot: parsedSlot.canonicalSlot,
      ext,
    };
  }

  // Case 2: Hyphenated `{prefix}-{slot}[-n].{ext}` matched at the END
  const match = stem.match(TRAILING_SLOT_HYPHEN_RE);
  if (!match || !match[1] || !match[2]) {
    return {
      ok: false,
      rawFileName,
      error:
        'Missing or unknown slot suffix. Expected {prefix}-{slot}.{ext} or {slug}__{slot}.{ext} (e.g. SKU-studio.webp).',
    };
  }

  const prefixCandidate = match[1].trim();
  const prefixLower = prefixCandidate.toLowerCase();
  if (!PREFIX_REGEX.test(prefixLower)) {
    return {
      ok: false,
      rawFileName,
      error: `Invalid product/SKU prefix "${prefixCandidate}".`,
    };
  }

  const rawSlotToken = match[3] ? `${match[2]}-${match[3]}` : match[2];
  const parsedSlot = parsePhotoSlotToken(rawSlotToken);
  if (!parsedSlot) {
    return {
      ok: false,
      rawFileName,
      error: `Unknown slot "${rawSlotToken}".`,
    };
  }

  return {
    ok: true,
    rawFileName,
    prefix: prefixCandidate,
    slug: prefixLower,
    colorNameRaw: null,
    slotKind: parsedSlot.slotKind,
    slotIndex: parsedSlot.slotIndex,
    canonicalSlot: parsedSlot.canonicalSlot,
    ext,
  };
}

function normalizeColorToken(val: string): string {
  return val.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function matchVariantColorForProduct(
  product: Pick<ProductWithVariants, "slug" | "product_variants">,
  colorNameRaw: string | null,
): ColorSwatchMatchResult {
  if (!colorNameRaw) {
    return { colorHex: null, colorName: null, variantId: null, warning: null };
  }

  const normalizedQuery = normalizeColorToken(colorNameRaw);
  const variants = product.product_variants ?? [];
  const matching = variants.filter((v) => {
    const byName = normalizeColorToken(v.color_name) === normalizedQuery;
    const byHex =
      v.color_hex.replace(/^#/, "").toLowerCase() ===
      colorNameRaw.replace(/^#/, "").trim().toLowerCase();
    return byName || byHex;
  });

  if (matching.length === 0) {
    return {
      colorHex: null,
      colorName: null,
      variantId: null,
      warning: `Color "${colorNameRaw}" did not match any variant swatch on "${product.slug}"; color link ignored.`,
    };
  }

  const distinctHexes = new Set(matching.map((v) => v.color_hex.toUpperCase()));
  const first = matching[0]!;
  return {
    colorHex: first.color_hex.toUpperCase(),
    colorName: first.color_name,
    variantId: distinctHexes.size === 1 && matching.length === 1 ? first.id : null,
    warning: null,
  };
}

export type PrefixResolution =
  | {
      kind: "matched";
      product: ProductWithVariants;
      matchedVariant: ProductVariantRow | null;
      matchedBy: "variant_sku" | "photo_prefix" | "slug";
    }
  | {
      kind: "ambiguous";
      matchingSlugs: string[];
    }
  | {
      kind: "unmatched";
    };

/**
 * Resolves a filename prefix against catalog products in strict priority:
 * 1) exact variant SKU
 * 2) product `photo_prefix`
 * 3) product `slug`
 * Flags `"ambiguous"` if >1 distinct product matches at that tier.
 */
export function resolvePhotoPrefixMatch(
  prefix: string,
  products: ProductWithVariants[],
): PrefixResolution {
  const key = prefix.trim().toLowerCase();
  if (!key) return { kind: "unmatched" };

  // 1. Exact variant SKU
  const skuMatches: Array<{ product: ProductWithVariants; variant: ProductVariantRow }> = [];
  for (const prod of products) {
    for (const v of prod.product_variants ?? []) {
      if (v.sku.trim().toLowerCase() === key) {
        skuMatches.push({ product: prod, variant: v });
      }
    }
  }
  if (skuMatches.length > 0) {
    const distinctProducts = new Set(skuMatches.map((m) => m.product.id));
    if (distinctProducts.size > 1) {
      return {
        kind: "ambiguous",
        matchingSlugs: Array.from(new Set(skuMatches.map((m) => m.product.slug))),
      };
    }
    return {
      kind: "matched",
      product: skuMatches[0]!.product,
      matchedVariant: skuMatches[0]!.variant,
      matchedBy: "variant_sku",
    };
  }

  // 2. Product photo_prefix
  const prefixMatches = products.filter(
    (p) => (p.photo_prefix ?? "").trim().toLowerCase() === key,
  );
  if (prefixMatches.length > 1) {
    return {
      kind: "ambiguous",
      matchingSlugs: prefixMatches.map((p) => p.slug),
    };
  }
  if (prefixMatches.length === 1) {
    return {
      kind: "matched",
      product: prefixMatches[0]!,
      matchedVariant: null,
      matchedBy: "photo_prefix",
    };
  }

  // 3. Product slug
  const slugMatches = products.filter((p) => p.slug.trim().toLowerCase() === key);
  if (slugMatches.length > 1) {
    return {
      kind: "ambiguous",
      matchingSlugs: slugMatches.map((p) => p.slug),
    };
  }
  if (slugMatches.length === 1) {
    return {
      kind: "matched",
      product: slugMatches[0]!,
      matchedVariant: null,
      matchedBy: "slug",
    };
  }

  return { kind: "unmatched" };
}

const SLOT_LABELS_EN: Record<PhotoSlotKind, string> = {
  main: "Main Studio",
  front: "Front View",
  side: "Side View",
  back: "Back View",
  lifestyle: "On Pet",
  macro: "Fabric Close-up",
  detail: "Detail View",
};

const SLOT_LABELS_AR: Record<PhotoSlotKind, string> = {
  main: "الصورة الرئيسية",
  front: "منظر أمامي",
  side: "منظر جانبي",
  back: "منظر خلفي",
  lifestyle: "على الحيوان الأليف",
  macro: "تفاصيل القماش",
  detail: "لقطة تفصيلية",
};

export function buildDefaultPhotoAlt(
  product: Pick<ProductWithVariants, "name_en" | "name_ar">,
  slotKind: PhotoSlotKind,
  slotIndex: number | null,
  colorName?: string | null,
): { alt_en: string; alt_ar: string } {
  const idxSuffix = slotIndex !== null ? ` ${slotIndex}` : "";
  const colorSuffix = colorName ? ` (${colorName})` : "";
  const enBase = `${product.name_en.trim()} — ${SLOT_LABELS_EN[slotKind]}${idxSuffix}${colorSuffix}`;
  const arBase = `${product.name_ar.trim()} — ${SLOT_LABELS_AR[slotKind]}${idxSuffix}`;
  return {
    alt_en: enBase.slice(0, 180),
    alt_ar: arBase.slice(0, 180),
  };
}

function isRealImageEntry(entry: ImageEntry | undefined | null): entry is ImageEntry {
  return Boolean(entry) && !isPlaceholderImageEntry(entry);
}

/**
 * Merges newly uploaded slot URLs into existing `products.images` and `product_media`
 * without wiping unrelated fields or existing slots unless `replaceExisting` is true.
 * If `main` remains missing after merging, promotes `front` to `main`.
 */
export function mergeProductPhotos(params: {
  existingImages: ProductImages | null | undefined;
  existingMedia: ProductMediaRow[] | null | undefined;
  incoming: BulkPhotoCommitItem[];
  replaceExisting: boolean;
}): ProductPhotoMergeResult {
  const { existingImages, existingMedia, incoming, replaceExisting } = params;

  const baseImages: ProductImages = {
    main: existingImages?.main ?? "",
    ...(existingImages?.front ? { front: existingImages.front } : {}),
    ...(existingImages?.side ? { side: existingImages.side } : {}),
    ...(existingImages?.back ? { back: existingImages.back } : {}),
    ...(existingImages?.lifestyle ? { lifestyle: [...existingImages.lifestyle] } : {}),
  };

  const nextLifestyle: ImageEntry[] = [...(baseImages.lifestyle ?? [])].filter((e) =>
    isRealImageEntry(e),
  );

  const nextMedia: ProductPhotoMergeResult["nextMedia"] = (existingMedia ?? []).map((m) => ({
    id: m.id,
    kind: m.kind,
    url: m.url,
    alt_en: m.alt_en,
    alt_ar: m.alt_ar,
    color_hex: m.color_hex,
    variant_id: m.variant_id,
    sort_order: m.sort_order,
  }));

  const appliedSlots: string[] = [];
  const skippedSlots: string[] = [];

  for (const item of incoming) {
    if (
      item.slotKind === "main" ||
      item.slotKind === "front" ||
      item.slotKind === "side" ||
      item.slotKind === "back"
    ) {
      const currentEntry = baseImages[item.slotKind];
      const hasExisting = isRealImageEntry(currentEntry);
      if (hasExisting && !replaceExisting) {
        skippedSlots.push(item.slot);
      } else {
        baseImages[item.slotKind] = item.url;
        appliedSlots.push(item.slot);
      }

      if (item.color_hex) {
        const mediaKind: ProductMediaKind =
          item.slotKind === "main" ? "front" : item.slotKind;
        const matchIdx = nextMedia.findIndex(
          (m) =>
            m.kind === mediaKind &&
            (m.color_hex ?? "").toUpperCase() === item.color_hex!.toUpperCase(),
        );
        if (matchIdx >= 0) {
          if (replaceExisting) {
            nextMedia[matchIdx] = {
              ...nextMedia[matchIdx]!,
              url: item.url,
              alt_en: item.alt_en,
              alt_ar: item.alt_ar,
              variant_id: item.variant_id,
            };
          }
        } else {
          nextMedia.push({
            kind: mediaKind,
            url: item.url,
            alt_en: item.alt_en,
            alt_ar: item.alt_ar,
            color_hex: item.color_hex,
            variant_id: item.variant_id,
            sort_order: nextMedia.length,
          });
        }
      }
    }
  }

  const lifestyleItems = incoming
    .filter((i) => i.slotKind === "lifestyle")
    .sort((a, b) => (a.slotIndex ?? 1) - (b.slotIndex ?? 1));

  for (const item of lifestyleItems) {
    const idx = Math.max(0, (item.slotIndex ?? 1) - 1);
    if (idx < nextLifestyle.length && isRealImageEntry(nextLifestyle[idx])) {
      if (!replaceExisting) {
        skippedSlots.push(item.slot);
      } else {
        nextLifestyle[idx] = item.url;
        appliedSlots.push(item.slot);
      }
    } else {
      nextLifestyle.push(item.url);
      appliedSlots.push(item.slot);
    }

    if (item.color_hex) {
      const matchIdx = nextMedia.findIndex(
        (m) =>
          m.kind === "lifestyle" &&
          (m.color_hex ?? "").toUpperCase() === item.color_hex!.toUpperCase() &&
          m.sort_order === idx,
      );
      if (matchIdx >= 0) {
        if (replaceExisting) {
          nextMedia[matchIdx] = {
            ...nextMedia[matchIdx]!,
            url: item.url,
            alt_en: item.alt_en,
            alt_ar: item.alt_ar,
            variant_id: item.variant_id,
          };
        }
      } else {
        nextMedia.push({
          kind: "lifestyle",
          url: item.url,
          alt_en: item.alt_en,
          alt_ar: item.alt_ar,
          color_hex: item.color_hex,
          variant_id: item.variant_id,
          sort_order: idx,
        });
      }
    }
  }

  if (nextLifestyle.length > 0) {
    baseImages.lifestyle = nextLifestyle;
  } else {
    delete baseImages.lifestyle;
  }

  const isMacroOrDetail = (
    i: BulkPhotoCommitItem,
  ): i is BulkPhotoCommitItem & { slotKind: "macro" | "detail" } =>
    i.slotKind === "macro" || i.slotKind === "detail";

  const extraItems = incoming
    .filter(isMacroOrDetail)
    .sort((a, b) => (a.slotIndex ?? 1) - (b.slotIndex ?? 1));

  for (const item of extraItems) {
    const targetSort = Math.max(0, (item.slotIndex ?? 1) - 1);
    const normalizedHex = item.color_hex ? item.color_hex.toUpperCase() : null;
    const matchIdx = nextMedia.findIndex(
      (m) =>
        m.kind === item.slotKind &&
        m.sort_order === targetSort &&
        (m.color_hex ? m.color_hex.toUpperCase() : null) === normalizedHex,
    );

    if (matchIdx >= 0) {
      if (!replaceExisting) {
        skippedSlots.push(item.slot);
      } else {
        nextMedia[matchIdx] = {
          ...nextMedia[matchIdx]!,
          url: item.url,
          alt_en: item.alt_en,
          alt_ar: item.alt_ar,
          color_hex: normalizedHex,
          variant_id: item.variant_id,
        };
        appliedSlots.push(item.slot);
      }
    } else {
      nextMedia.push({
        kind: item.slotKind,
        url: item.url,
        alt_en: item.alt_en,
        alt_ar: item.alt_ar,
        color_hex: normalizedHex,
        variant_id: item.variant_id,
        sort_order: targetSort,
      });
      appliedSlots.push(item.slot);
    }
  }

  let usedFrontAsMain = false;
  if (!isRealImageEntry(baseImages.main) && isRealImageEntry(baseImages.front)) {
    baseImages.main = baseImages.front;
    usedFrontAsMain = true;
  }

  return {
    nextImages: baseImages,
    nextMedia,
    appliedSlots,
    skippedSlots,
    usedFrontAsMain,
  };
}

export function evaluatePublishEligibility(
  product: Pick<
    ProductWithVariants,
    "images" | "product_variants" | "name_ar" | "description_ar"
  >,
): PublishEligibilityResult {
  const reasons: string[] = [];

  if (!isRealImageEntry(product.images?.main)) {
    reasons.push("Missing main photo");
  }

  const inStockCount = (product.product_variants ?? []).filter((v) => v.stock_qty > 0).length;
  if (inStockCount === 0) {
    reasons.push("No in-stock variant (at least one variant needs stock > 0)");
  }

  if (!product.name_ar || product.name_ar.trim().length < 2) {
    reasons.push("Missing Arabic name (name_ar)");
  }

  if (!product.description_ar || product.description_ar.trim().length === 0) {
    reasons.push("Missing Arabic description (description_ar)");
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

/**
 * Classifies dropped files against known catalog products (variant SKU -> photo_prefix -> slug)
 * into: matched, unmatched, ambiguous, and duplicates.
 */
export function classifyPhotoDropBatch(
  files: File[],
  products: ProductWithVariants[],
): {
  matched: StagedPhotoMatch[];
  unmatched: UnmatchedPhotoFile[];
  ambiguous: AmbiguousPhotoFile[];
  duplicates: DuplicatePhotoSlotItem[];
} {
  const matched: StagedPhotoMatch[] = [];
  const unmatched: UnmatchedPhotoFile[] = [];
  const ambiguous: AmbiguousPhotoFile[] = [];
  const duplicates: DuplicatePhotoSlotItem[] = [];
  const seenKeys = new Map<string, string>();

  files.forEach((file, idx) => {
    const itemId = `${file.name}-${file.size}-${idx}`;
    const sizeTypeCheck = validateImageUpload(
      { name: file.name, type: file.type, size: file.size },
      "raw",
    );
    if (!sizeTypeCheck.ok) {
      unmatched.push({
        id: itemId,
        file,
        reason: sizeTypeCheck.error,
        parsedSlug: null,
      });
      return;
    }

    const parsed = parseProductPhotoFilename(file.name);
    if (!parsed.ok) {
      unmatched.push({
        id: itemId,
        file,
        reason: parsed.error,
        parsedSlug: null,
      });
      return;
    }

    const resolution = resolvePhotoPrefixMatch(parsed.prefix, products);
    if (resolution.kind === "ambiguous") {
      ambiguous.push({
        id: itemId,
        file,
        prefix: parsed.prefix,
        matchingSlugs: resolution.matchingSlugs,
        reason: `Prefix "${parsed.prefix}" matched multiple products (${resolution.matchingSlugs.join(", ")}).`,
      });
      return;
    }
    if (resolution.kind === "unmatched") {
      unmatched.push({
        id: itemId,
        file,
        reason: `No variant SKU, photo_prefix, or product slug matched "${parsed.prefix}".`,
        parsedSlug: parsed.slug,
      });
      return;
    }

    const { product, matchedVariant, matchedBy } = resolution;
    const colorMatch: ColorSwatchMatchResult = matchedVariant
      ? {
          colorHex: matchedVariant.color_hex.toUpperCase(),
          colorName: matchedVariant.color_name,
          variantId: matchedVariant.id,
          warning: null,
        }
      : matchVariantColorForProduct(product, parsed.colorNameRaw);

    const duplicateKey = `${product.id}::${parsed.canonicalSlot}::${colorMatch.colorHex ?? ""}`;
    const existingKeeper = seenKeys.get(duplicateKey);
    if (existingKeeper) {
      duplicates.push({
        id: itemId,
        file,
        productSlug: product.slug,
        canonicalSlot: parsed.canonicalSlot,
        keptFileName: existingKeeper,
        reason: `Duplicate slot "${parsed.canonicalSlot}" for "${product.slug}" (already staged "${existingKeeper}").`,
      });
      return;
    }

    seenKeys.set(duplicateKey, file.name);
    matched.push({
      id: itemId,
      file,
      parsed,
      productId: product.id,
      productSlug: product.slug,
      matchedBy,
      colorMatch,
      duplicateKey,
    });
  });

  return { matched, unmatched, ambiguous, duplicates };
}
