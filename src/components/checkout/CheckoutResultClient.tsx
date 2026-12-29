"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useShopStore } from "@/store/shop";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";

type OrderPollPhase = "polling" | "paid" | "failed" | "expired";

interface StatusPayload {
  order_number?: string;
  status?: string;
  payment_status?: string;
  payment_method?: string;
  expires_at?: string | null;
}

function CheckoutResultInner() {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const sp = useSearchParams();
  const clearCart = useShopStore((s) => s.clearCart);

  const orderNumber = sp.get("order") ?? "";
  const token = sp.get("token") ?? sp.get("phone") ?? "";
  const devSim =
    process.env.NODE_ENV !== "production" ? sp.get("sim") : null;

  const [phase, setPhase] = useState<OrderPollPhase>(() =>
    orderNumber ? "polling" : "failed",
  );
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!orderNumber) {
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    const poll = async () => {
      attempts += 1;
      try {
        const res = await fetch(
          `/api/orders/status?order=${encodeURIComponent(orderNumber)}&token=${encodeURIComponent(
            token,
          )}`,
          { cache: "no-store" },
        );

        if (cancelled) return;

        if (res.ok) {
          const data = (await res.json()) as StatusPayload;
          if (data.payment_status === "paid") {
            setPhase("paid");
            clearCart();
            return;
          }
          if (data.status === "cancelled") {
            setPhase("expired");
            return;
          }
          if (data.payment_status === "failed") {
            setPhase("failed");
            return;
          }
        } else if (devSim === "paid" || devSim === "failed") {
          setPhase(devSim);
          if (devSim === "paid") clearCart();
          return;
        } else if (res.status === 404 && attempts >= 3) {
          setPhase("failed");
          return;
        }
      } catch {
        // Keep polling up to limit
      }

      if (attempts >= 12) {
        if (devSim === "paid" || devSim === "failed") {
          setPhase(devSim);
          if (devSim === "paid") clearCart();
        } else {
          setPhase("failed");
        }
        return;
      }

      timer = setTimeout(() => void poll(), 1800);
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [orderNumber, token, devSim, clearCart]);

  const handleRetryPayment = async () => {
    if (!orderNumber) return;
    setRetrying(true);
    try {
      const res = await fetch("/api/payments/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderNumber,
          token,
          paymentMethod: "knet",
          locale,
        }),
      });
      const data = (await res.json()) as { redirectUrl?: string };
      if (data.redirectUrl) {
        window.location.assign(data.redirectUrl);
      }
    } finally {
      setRetrying(false);
    }
  };

  if (phase === "polling") {
    return (
      <div className="rounded-[24px] border border-chocolate/15 bg-white p-8 text-center shadow-paw-elevated">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-peach text-blush-deep">
          <Clock className="h-7 w-7 animate-pulse" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold text-chocolate">
          {t("resultPendingTitle")}
        </h1>
        <p className="mt-2 text-sm text-chocolate-soft">
          {t("resultPendingBody", { orderNumber })}
        </p>
      </div>
    );
  }

  const isSuccess = phase === "paid";
  const isExpired = phase === "expired";

  return (
    <div className="rounded-[24px] border border-chocolate/15 bg-white p-8 text-center shadow-paw-elevated">
      <div
        className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
          isSuccess ? "bg-success/15 text-success-text" : "bg-danger/10 text-danger"
        }`}
      >
        {isSuccess ? (
          <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
        ) : (
          <AlertTriangle className="h-7 w-7" aria-hidden="true" />
        )}
      </div>

      <h1 className="mt-4 font-display text-2xl font-bold text-chocolate">
        {isSuccess
          ? t("resultSuccessTitle")
          : isExpired
            ? t("resultExpiredTitle")
            : t("resultFailedTitle")}
      </h1>
      <p className="mt-2 text-sm text-chocolate-soft">
        {isSuccess
          ? t("resultSuccessBody", { orderNumber })
          : isExpired
            ? t("resultExpiredBody", { orderNumber })
            : t("resultFailedBody", { orderNumber })}
      </p>

      <div className="mt-7 flex flex-col gap-3">
        {isSuccess ? (
          <Link
            href={`/orders/${encodeURIComponent(orderNumber)}?token=${encodeURIComponent(token)}`}
            className="inline-flex h-12 items-center justify-center rounded-full bg-chocolate px-6 text-sm font-bold text-cream"
          >
            {t("viewConfirmation")}
          </Link>
        ) : (
          <>
            {!isExpired && (
              <Button variant="primary" size="lg" loading={retrying} onClick={handleRetryPayment}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>{t("retryPayment")}</span>
              </Button>
            )}
            <Link
              href="/checkout"
              className="inline-flex h-11 items-center justify-center rounded-full bg-peach px-6 text-sm font-bold text-chocolate"
            >
              {t("backToCheckout")}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export function CheckoutResultClient() {
  return (
    <main className="mx-auto max-w-lg px-4 py-14">
      <Suspense fallback={<Skeleton className="h-80" />}>
        <CheckoutResultInner />
      </Suspense>
    </main>
  );
}
