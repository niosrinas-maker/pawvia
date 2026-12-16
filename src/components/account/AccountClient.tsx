"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Award,
  Check,
  Copy,
  Gift,
  LogOut,
  Mail,
  MessageCircle,
  Package,
  PawPrint,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { BRAND_NAME_AR, STORE_CONFIG, type AppLocale } from "@/lib/config";
import { formatKWD } from "@/lib/format/currency";
import { DEFAULT_STORE_SETTINGS } from "@/lib/settings-defaults";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { useShopStore } from "@/store/shop";
import type {
  OrderRow,
  OrderStatus,
  PetProfileRow,
  StoreSettingsBundle,
  SubscriptionRow,
} from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormFields";
import { SegmentedControl } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";

interface AccountClientProps {
  locale: AppLocale | string;
  user: { id: string; email: string } | null;
  orders: OrderRow[];
  pets: PetProfileRow[];
  referralCode: string | null;
  creditBalanceKwd: number;
  rewardBalancePoints?: number;
  subscriptions?: SubscriptionRow[];
  storeSettings?: StoreSettingsBundle;
}

const TIMELINE_STEPS: OrderStatus[] = [
  "pending",
  "packed",
  "out_for_delivery",
  "delivered",
];

export function AccountClient({
  locale,
  user,
  orders,
  pets,
  referralCode,
  creditBalanceKwd,
  rewardBalancePoints = 0,
  subscriptions = [],
  storeSettings = DEFAULT_STORE_SETTINGS,
}: AccountClientProps) {
  const t = useTranslations("account");
  const router = useRouter();
  const { toast } = useToast();
  const setActivePet = useShopStore((s) => s.setActivePet);

  const [authMode, setAuthMode] = useState<"login" | "signup" | "magic">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [subBusyId, setSubBusyId] = useState<string | null>(null);

  useEffect(() => {
    const primary = pets[0];
    if (primary) {
      setActivePet({
        name: primary.name,
        species: primary.species,
        recommendedSize: primary.recommended_size,
      });
    }
  }, [pets, setActivePet]);

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);

    try {
      const action =
        authMode === "magic" ? "magic_link" : authMode === "signup" ? "signup" : "login";
      const res = await fetch("/api/account/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          email,
          password: authMode === "magic" ? undefined : password,
          locale: locale === "ar" ? "ar" : "en",
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        magicLinkSent?: boolean;
        requiresEmailConfirm?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setAuthError(data.error ?? t("authError"));
        return;
      }

      if (data.magicLinkSent || data.requiresEmailConfirm) {
        toast(t("checkEmailNotice"));
        return;
      }

      router.refresh();
    } catch {
      setAuthError(t("authError"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/account/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
      if (!res.ok) {
        toast(t("authError"), "error");
        return;
      }
      setActivePet(null);
      router.refresh();
    } catch {
      toast(t("authError"), "error");
    }
  };

  if (!user) {
    return (
      <main className="mx-auto max-w-md px-4 py-12">
        <div className="rounded-[24px] border border-chocolate/10 bg-white p-7 shadow-paw-elevated text-start">
          <h1 className="font-display text-2xl font-bold text-chocolate">{t("signInTitle")}</h1>
          <p className="mt-1 text-sm text-chocolate-soft">{t("signInSubtitle")}</p>

          <div className="mt-5">
            <SegmentedControl
              value={authMode}
              onChange={(v) => setAuthMode(v as "login" | "signup" | "magic")}
              options={[
                { id: "login", label: t("tabLogin") },
                { id: "signup", label: t("tabSignup") },
                { id: "magic", label: t("tabMagic") },
              ]}
            />
          </div>

          <form onSubmit={handleAuth} className="mt-5 space-y-4">
            <Input
              id="acc-email"
              type="email"
              required
              label={t("emailLabel")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            {authMode !== "magic" && (
              <Input
                id="acc-password"
                type="password"
                required
                minLength={6}
                label={t("passwordLabel")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}

            {authError && (
              <p className="rounded-[12px] bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
                {authError}
              </p>
            )}

            <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
              {authMode === "magic" && <Mail className="h-4 w-4" aria-hidden="true" />}
              <span>
                {authMode === "login"
                  ? t("btnLogin")
                  : authMode === "signup"
                    ? t("btnSignup")
                    : t("btnMagic")}
              </span>
            </Button>
          </form>
        </div>
      </main>
    );
  }

  const siteUrl =
    typeof window !== "undefined"
      ? window.location.origin
      : process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const shareLink = referralCode ? `${siteUrl}/r/${referralCode}` : "";
  const waShareUrl = buildWhatsAppUrl(
    locale,
    locale === "ar"
      ? `تسوق من متجر ${BRAND_NAME_AR} لإكسسوارات وملابس الحيوانات الأليفة في الكويت عبر رابطي واكسب رصيد 1.000 د.ك بعد أول طلب: ${shareLink}`
      : `Shop Pawvia pet accessories & winter knitwear in Kuwait with my invite link and we both earn ${formatKWD(
          STORE_CONFIG.referralRewardKwd,
          "en",
        )} store credit after your first delivered order: ${shareLink}`,
  );

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 text-start">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
        <div>
          <h1 className="font-display text-2xl font-bold text-chocolate sm:text-3xl">
            {t("welcomeTitle")}
          </h1>
          <p className="text-sm text-chocolate-soft">{user.email}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/account/pets"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-blush px-5 text-sm font-bold text-chocolate shadow-paw-soft"
          >
            <PawPrint className="h-4 w-4" aria-hidden="true" />
            <span>{t("myPetsButton")} ({pets.length})</span>
          </Link>
          <Button variant="ghost" size="sm" onClick={handleLogout}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{t("signOut")}</span>
          </Button>
        </div>
      </div>

      {/* Store Credit & Referral Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blush-deep">
            <Wallet className="h-4 w-4" aria-hidden="true" />
            <span>{t("creditTitle")}</span>
          </div>
          <p dir="ltr" className="mt-2 inline-block font-display text-3xl font-bold text-chocolate">
            {formatKWD(creditBalanceKwd, locale)}
          </p>
          <p className="mt-1 text-xs text-chocolate-soft">{t("creditSubtitle")}</p>
        </div>

        <div className="rounded-[24px] border border-blush/40 bg-peach/65 p-6 shadow-paw-soft">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blush-deep">
            <Gift className="h-4 w-4" aria-hidden="true" />
            <span>{t("referralTitle")}</span>
          </div>
          <p className="mt-1.5 text-sm text-chocolate">
            {t("referralDesc", {
              amount: formatKWD(STORE_CONFIG.referralRewardKwd, locale),
            })}
          </p>

          {referralCode && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <code className="rounded-full bg-white px-4 py-2 font-mono text-xs font-bold text-chocolate shadow-xs">
                {referralCode}
              </code>
              <Button
                variant="primary"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(shareLink);
                  setCopiedRef(true);
                  toast(t("copiedLink"));
                  setTimeout(() => setCopiedRef(false), 2000);
                }}
              >
                {copiedRef ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{t("copyInvite")}</span>
              </Button>
              <a
                href={waShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#25D366] px-4 text-xs font-bold text-[#0F2A1A]"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("shareWhatsApp")}</span>
              </a>
            </div>
          )}
        </div>
      </div>

      {/* Reward Points Card */}
      {(storeSettings.rewards.enabled || rewardBalancePoints > 0) && (
        <div
          data-testid="account-rewards-card"
          className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-gold/45 bg-white p-6 shadow-paw-soft"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blush-deep">
              <Award className="h-4 w-4" aria-hidden="true" />
              <span>{t("rewardsTitle")}</span>
            </div>
            <p className="font-display text-2xl font-bold text-espresso">
              {t("rewardsBalance", { points: rewardBalancePoints })}
            </p>
            <p className="text-xs text-chocolate-soft">
              {t("rewardsRateNote", {
                amount: formatKWD(storeSettings.rewards.kwd_per_100_points, locale),
              })}
            </p>
          </div>

          <Button
            variant="secondary"
            size="md"
            loading={redeeming}
            disabled={!storeSettings.rewards.enabled || rewardBalancePoints < 100}
            onClick={async () => {
              setRedeeming(true);
              try {
                const res = await fetch("/api/account/rewards-redeem", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ points: 100 }),
                });
                const json = (await res.json()) as {
                  result?: { redeemed_points?: number; credit_added_kwd?: number };
                  error?: string;
                };
                if (!res.ok) {
                  toast(json.error ?? "Could not redeem points.", "error");
                  return;
                }
                toast(
                  t("redeemSuccess", {
                    points: json.result?.redeemed_points ?? 100,
                    amount: formatKWD(Number(json.result?.credit_added_kwd ?? 1), locale),
                  }),
                );
                router.refresh();
              } finally {
                setRedeeming(false);
              }
            }}
          >
            <span>{t("redeem100")}</span>
          </Button>
        </div>
      )}

      {/* My Subscriptions */}
      {(storeSettings.subscription.enabled || subscriptions.length > 0) && (
        <section data-testid="account-subscriptions" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-espresso">
              <RefreshCw className="h-5 w-5 text-blush-deep" aria-hidden="true" />
              <span>{t("subscriptionsTitle")}</span>
            </h2>
            <p className="text-xs text-chocolate-soft">{t("subBillingNote")}</p>
          </div>

          {subscriptions.length === 0 ? (
            <div className="rounded-[24px] border border-espresso/10 bg-white p-6 text-center text-sm text-chocolate-soft shadow-paw-soft">
              {t("noSubscriptions")}
            </div>
          ) : (
            <div className="space-y-3">
              {subscriptions.map((sub) => {
                const firstItem = sub.items[0];
                const title = firstItem
                  ? locale === "ar"
                    ? firstItem.name_ar
                    : firstItem.name_en
                  : "Pawvia Subscription";
                const busy = subBusyId === sub.id;

                const runSubAction = async (
                  action: "pause" | "resume" | "skip" | "cancel",
                ) => {
                  setSubBusyId(sub.id);
                  try {
                    const res = await fetch("/api/account/subscriptions", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ id: sub.id, action }),
                    });
                    if (res.ok) {
                      toast(t("subUpdatedToast"));
                      router.refresh();
                    }
                  } finally {
                    setSubBusyId(null);
                  }
                };

                return (
                  <div
                    key={sub.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-espresso/10 bg-white p-5 shadow-paw-soft"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="font-display text-base font-bold text-espresso">
                          {title}
                        </p>
                        <Badge variant={sub.status === "cancelled" ? "sale" : "bestseller"}>
                          {sub.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-chocolate-soft">
                        {t("subEveryWeeks", { weeks: sub.interval_weeks })} ·{" "}
                        {sub.next_run_on
                          ? t("subNextRun", { date: sub.next_run_on })
                          : t("subNextPending")}
                      </p>
                    </div>

                    {sub.status !== "cancelled" && (
                      <div className="flex flex-wrap items-center gap-2">
                        {sub.status === "active" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            loading={busy}
                            onClick={() => void runSubAction("pause")}
                          >
                            {t("subPause")}
                          </Button>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={busy}
                            onClick={() => void runSubAction("resume")}
                          >
                            {t("subResume")}
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={busy}
                          onClick={() => void runSubAction("skip")}
                        >
                          {t("subSkip")}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={busy}
                          onClick={() => void runSubAction("cancel")}
                        >
                          {t("subCancel")}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Order History + Timeline */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-chocolate">
          <Package className="h-5 w-5 text-blush-deep" aria-hidden="true" />
          <span>{t("ordersTitle")}</span>
        </h2>

        {orders.length === 0 ? (
          <div className="rounded-[24px] border border-chocolate/10 bg-white p-8 text-center text-sm text-chocolate-soft shadow-paw-soft">
            {t("noOrdersYet")}
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const activeIdx = TIMELINE_STEPS.indexOf(order.status);
              return (
                <div
                  key={order.id}
                  className="space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <Link
                        href={`/orders/${encodeURIComponent(order.order_number)}?phone=${encodeURIComponent(order.phone)}`}
                        className="font-display text-lg font-bold text-chocolate hover:text-blush-deep"
                      >
                        {order.order_number}
                      </Link>
                      <p className="text-xs text-chocolate-soft">
                        {new Date(order.created_at).toLocaleDateString()} ·{" "}
                        <span dir="ltr">{formatKWD(order.total_kwd, locale)}</span>
                      </p>
                    </div>
                    <Badge variant={order.status === "cancelled" ? "sale" : "bestseller"}>
                      {order.status}
                    </Badge>
                  </div>

                  {order.status !== "cancelled" && (
                    <div className="grid grid-cols-4 gap-2 pt-1">
                      {TIMELINE_STEPS.map((step, idx) => {
                        const done = activeIdx >= idx;
                        return (
                          <div key={step} className="space-y-1.5">
                            <div
                              className={`h-2 rounded-full ${
                                done ? "bg-chocolate" : "bg-peach"
                              }`}
                            />
                            <p
                              className={`text-[11px] font-bold ${
                                done ? "text-chocolate" : "text-chocolate-soft/60"
                              }`}
                            >
                              {t(`status.${step}`)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
