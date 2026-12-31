"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import {
  ChevronDown,
  Heart,
  Menu,
  Search,
  ShoppingBag,
  User,
  X,
  Dog,
  Cat,
  Bird,
  Rabbit,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { categoryToUrlSlug, type AppLocale } from "@/lib/config";
import { cn } from "@/lib/cn";
import type { ActiveCatalogCounts } from "@/lib/supabase/counts";
import { useShopStore } from "@/store/shop";
import { Drawer } from "@/components/ui/Overlay";
import { PawviaWordmark } from "@/components/ui/PawviaWordmark";
import { LanguageSwitcher } from "@/components/layout/LanguageSwitcher";

const emptySubscribe = () => () => {};

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

const PET_ITEMS = [
  { key: "dog", slug: "dogs", icon: Dog },
  { key: "cat", slug: "cats", icon: Cat },
  { key: "bird", slug: "birds", icon: Bird },
  { key: "small_pet", slug: "small-pets", icon: Rabbit },
] as const;

const CATEGORY_KEYS = [
  "clothing",
  "collars_leashes",
  "toys",
  "bowls_feeders",
  "beds_grooming",
  "accessories",
] as const;

export function Header({
  locale,
  counts,
}: {
  locale: AppLocale | string;
  counts?: ActiveCatalogCounts;
}) {
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [desktopMenu, setDesktopMenu] = useState<"pet" | "category" | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const hydrated = useIsHydrated();

  const visiblePets = counts
    ? PET_ITEMS.filter(({ key }) => (counts.pets[key] ?? 0) > 0)
    : PET_ITEMS;
  const visibleCategories = counts
    ? CATEGORY_KEYS.filter((cat) => (counts.categories[cat] ?? 0) > 0)
    : CATEGORY_KEYS;

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
    setMobileOpen(false);
    setMobileSearchOpen(false);
  };

  const cartCount = useShopStore((s) => s.cart.reduce((sum, item) => sum + item.quantity, 0));
  const wishlistCount = useShopStore((s) => s.wishlistIds.length);
  const openCartDrawer = useShopStore((s) => s.openCartDrawer);
  const isRtl = locale === "ar";

  return (
    <header
      data-testid="store-header"
      className="sticky top-0 z-40 border-b border-chocolate/10 bg-cream/95 backdrop-blur-md"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-1.5 sm:gap-2.5 sm:px-5 sm:py-2.5 lg:gap-2.5 lg:px-6 xl:gap-3">
        {/* Start: Mobile menu + Wordmark */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label={tNav("openMenuAria")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-peach text-chocolate hover:bg-blush/50 lg:hidden cursor-pointer"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          <Link
            href="/"
            aria-label="Pawvia"
            className="inline-flex shrink-0 items-center focus-visible:rounded-xl"
          >
            <PawviaWordmark className="[&>svg]:h-7 sm:[&>svg]:h-8" />
          </Link>
        </div>

        {/* Center: Desktop Mega-Menu Triggers */}
        <nav
          aria-label="Main navigation"
          className="hidden shrink-0 items-center gap-0.5 lg:flex xl:gap-1"
          onMouseLeave={() => setDesktopMenu(null)}
        >
          {visiblePets.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onMouseEnter={() => setDesktopMenu("pet")}
                onClick={() => setDesktopMenu((prev) => (prev === "pet" ? null : "pet"))}
                aria-expanded={desktopMenu === "pet"}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-2 text-[13px] font-bold text-chocolate transition-colors xl:px-3 xl:text-sm cursor-pointer",
                  desktopMenu === "pet" ? "bg-peach" : "hover:bg-peach/70",
                )}
              >
                <span>{tNav("shopByPet")}</span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 shrink-0 transition-transform",
                    desktopMenu === "pet" && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </button>

              {desktopMenu === "pet" && (
                <div className="absolute top-full start-0 z-50 mt-2 w-[420px] rounded-[24px] border border-chocolate/10 bg-white p-4 shadow-paw-elevated">
                  <div className="grid grid-cols-2 gap-2.5">
                    {visiblePets.map(({ key, slug, icon: Icon }) => (
                      <Link
                        key={key}
                        href={`/pets/${slug}`}
                        onClick={() => setDesktopMenu(null)}
                        className="flex items-start gap-3 rounded-[16px] p-3 transition-colors hover:bg-peach/65"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-peach text-berry">
                          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                        </span>
                        <div className="text-start">
                          <p className="font-display text-sm font-bold text-chocolate">
                            {tNav(`pets.${key}`)}
                          </p>
                          <p className="mt-0.5 text-xs text-chocolate-soft">
                            {tNav(`petsDesc.${key}`)}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {visibleCategories.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onMouseEnter={() => setDesktopMenu("category")}
                onClick={() =>
                  setDesktopMenu((prev) => (prev === "category" ? null : "category"))
                }
                aria-expanded={desktopMenu === "category"}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-2 text-[13px] font-bold text-chocolate transition-colors xl:px-3 xl:text-sm cursor-pointer",
                  desktopMenu === "category" ? "bg-peach" : "hover:bg-peach/70",
                )}
              >
                <span>{tNav("shopByCategory")}</span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 shrink-0 transition-transform",
                    desktopMenu === "category" && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </button>

              {desktopMenu === "category" && (
                <div className="absolute top-full start-0 z-50 mt-2 w-[460px] rounded-[24px] border border-chocolate/10 bg-white p-4 shadow-paw-elevated">
                  <div className="grid grid-cols-2 gap-2">
                    {visibleCategories.map((cat) => (
                      <Link
                        key={cat}
                        href={`/shop/${categoryToUrlSlug(cat)}`}
                        onClick={() => setDesktopMenu(null)}
                        className="rounded-[14px] px-3.5 py-2.5 text-sm font-semibold text-chocolate transition-colors hover:bg-peach/70 text-start"
                      >
                        {tNav(`categories.${cat}`)}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <Link
            href="/shop"
            className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-2 text-[13px] font-bold text-chocolate transition-colors hover:bg-peach/70 xl:px-3 xl:text-sm"
          >
            {tNav("shopAll")}
          </Link>
          <Link
            href="/shop?sale=1"
            className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-2 text-[13px] font-bold text-berry transition-colors hover:bg-peach/70 xl:px-3 xl:text-sm"
          >
            {tNav("offers")}
          </Link>
          <Link
            href="/size-guide"
            className="hidden shrink-0 whitespace-nowrap rounded-full px-2.5 py-2 text-[13px] font-bold text-chocolate transition-colors hover:bg-peach/70 xl:inline-flex xl:px-3 xl:text-sm"
          >
            {tNav("sizeGuide")}
          </Link>
          <Link
            href="/care-corner"
            className="hidden shrink-0 whitespace-nowrap rounded-full px-2.5 py-2 text-[13px] font-bold text-chocolate transition-colors hover:bg-peach/70 2xl:inline-flex 2xl:px-3 2xl:text-sm"
          >
            {tNav("careCorner")}
          </Link>
        </nav>

        {/* Search Field (Desktop) */}
        <form
          onSubmit={handleSearchSubmit}
          className="hidden min-w-[180px] max-w-xs flex-1 md:block lg:min-w-[200px] xl:min-w-[220px]"
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-chocolate-soft"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={tNav("searchAria")}
              placeholder={tCommon("searchPlaceholder")}
              className="w-full min-w-0 rounded-full border border-chocolate/12 bg-white py-2 ps-9 pe-3 text-[13px] text-chocolate placeholder:text-chocolate-soft/70 focus:border-espresso focus:outline-none focus-visible:ring-2 focus-visible:ring-berry/30 text-start xl:text-sm"
            />
          </div>
        </form>

        {/* End: Mobile Search Toggle + Language + Wishlist + Cart + Account */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => setMobileSearchOpen((prev) => !prev)}
            aria-expanded={mobileSearchOpen}
            aria-label={tNav("searchAria")}
            data-testid="mobile-search-toggle"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-chocolate shadow-paw-soft transition-colors hover:bg-peach md:hidden cursor-pointer"
          >
            <Search className="h-4.5 w-4.5" aria-hidden="true" />
          </button>

          <div className="hidden sm:block">
            <LanguageSwitcher />
          </div>

          <Link
            href="/account"
            aria-label={tNav("wishlistAria")}
            className="relative flex h-11 w-11 items-center justify-center rounded-full bg-white text-chocolate shadow-paw-soft transition-colors hover:bg-peach"
          >
            <Heart className="h-4.5 w-4.5" aria-hidden="true" />
            {hydrated && wishlistCount > 0 && (
              <span className="absolute -top-1 -end-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-blush px-1 text-[11px] font-bold text-chocolate">
                {wishlistCount}
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={openCartDrawer}
            aria-label={tNav("cartAria")}
            className="relative flex h-11 w-11 items-center justify-center rounded-full bg-chocolate text-cream shadow-paw-soft transition-colors hover:bg-[#3a1d13] cursor-pointer"
          >
            <ShoppingBag className="h-4.5 w-4.5" aria-hidden="true" />
            {hydrated && cartCount > 0 && (
              <span className="absolute -top-1 -end-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-blush px-1 text-[11px] font-bold text-chocolate">
                {cartCount}
              </span>
            )}
          </button>

          <Link
            href="/account"
            aria-label={tNav("accountAria")}
            className="hidden h-11 w-11 items-center justify-center rounded-full bg-white text-chocolate shadow-paw-soft transition-colors hover:bg-peach sm:flex"
          >
            <User className="h-4.5 w-4.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Expandable Mobile Search Bar */}
      {mobileSearchOpen && (
        <form
          onSubmit={handleSearchSubmit}
          className="flex items-center gap-2 border-t border-chocolate/8 px-3 py-2 md:hidden"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-chocolate-soft"
              aria-hidden="true"
            />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setMobileSearchOpen(false);
              }}
              aria-label={tNav("searchAria")}
              placeholder={tCommon("searchPlaceholder")}
              className="w-full rounded-full border border-chocolate/12 bg-white py-2 ps-10 pe-4 text-sm text-chocolate placeholder:text-chocolate-soft/70 focus:border-espresso focus:outline-none focus-visible:ring-2 focus-visible:ring-berry/30 text-start"
            />
          </div>
          <button
            type="button"
            onClick={() => setMobileSearchOpen(false)}
            aria-label={tCommon("close")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-peach text-chocolate hover:bg-blush/50 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </form>
      )}

      {/* Mobile Navigation Drawer */}
      <Drawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title={tCommon("brandName")}
        closeLabel={tNav("closeMenuAria")}
        side="start"
        isRtl={isRtl}
      >
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between">
            <LanguageSwitcher />
            <Link
              href="/account"
              onClick={() => setMobileOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-full bg-peach px-3.5 py-1.5 text-xs font-bold text-chocolate"
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tNav("accountAria")}</span>
            </Link>
          </div>

          {visiblePets.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-chocolate-soft text-start">
                {tNav("shopByPet")}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {visiblePets.map(({ key, slug, icon: Icon }) => (
                  <Link
                    key={key}
                    href={`/pets/${slug}`}
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-2 rounded-[14px] bg-white px-3 py-2.5 text-sm font-semibold text-chocolate shadow-paw-soft"
                  >
                    <Icon className="h-4 w-4 text-berry" aria-hidden="true" />
                    <span>{tNav(`pets.${key}`)}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {visibleCategories.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-chocolate-soft text-start">
                {tNav("shopByCategory")}
              </p>
              <div className="flex flex-col gap-1.5">
                {visibleCategories.map((cat) => (
                  <Link
                    key={cat}
                    href={`/shop/${categoryToUrlSlug(cat)}`}
                    onClick={() => setMobileOpen(false)}
                    className="rounded-[14px] bg-white px-3.5 py-2.5 text-sm font-semibold text-chocolate shadow-paw-soft text-start"
                  >
                    {tNav(`categories.${cat}`)}
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-chocolate/10 pt-4">
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/shop?sale=1"
                onClick={() => setMobileOpen(false)}
                className="rounded-[14px] bg-peach/70 px-3 py-2.5 text-xs font-bold text-berry text-start"
              >
                {tNav("offers")}
              </Link>
              <Link
                href="/size-guide"
                onClick={() => setMobileOpen(false)}
                className="rounded-[14px] bg-white px-3 py-2.5 text-xs font-bold text-chocolate shadow-paw-soft text-start"
              >
                {tNav("sizeGuide")}
              </Link>
              <Link
                href="/care-corner"
                onClick={() => setMobileOpen(false)}
                className="rounded-[14px] bg-white px-3 py-2.5 text-xs font-bold text-chocolate shadow-paw-soft text-start"
              >
                {tNav("careCorner")}
              </Link>
              <Link
                href="/about"
                onClick={() => setMobileOpen(false)}
                className="rounded-[14px] bg-white px-3 py-2.5 text-xs font-bold text-chocolate shadow-paw-soft text-start"
              >
                {tNav("about")}
              </Link>
            </div>
          </div>
        </div>
      </Drawer>
    </header>
  );
}
