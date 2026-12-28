import { BookOpen, Clock, ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export function CareCornerTeaser() {
  const t = useTranslations("home");

  const articles = [
    {
      id: "measure",
      slug: "how-to-measure-your-pet",
      title: t("careArticle1Title"),
      excerpt: t("careArticle1Excerpt"),
      time: t("careArticle1Time"),
    },
    {
      id: "winter",
      slug: "kuwait-winter-knitwear-guide",
      title: t("careArticle2Title"),
      excerpt: t("careArticle2Excerpt"),
      time: t("careArticle2Time"),
    },
    {
      id: "wash",
      href: "/care-corner",
      title: t("careArticle3Title"),
      excerpt: t("careArticle3Excerpt"),
      time: t("careArticle3Time"),
    },
  ];

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="text-start">
          <h2 className="font-display text-2xl font-bold text-chocolate sm:text-3xl">
            {t("careTitle")}
          </h2>
          <p className="mt-1.5 text-sm text-chocolate-soft sm:text-base">{t("careSubtitle")}</p>
        </div>

        <Link
          href="/care-corner"
          className="inline-flex items-center gap-1.5 self-start rounded-full bg-peach px-4 py-2 text-sm font-bold text-chocolate transition-colors hover:bg-blush/50 sm:self-auto"
        >
          <span>{t("careCta")}</span>
          <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </Link>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-3">
        {articles.map((article) => (
          <Link
            key={article.id}
            href={"href" in article && article.href ? article.href : `/care-corner/${article.slug}`}
            className="group flex flex-col rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft transition-all duration-200 hover:-translate-y-0.5 hover:shadow-paw-card text-start focus-visible:outline-2 focus-visible:outline-berry"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-berry">
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <span>{t("careTitle")}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-chocolate-soft">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{article.time}</span>
              </span>
            </div>

            <h3 className="mt-3 font-display text-lg font-bold leading-snug text-chocolate transition-colors group-hover:text-berry">
              {article.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-chocolate-soft">{article.excerpt}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
