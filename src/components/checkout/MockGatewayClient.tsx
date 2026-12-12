"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ShieldCheck, XCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { formatKWD } from "@/lib/format/currency";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";

function MockGatewayInner() {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const router = useRouter();
  const sp = useSearchParams();

  const orderNumber = sp.get("order") ?? "";
  const token = sp.get("token") ?? "";
  const phone = sp.get("phone") ?? "";
  const amount = Number.parseFloat(sp.get("amount") ?? "0");
  const method = sp.get("method") ?? "knet";
  const gatewayRef = sp.get("ref") ?? `MOCK-${orderNumber || "SANDBOX"}`;

  const [processing, setProcessing] = useState(false);

  const simulateOutcome = async (outcome: "paid" | "failed") => {
    setProcessing(true);
    try {
      const res = await fetch("/api/payments/mock-complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderNumber,
          gatewayRef,
          amountKwd: Number.isFinite(amount) ? amount : 0,
          outcome,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        simulatedLocally?: boolean;
      };

      const simQuery = data.simulatedLocally ? `&sim=${outcome}` : "";
      router.push(
        `/checkout/result?order=${encodeURIComponent(orderNumber)}&token=${encodeURIComponent(
          token || phone,
        )}${simQuery}`,
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="rounded-[24px] border border-chocolate/15 bg-white p-8 text-center shadow-paw-elevated">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-peach text-blush-deep">
        <ShieldCheck className="h-7 w-7" aria-hidden="true" />
      </div>
      <h1 className="mt-4 font-display text-2xl font-bold text-chocolate">{t("mockTitle")}</h1>
      <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-chocolate-soft">
        {method.toUpperCase()} · {orderNumber}
      </p>

      <p className="mt-5 font-display text-3xl font-bold text-chocolate">
        {formatKWD(amount, locale)}
      </p>
      <p className="mt-2 text-xs text-chocolate-soft">{t("mockSubtitle")}</p>

      <div className="mt-7 flex flex-col gap-3">
        <Button
          variant="primary"
          size="lg"
          loading={processing}
          onClick={() => void simulateOutcome("paid")}
        >
          <CheckCircle2 className="h-4.5 w-4.5" aria-hidden="true" />
          <span>{t("mockApprove")}</span>
        </Button>

        <Button
          variant="secondary"
          size="lg"
          loading={processing}
          onClick={() => void simulateOutcome("failed")}
        >
          <XCircle className="h-4.5 w-4.5" aria-hidden="true" />
          <span>{t("mockDecline")}</span>
        </Button>
      </div>
    </div>
  );
}

export function MockGatewayClient() {
  return (
    <main className="mx-auto max-w-lg px-4 py-14">
      <Suspense fallback={<Skeleton className="h-80" />}>
        <MockGatewayInner />
      </Suspense>
    </main>
  );
}
