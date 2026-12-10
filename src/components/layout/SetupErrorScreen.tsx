import { AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";
import type { EnvValidationResult } from "@/lib/env";

export function SetupErrorScreen({ envResult }: { envResult: EnvValidationResult }) {
  const t = useTranslations("setupError");

  return (
    <main className="flex min-h-[75vh] items-center justify-center px-4 py-12">
      <div className="w-full max-w-xl rounded-[24px] border border-chocolate/15 bg-white p-8 shadow-paw-elevated text-start">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-peach text-blush-deep">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold text-chocolate">{t("title")}</h1>
        <p className="mt-2 text-sm leading-relaxed text-chocolate-soft">{t("subtitle")}</p>

        <div className="mt-6 rounded-[16px] bg-peach/65 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-chocolate">
            {t("missingLabel")}
          </p>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm text-danger">
            {envResult.issues.map((issue) => (
              <li key={issue.variable} className="font-mono text-xs">
                • {issue.variable}: {issue.message}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6">
          <h2 className="font-display text-base font-bold text-chocolate">{t("stepsTitle")}</h2>
          <ol className="mt-2 list-decimal space-y-1.5 ps-5 text-sm text-chocolate-soft">
            <li>{t("step1")}</li>
            <li>{t("step2")}</li>
            <li>{t("step3")}</li>
          </ol>
        </div>
      </div>
    </main>
  );
}
