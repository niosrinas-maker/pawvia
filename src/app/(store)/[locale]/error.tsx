"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";

export default function StoreLocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("common");

  useEffect(() => {
    void fetch("/api/monitoring/error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: error.name,
        message: error.message,
        digest: error.digest,
        route: typeof window !== "undefined" ? window.location.pathname : "store",
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <main className="mx-auto max-w-lg px-4 py-16 text-center">
      <div className="rounded-[24px] border border-chocolate/15 bg-white p-8 shadow-paw-card">
        <h1 className="font-display text-2xl font-bold text-chocolate">{t("errorTitle")}</h1>
        <p className="mt-2 text-sm text-chocolate-soft">{t("errorBody")}</p>
        <div className="mt-6 flex justify-center">
          <Button variant="primary" size="lg" onClick={() => reset()}>
            {t("retry")}
          </Button>
        </div>
      </div>
    </main>
  );
}
