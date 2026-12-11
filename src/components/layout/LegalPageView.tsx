import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getLegalMarkdown, type LegalDocKey } from "@/lib/legal";
import { renderSafeMarkdown } from "@/lib/markdown";

export async function LegalPageView({
  docKey,
  locale,
}: {
  docKey: LegalDocKey;
  locale: string;
}) {
  const [markdown, tNav] = await Promise.all([
    getLegalMarkdown(docKey, locale),
    getTranslations("nav"),
  ]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-5 text-start">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-blush-deep hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          <span>{tNav("home")}</span>
        </Link>
      </div>

      <article className="rounded-[28px] border border-chocolate/10 bg-white p-6 shadow-paw-card sm:p-10 text-start">
        {renderSafeMarkdown(markdown)}
      </article>
    </main>
  );
}
