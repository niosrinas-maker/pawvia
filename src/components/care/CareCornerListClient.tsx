"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { ArrowRight, BookOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/lib/config";
import type { CareArticleRow } from "@/types/db";
import { Chip } from "@/components/ui/Chip";

export function CareCornerListClient({
  articles,
  locale,
}: {
  articles: CareArticleRow[];
  locale: AppLocale | string;
}) {
  const t = useTranslations("care");
  const isArabic = locale === "ar";
  const [selectedTag, setSelectedTag] = useState<string>("all");

  const allTags = useMemo(
    () => Array.from(new Set(articles.flatMap((a) => a.tags ?? []))),
    [articles],
  );

  const filtered = useMemo(
    () =>
      selectedTag === "all"
        ? articles
        : articles.filter((a) => (a.tags ?? []).includes(selectedTag)),
    [articles, selectedTag],
  );

  return (
    <div className="space-y-8 text-start">
      <div className="flex flex-wrap gap-2">
        <Chip selected={selectedTag === "all"} onClick={() => setSelectedTag("all")}>
          {t("allTopics")}
        </Chip>
        {allTags.map((tag) => (
          <Chip
            key={tag}
            selected={selectedTag === tag}
            onClick={() => setSelectedTag(tag)}
          >
            #{tag}
          </Chip>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {filtered.map((art) => {
          const title = isArabic ? art.title_ar : art.title_en;
          const excerpt = isArabic ? art.excerpt_ar : art.excerpt_en;
          return (
            <Link
              key={art.id}
              href={`/care-corner/${art.slug}`}
              className="group flex flex-col overflow-hidden rounded-[24px] border border-chocolate/10 bg-white shadow-paw-soft transition-transform hover:-translate-y-1"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-peach">
                {art.cover_url ? (
                  <Image
                    src={art.cover_url}
                    alt={title}
                    fill
                    sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-blush-deep">
                    <BookOpen className="h-10 w-10" aria-hidden="true" />
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col p-5">
                <div className="flex flex-wrap gap-1.5">
                  {(art.tags ?? []).slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-peach px-2.5 py-0.5 text-[11px] font-bold text-chocolate"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
                <h2 className="mt-3 font-display text-lg font-bold text-chocolate group-hover:text-blush-deep">
                  {title}
                </h2>
                <p className="mt-2 line-clamp-3 text-sm text-chocolate-soft">{excerpt}</p>

                <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-blush-deep">
                  <span>{t("readMore")}</span>
                  <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
