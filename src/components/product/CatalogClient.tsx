"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Ruler, SlidersHorizontal, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { categoryToUrlSlug, type AppLocale } from "@/lib/config";
import { localizeColorName } from "@/lib/format/colors";
import { formatKWD } from "@/lib/format/currency";
import type { CatalogQueryResult, CatalogSort } from "@/lib/supabase/catalog";
import type { ActiveCatalogCounts } from "@/lib/supabase/counts";
import { SEEDED_BREEDS } from "@/lib/size-finder-breeds";
import { useShopStore } from "@/store/shop";
import type {
  BreedRow,
  PetType,
  ProductCategory,
  ProductSize,
  ProductWithVariants,
} from "@/types/db";
import { PetSizeFinder } from "@/components/product/PetSizeFinder";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { BottomSheet, Drawer } from "@/components/ui/Overlay";
import { ProductCard } from "@/components/ui/ProductCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { Slider } from "@/components/ui/Slider";
import { Swatch } from "@/components/ui/Swatch";

interface CatalogClientProps {
  locale: AppLocale | string;
  title: string;
  subtitle: string;
  initialResult: CatalogQueryResult;
  initialParams: {
    category?: ProductCategory;
    pet?: PetType;
    size?: ProductSize;
    color?: string;
    maxPrice?: number;
    onlyNew?: boolean;
    onlyBestSeller?: boolean;
    onlySale?: boolean;
    q?: string;
    fits?: string;
    sort?: CatalogSort;
  };
  lockedCategory?: ProductCategory;
  lockedPet?: PetType;
  lockedTag?: string;
  focusSearch?: boolean;
  hideHeader?: boolean;
  counts?: ActiveCatalogCounts;
  breeds?: BreedRow[];
  bedClearanceCm?: number;
  showSizeFinderStrip?: boolean;
  prioritizeFirstCards?: boolean;
}

const PET_KEYS: PetType[] = ["dog", "cat", "bird", "small_pet"];
const CATEGORY_KEYS: ProductCategory[] = [
  "clothing",
  "collars_leashes",
  "toys",
  "bowls_feeders",
  "beds_grooming",
  "accessories",
];
const SIZES: ProductSize[] = ["XS", "S", "M", "L", "XL"];

export function CatalogClient({
  locale,
  title,
  subtitle,
  initialResult,
  initialParams,
  lockedCategory,
  lockedPet,
  lockedTag,
  focusSearch = false,
  hideHeader = false,
  counts,
  breeds = SEEDED_BREEDS,
  bedClearanceCm = 15,
  showSizeFinderStrip = false,
  prioritizeFirstCards = true,
}: CatalogClientProps) {
  const visiblePetKeys = counts ? PET_KEYS.filter((key) => (counts.pets[key] ?? 0) > 0) : PET_KEYS;
  const visibleCategoryKeys = counts
    ? CATEGORY_KEYS.filter((key) => (counts.categories[key] ?? 0) > 0)
    : CATEGORY_KEYS;
  const t = useTranslations("catalog");
  const tSize = useTranslations("sizeGuide");
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const pathname = usePathname();
  const activePet = useShopStore((s) => s.activePet);
  const isArabic = locale === "ar";

  const [products, setProducts] = useState<ProductWithVariants[]>(initialResult.products);
  const [totalCount, setTotalCount] = useState(initialResult.totalCount);
  const [hasMore, setHasMore] = useState(initialResult.hasMore);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [isFilterPending, startTransition] = useTransition();
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [sizeFinderOpen, setSizeFinderOpen] = useState(false);
  const [fitsFilter, setFitsFilter] = useState<string | undefined>(initialParams.fits);

  const sliderMaxPrice = initialResult.maxCatalogPriceKwd ?? 25;

  const [category, setCategory] = useState<ProductCategory | undefined>(
    lockedCategory ?? initialParams.category,
  );
  const [pet, setPet] = useState<PetType | undefined>(lockedPet ?? initialParams.pet);
  const [size, setSize] = useState<ProductSize | undefined>(initialParams.size);
  const [color, setColor] = useState<string | undefined>(initialParams.color);
  const [maxPrice, setMaxPrice] = useState<number>(initialParams.maxPrice ?? sliderMaxPrice);
  const [onlyNew, setOnlyNew] = useState<boolean>(Boolean(initialParams.onlyNew));
  const [onlyBestSeller, setOnlyBestSeller] = useState<boolean>(
    Boolean(initialParams.onlyBestSeller),
  );
  const [onlySale, setOnlySale] = useState<boolean>(Boolean(initialParams.onlySale));
  const [sort, setSort] = useState<CatalogSort>(initialParams.sort ?? "featured");
  const [searchInput, setSearchInput] = useState<string>(initialParams.q ?? "");
  const [debouncedQ, setDebouncedQ] = useState<string>(initialParams.q ?? "");

  const isFirstRender = useRef(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      startTransition(() => {
        setDebouncedQ(searchInput.trim());
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    const queryParams = new URLSearchParams();
    if (!lockedCategory && category) queryParams.set("category", categoryToUrlSlug(category));
    if (!lockedPet && pet) queryParams.set("pet", pet);
    if (size) queryParams.set("size", size);
    if (color) queryParams.set("color", color);
    if (maxPrice < sliderMaxPrice) queryParams.set("maxPrice", String(maxPrice));
    if (onlyNew) queryParams.set("new", "1");
    if (onlyBestSeller) queryParams.set("bestseller", "1");
    if (onlySale) queryParams.set("sale", "1");
    if (debouncedQ) queryParams.set("q", debouncedQ);
    if (fitsFilter) queryParams.set("fits", fitsFilter);
    if (sort !== "featured") queryParams.set("sort", sort);

    const urlQuery = queryParams.toString();
    router.replace(urlQuery ? `${pathname}?${urlQuery}` : pathname, { scroll: false });

    const apiParams = new URLSearchParams(queryParams);
    if (lockedCategory) apiParams.set("category", lockedCategory);
    if (lockedPet) apiParams.set("pet", lockedPet);
    if (lockedTag) apiParams.set("tag", lockedTag);
    apiParams.set("page", "1");
    apiParams.set("limit", "8");

    let cancelled = false;
    setLoading(true);
    setFetchError(null);
    fetch(`/api/products?${apiParams.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Catalog request failed (${res.status})`);
        return (await res.json()) as CatalogQueryResult;
      })
      .then((data) => {
        if (cancelled) return;
        setProducts(data.products);
        setTotalCount(data.totalCount);
        setHasMore(data.hasMore);
        setPage(1);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setFetchError(err instanceof Error ? err.message : "Failed to load catalog.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    category,
    pet,
    size,
    color,
    maxPrice,
    sliderMaxPrice,
    onlyNew,
    onlyBestSeller,
    onlySale,
    debouncedQ,
    fitsFilter,
    sort,
    lockedCategory,
    lockedPet,
    lockedTag,
    pathname,
    router,
  ]);

  const handleLoadMore = async () => {
    const nextPage = page + 1;
    const apiParams = new URLSearchParams();
    if (lockedCategory ?? category) apiParams.set("category", (lockedCategory ?? category)!);
    if (lockedPet ?? pet) apiParams.set("pet", (lockedPet ?? pet)!);
    if (lockedTag) apiParams.set("tag", lockedTag);
    if (size) apiParams.set("size", size);
    if (color) apiParams.set("color", color);
    if (maxPrice < sliderMaxPrice) apiParams.set("maxPrice", String(maxPrice));
    if (onlyNew) apiParams.set("new", "1");
    if (onlyBestSeller) apiParams.set("bestseller", "1");
    if (onlySale) apiParams.set("sale", "1");
    if (debouncedQ) apiParams.set("q", debouncedQ);
    if (fitsFilter) apiParams.set("fits", fitsFilter);
    if (sort !== "featured") apiParams.set("sort", sort);
    apiParams.set("page", String(nextPage));
    apiParams.set("limit", "8");

    setLoadingMore(true);
    setFetchError(null);
    try {
      const res = await fetch(`/api/products?${apiParams.toString()}`);
      if (!res.ok) throw new Error(`Catalog request failed (${res.status})`);
      const data = (await res.json()) as CatalogQueryResult;
      setProducts((prev) => [...prev, ...data.products]);
      setHasMore(data.hasMore);
      setPage(nextPage);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "Failed to load more products.");
    } finally {
      setLoadingMore(false);
    }
  };

  const handleClearFilters = () => {
    setSearchInput("");
    startTransition(() => {
      if (!lockedCategory) setCategory(undefined);
      if (!lockedPet) setPet(undefined);
      setSize(undefined);
      setColor(undefined);
      setMaxPrice(sliderMaxPrice);
      setOnlyNew(false);
      setOnlyBestSeller(false);
      setOnlySale(false);
      setFitsFilter(undefined);
      setSort("featured");
    });
  };

  const activeFilterCount =
    (!lockedCategory && category ? 1 : 0) +
    (!lockedPet && pet ? 1 : 0) +
    (size ? 1 : 0) +
    (color ? 1 : 0) +
    (maxPrice < sliderMaxPrice ? 1 : 0) +
    (onlyNew ? 1 : 0) +
    (onlyBestSeller ? 1 : 0) +
    (onlySale ? 1 : 0) +
    (fitsFilter ? 1 : 0) +
    (debouncedQ ? 1 : 0);

  const filterPanelContent = (
    <div className="space-y-6 text-start">
      {activePet && (
        <div className="rounded-[16px] bg-peach/65 p-3">
          <Chip
            selected={
              pet === activePet.species &&
              (!activePet.recommendedSize || size === activePet.recommendedSize)
            }
            onClick={() => {
              startTransition(() => {
                if (!lockedPet) setPet(activePet.species);
                if (activePet.recommendedSize) setSize(activePet.recommendedSize);
                if (!lockedCategory) setCategory("clothing");
              });
            }}
          >
            {t("shopForPet", { name: activePet.name })}
          </Chip>
        </div>
      )}

      {/* Pet Type */}
      {!lockedPet && visiblePetKeys.length > 0 && (
        <div>
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            {t("filterPet")}
          </p>
          <div className="flex flex-wrap gap-2">
            {visiblePetKeys.map((key) => (
              <Chip
                key={key}
                selected={pet === key}
                onClick={() =>
                  startTransition(() => setPet((prev) => (prev === key ? undefined : key)))
                }
              >
                {tNav(`pets.${key}`)}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {/* Category */}
      {!lockedCategory && visibleCategoryKeys.length > 0 && (
        <div>
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            {t("filterCategory")}
          </p>
          <div className="flex flex-wrap gap-2">
            {visibleCategoryKeys.map((key) => (
              <Chip
                key={key}
                selected={category === key}
                onClick={() =>
                  startTransition(() => setCategory((prev) => (prev === key ? undefined : key)))
                }
              >
                {tNav(`categories.${key}`)}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {/* Size */}
      <div>
        <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
          {t("filterSize")}
        </p>
        <div className="flex flex-wrap gap-2">
          {SIZES.map((s) => (
            <Chip
              key={s}
              selected={size === s}
              onClick={() => startTransition(() => setSize((prev) => (prev === s ? undefined : s)))}
            >
              {s}
            </Chip>
          ))}
        </div>
      </div>

      {/* Price Slider */}
      <div>
        <Slider
          id="catalog-max-price"
          label={t("filterMaxPrice")}
          valueDisplay={formatKWD(maxPrice, locale)}
          min={1}
          max={sliderMaxPrice}
          step={0.5}
          value={maxPrice}
          onChange={(e) => {
            const val = Number(e.target.value);
            startTransition(() => setMaxPrice(val));
          }}
        />
      </div>

      {/* Color Swatches */}
      {initialResult.availableColors.length > 0 && (
        <div>
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            {t("filterColor")}
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            {initialResult.availableColors.map((c) => {
              const colorLabel = localizeColorName(c.name, locale);
              return (
                <Swatch
                  key={c.hex}
                  colorHex={c.hex}
                  label={
                    locale === "ar"
                      ? `تصفية حسب اللون: ${colorLabel}`
                      : `Filter by color: ${colorLabel}`
                  }
                  selected={color === c.hex}
                  onClick={() =>
                    startTransition(() => setColor((prev) => (prev === c.hex ? undefined : c.hex)))
                  }
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Highlights */}
      <div>
        <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
          {t("filterHighlights")}
        </p>
        <div className="flex flex-wrap gap-2">
          <Chip selected={onlyNew} onClick={() => startTransition(() => setOnlyNew((v) => !v))}>
            {t("filterNew")}
          </Chip>
          <Chip
            selected={onlyBestSeller}
            onClick={() => startTransition(() => setOnlyBestSeller((v) => !v))}
          >
            {t("filterBestSellers")}
          </Chip>
          <Chip selected={onlySale} onClick={() => startTransition(() => setOnlySale((v) => !v))}>
            {t("filterSale")}
          </Chip>
        </div>
      </div>

      {activeFilterCount > 0 && (
        <Button variant="ghost" size="sm" onClick={handleClearFilters} className="w-full">
          <X className="h-4 w-4" aria-hidden="true" />
          <span>{t("clearFilters")}</span>
        </Button>
      )}
    </div>
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {(showSizeFinderStrip || fitsFilter) && (
        <div
          data-testid="shop-size-finder-strip"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-chocolate/10 bg-peach/55 px-4 py-3 shadow-paw-soft"
        >
          <div className="flex items-center gap-2.5 text-start">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-berry shadow-sm">
              <Ruler className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-sm font-bold text-chocolate">
                {tSize("finderTitle")}
              </p>
              <p className="text-xs text-chocolate-soft">{tSize("finderSubtitle")}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {fitsFilter && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-chocolate/15 bg-white px-3 py-1.5 text-xs font-bold text-chocolate">
                <span>{t("fitsFilterLabel", { value: fitsFilter })}</span>
                <button
                  type="button"
                  onClick={() => setFitsFilter(undefined)}
                  aria-label={t("clearFilters")}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full hover:bg-peach/60"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSizeFinderOpen(true)}
              data-testid="shop-open-size-finder"
            >
              <Ruler className="h-4 w-4" aria-hidden="true" />
              <span>{tSize("finderTitle")}</span>
            </Button>
          </div>
        </div>
      )}

      {/* Header Banner */}
      <div className="rounded-[24px] bg-white p-6 shadow-paw-soft sm:p-8 text-start">
        {!hideHeader && (
          <>
            <h1 className="font-display text-3xl font-bold text-chocolate sm:text-4xl">{title}</h1>
            <p className="mt-2 max-w-2xl text-sm text-chocolate-soft sm:text-base">{subtitle}</p>
          </>
        )}

        {/* Search + Sort Bar */}
        <div className={hideHeader ? "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" : "mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"}>
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-chocolate-soft"
              aria-hidden="true"
            />
            <input
              type="search"
              autoFocus={focusSearch}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              className="w-full rounded-full border border-chocolate/15 bg-cream py-2.5 ps-10 pe-4 text-sm text-chocolate placeholder:text-chocolate-soft/70 focus:border-espresso focus:outline-none focus-visible:ring-2 focus-visible:ring-berry/30 text-start"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="secondary"
              size="sm"
              className="lg:hidden"
              onClick={() => setMobileFiltersOpen(true)}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>
                {t("filtersButton")}
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </span>
            </Button>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-chocolate-soft">
              <span>{t("sortLabel")}</span>
              <select
                value={sort}
                onChange={(e) => {
                  const nextSort = e.target.value as CatalogSort;
                  startTransition(() => setSort(nextSort));
                }}
                className="rounded-full border border-chocolate/15 bg-cream px-4 py-2 text-sm font-semibold text-chocolate focus:border-blush-deep focus:outline-none"
              >
                <option value="featured">{t("sortFeatured")}</option>
                <option value="newest">{t("sortNewest")}</option>
                <option value="price_asc">{t("sortPriceAsc")}</option>
                <option value="price_desc">{t("sortPriceDesc")}</option>
                <option value="best_sellers">{t("sortBestSellers")}</option>
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:col-span-3 lg:block">
          <div className="sticky top-24 rounded-[24px] border border-chocolate/10 bg-white p-5 shadow-paw-soft">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-chocolate">
                {t("filtersButton")}
              </h2>
              <span className="text-xs font-semibold text-chocolate-soft">
                {t("resultsCount", { count: totalCount })}
              </span>
            </div>
            {filterPanelContent}
          </div>
        </aside>

        {/* Product Grid */}
        <section className="lg:col-span-9">
          <div className="mb-4 flex items-center justify-between lg:hidden">
            <span className="text-xs font-semibold text-chocolate-soft">
              {t("resultsCount", { count: totalCount })}
            </span>
          </div>

          {fetchError && (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between gap-3 rounded-[18px] border border-danger/25 bg-danger/5 px-4 py-3 text-sm font-semibold text-danger"
            >
              <span>{fetchError}</span>
              <Button variant="ghost" size="sm" onClick={handleClearFilters}>
                {t("clearFilters")}
              </Button>
            </div>
          )}

          {loading || isFilterPending ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-[370px]" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <EmptyState
              title={t("emptyTitle")}
              description={t("emptyBody")}
              action={
                <Button variant="primary" onClick={handleClearFilters}>
                  {t("clearFilters")}
                </Button>
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {products.map((product, idx) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    locale={locale}
                    loading={prioritizeFirstCards && idx < 2 ? "eager" : undefined}
                    fetchPriority={prioritizeFirstCards && idx === 0 ? "high" : undefined}
                  />
                ))}
              </div>

              {hasMore && (
                <div className="mt-8 flex justify-center">
                  <Button
                    variant="secondary"
                    size="lg"
                    loading={loadingMore}
                    onClick={handleLoadMore}
                  >
                    {t("loadMore")}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Mobile BottomSheet Filters */}
      <BottomSheet
        open={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        title={t("filtersButton")}
        closeLabel={tCommon("close")}
      >
        {filterPanelContent}
        <div className="mt-6">
          <Button
            variant="primary"
            className="w-full"
            onClick={() => setMobileFiltersOpen(false)}
          >
            {t("applyFilters", { count: totalCount })}
          </Button>
        </div>
      </BottomSheet>

      <Drawer
        open={sizeFinderOpen}
        onClose={() => setSizeFinderOpen(false)}
        title={tSize("finderTitle")}
        closeLabel={tCommon("close")}
        side="end"
        isRtl={isArabic}
      >
        <PetSizeFinder
          locale={locale}
          breeds={breeds}
          bedClearanceCm={bedClearanceCm}
          onClose={() => setSizeFinderOpen(false)}
        />
      </Drawer>
    </main>
  );
}
