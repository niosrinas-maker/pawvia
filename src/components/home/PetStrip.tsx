import { Dog, Cat, Bird, Rabbit, ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { PetType } from "@/types/db";

const PET_CARDS = [
  { key: "dog", slug: "dogs", icon: Dog },
  { key: "cat", slug: "cats", icon: Cat },
  { key: "bird", slug: "birds", icon: Bird },
  { key: "small_pet", slug: "small-pets", icon: Rabbit },
] as const;

export function PetStrip({ counts }: { counts?: Partial<Record<PetType, number>> }) {
  const t = useTranslations("home");
  const tNav = useTranslations("nav");

  const visiblePets = counts
    ? PET_CARDS.filter(({ key }) => (counts[key] ?? 0) > 0)
    : PET_CARDS;

  if (visiblePets.length === 0) {
    return null;
  }

  return (
    <section className="bg-peach/45 py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-start">
          <h2 className="font-display text-2xl font-bold text-chocolate sm:text-3xl">
            {t("petsTitle")}
          </h2>
          <p className="mt-1.5 text-sm text-chocolate-soft sm:text-base">{t("petsSubtitle")}</p>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {visiblePets.map(({ key, slug, icon: Icon }) => (
            <Link
              key={key}
              href={`/pets/${slug}`}
              className="group flex items-center justify-between gap-4 rounded-[24px] border border-chocolate/10 bg-white p-5 shadow-paw-soft transition-all hover:-translate-y-0.5 hover:shadow-paw-card"
            >
              <div className="flex items-center gap-3.5 text-start">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-peach text-blush-deep">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold text-chocolate">
                    {tNav(`pets.${key}`)}
                  </h3>
                  <p className="mt-0.5 text-xs text-chocolate-soft">
                    {tNav(`petsDesc.${key}`)}
                  </p>
                </div>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-chocolate-soft transition-transform group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
