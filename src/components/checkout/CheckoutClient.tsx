"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  CheckCircle2,
  CreditCard,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Tag,
  Truck,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { STORE_CONFIG, type AppLocale, type DeliveryOptionType } from "@/lib/config";
import { cn } from "@/lib/cn";
import { formatKWD, normalizeKuwaitPhoneInput } from "@/lib/format/currency";
import { isValidKuwaitPhone, isValidPaciNumber, KUWAIT_GOVERNORATES } from "@/lib/kuwait";
import {
  calculateOrderTotals,
  calculateSubscriptionUnitPrice,
  roundKwd,
  validateExpressEligibility,
} from "@/lib/pricing";
import { DEFAULT_STORE_SETTINGS } from "@/lib/settings-defaults";
import { buildCartWhatsAppUrl } from "@/lib/whatsapp";
import { useShopStore } from "@/store/shop";
import type { PaymentMethod, StoreSettingsBundle } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select, Textarea } from "@/components/ui/FormFields";
import { useToast } from "@/components/ui/Toast";

interface CheckoutPrefill {
  email?: string;
  availableCreditKwd?: number;
}

const emptySubscribe = () => () => {};

function useCanMakeApplePay(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => {
      const win = window as Window & {
        ApplePaySession?: { canMakePayments?: () => boolean };
      };
      return Boolean(win.ApplePaySession?.canMakePayments?.());
    },
    () => false,
  );
}

export function CheckoutClient({
  locale,
  onlinePaymentsAvailable = true,
  storeSettings = DEFAULT_STORE_SETTINGS,
  isSignedIn = false,
  prefill,
}: {
  locale: AppLocale | string;
  onlinePaymentsAvailable?: boolean;
  storeSettings?: StoreSettingsBundle;
  isSignedIn?: boolean;
  prefill?: CheckoutPrefill;
}) {
  const t = useTranslations("checkout");
  const tCart = useTranslations("cart");
  const tPdp = useTranslations("pdp");
  const router = useRouter();
  const { toast } = useToast();

  const cart = useShopStore((s) => s.cart);
  const appliedCoupon = useShopStore((s) => s.appliedCoupon);
  const deliveryPreference = useShopStore((s) => s.deliveryPreference);
  const setAppliedCoupon = useShopStore((s) => s.setAppliedCoupon);
  const clearCart = useShopStore((s) => s.clearCart);
  const applePaySupported = useCanMakeApplePay();

  const [couponInput, setCouponInput] = useState(appliedCoupon?.code ?? "");
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const otpCardRef = useRef<HTMLDivElement>(null);

  const isArabic = locale === "ar";
  const availableCredit = prefill?.availableCreditKwd ?? 0;

  // Step 1: Contact
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState(prefill?.email ?? "");

  // Step 2: Kuwait Address
  const [governorateId, setGovernorateId] = useState(KUWAIT_GOVERNORATES[0]!.id);
  const selectedGov =
    KUWAIT_GOVERNORATES.find((g) => g.id === governorateId) ?? KUWAIT_GOVERNORATES[0]!;
  const [areaId, setAreaId] = useState(selectedGov.areas[0]!.id);
  const [block, setBlock] = useState("");
  const [street, setStreet] = useState("");
  const [avenue, setAvenue] = useState("");
  const [houseBuilding, setHouseBuilding] = useState("");
  const [floorFlat, setFloorFlat] = useState("");
  const [paciNumber, setPaciNumber] = useState("");
  const [mapLat, setMapLat] = useState<number | null>(null);
  const [mapLng, setMapLng] = useState<number | null>(null);
  const [mapLinkNote, setMapLinkNote] = useState("");

  // Step 3: Delivery (preselects express only if storeSettings + cart + hours permit)
  const initialExpressCheck = validateExpressEligibility({
    expressSettings: storeSettings.express,
    allItemsExpressEligible:
      cart.length > 0 && cart.every((i) => Boolean(i.expressEligible)),
    area: selectedGov.areas[0]!.name_en,
  });
  const [deliveryType, setDeliveryType] = useState<DeliveryOptionType>(() =>
    deliveryPreference === "express" && initialExpressCheck.eligible
      ? "express"
      : "standard",
  );
  const [scheduledDate, setScheduledDate] = useState(() => {
    const tomorrow = new Date(Date.now() + 86_400_000);
    return tomorrow.toISOString().slice(0, 10);
  });
  const [scheduledSlot, setScheduledSlot] = useState<string>(STORE_CONFIG.scheduledTimeSlots[0]);

  // Step 4: Payment & Credit
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    onlinePaymentsAvailable ? "knet" : "cod",
  );
  const [useStoreCredit, setUseStoreCredit] = useState(false);

  // Optional first-time COD OTP state
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [otpChallengeToken, setOtpChallengeToken] = useState("");
  const [otpVerifiedToken, setOtpVerifiedToken] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpDevHint, setOtpDevHint] = useState<string | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);

  // Step 5: Review & Terms
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!otpModalOpen) return;
    otpCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById("cod-otp-code")?.focus();
  }, [otpModalOpen]);

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;

    setValidatingCoupon(true);
    try {
      const subtotalAfterBundle = Math.max(
        0,
        pricing.subtotalKwd - pricing.bundleDiscountKwd,
      );
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, subtotalKwd: subtotalAfterBundle }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        error?: string;
        coupon?: {
          code: string;
          type: "percent" | "fixed";
          value: number;
          minOrderKwd?: number;
          stackable?: boolean;
          maxDiscountKwd?: number | null;
        };
      };
      if (!res.ok || !data.valid || !data.coupon) {
        toast(data.error ?? tCart("couponInvalid"), "error");
        return;
      }
      setAppliedCoupon(data.coupon);
      setCouponInput(data.coupon.code);
      toast(tCart("couponActive", { code: data.coupon.code }));
    } catch {
      toast(tCart("couponInvalid"), "error");
    } finally {
      setValidatingCoupon(false);
    }
  };

  const selectedArea =
    selectedGov.areas.find((a) => a.id === areaId) ?? selectedGov.areas[0]!;
  const selectedAreaNameEn = selectedArea.name_en;

  const [kuwaitNowHHMM] = useState(() => {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kuwait",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date());
    } catch {
      return "12:00";
    }
  });

  const expressCheck = validateExpressEligibility({
    expressSettings: storeSettings.express,
    allItemsExpressEligible:
      cart.length > 0 && cart.every((i) => Boolean(i.expressEligible)),
    area: selectedAreaNameEn,
    kuwaitNowHHMM,
  });

  const pricing = calculateOrderTotals({
    lines: cart.map((item) => ({
      productId: item.productId,
      unitPriceKwd: item.unitPriceKwd,
      quantity: item.quantity,
      bundleWith: item.bundleWith,
      bundleDiscountPercent: item.bundleDiscountPercent,
      purchaseType: item.purchaseType,
      intervalWeeks: item.intervalWeeks,
      isSubscribable: item.isSubscribable,
      subscriptionDiscountPercent: item.subscriptionDiscountPercent,
      expressEligible: item.expressEligible,
      rewardPointsOverride: item.rewardPointsOverride,
    })),
    deliveryType,
    paymentMethod,
    coupon: appliedCoupon,
    creditRequestedKwd: useStoreCredit ? availableCredit : 0,
    availableCreditKwd: availableCredit,
    isSignedIn,
    deliverySettings: storeSettings.delivery,
    expressSettings: storeSettings.express,
    rewardsSettings: storeSettings.rewards,
    subscriptionSettings: storeSettings.subscription,
    area: selectedAreaNameEn,
    kuwaitNowHHMM,
  });

  const handleGovernorateChange = (newGovId: string) => {
    setGovernorateId(newGovId);
    const gov = KUWAIT_GOVERNORATES.find((g) => g.id === newGovId);
    if (gov?.areas[0]) {
      setAreaId(gov.areas[0].id);
    }
  };

  const handleCaptureLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast(t("locationUnavailable"), "warning");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMapLat(Number(pos.coords.latitude.toFixed(6)));
        setMapLng(Number(pos.coords.longitude.toFixed(6)));
        toast(t("locationCaptured"));
      },
      () => {
        toast(t("locationUnavailable"), "warning");
      },
    );
  };

  const submitOrder = async (verifiedOtpToken?: string) => {
    const lineItems = cart
      .filter((i) => Boolean(i.variantId))
      .map((i) => ({
        variant_id: i.variantId!,
        qty: i.quantity,
        purchase_type: i.purchaseType ?? "one_time",
        interval_weeks: i.purchaseType === "subscription" ? i.intervalWeeks : undefined,
      }));

    if (lineItems.length === 0) {
      setErrorMsg(t("variantRequiredError"));
      return;
    }

    setSubmitting(true);
    try {
      const govName = selectedGov.name_en;
      const areaName = selectedArea.name_en;
      const deliverySlotValue =
        deliveryType === "scheduled" ? `${scheduledDate} ${scheduledSlot}` : null;
      const cleanPhone = normalizeKuwaitPhoneInput(phone);

      const orderRes = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: lineItems,
          customer_name: customerName.trim(),
          phone: cleanPhone,
          email: email.trim(),
          governorate: govName,
          area: areaName,
          block: block.trim(),
          street: street.trim(),
          avenue: avenue.trim(),
          house_building: houseBuilding.trim(),
          floor_flat: floorFlat.trim(),
          paci_number: paciNumber.trim(),
          map_lat: mapLat,
          map_lng: mapLng,
          delivery_type: deliveryType,
          delivery_slot: deliverySlotValue ?? undefined,
          express_requested: deliveryType === "express",
          payment_method: paymentMethod,
          coupon_code: appliedCoupon?.code ?? null,
          credit_used_kwd: pricing.creditUsedKwd,
          cod_otp_token: verifiedOtpToken || otpVerifiedToken || undefined,
          notes: mapLinkNote.trim() || undefined,
          locale: isArabic ? "ar" : "en",
        }),
      });

      const orderData = (await orderRes.json()) as {
        order?: {
          order_number: string;
          total_kwd: number;
          public_token?: string | null;
          express_fallback_reason?: string | null;
        };
        error?: string;
        code?: string;
      };

      if (!orderRes.ok || !orderData.order) {
        if (orderData.code === "cod_otp_required") {
          await requestCodOtp(cleanPhone);
          return;
        }
        setErrorMsg(orderData.error ?? t("submitFailed"));
        toast(orderData.error ?? t("submitFailed"), "error");
        return;
      }

      const orderNumber = orderData.order.order_number;
      const publicToken = orderData.order.public_token ?? cleanPhone;
      if (orderData.order.express_fallback_reason) {
        toast(
          tPdp("expressInvalidFallback", {
            reason: orderData.order.express_fallback_reason,
          }),
          "info",
        );
      }

      if (paymentMethod === "cod") {
        clearCart();
        router.push(
          `/orders/${encodeURIComponent(orderNumber)}?token=${encodeURIComponent(publicToken)}`,
        );
        return;
      }

      if (paymentMethod === "whatsapp") {
        const waUrl = buildCartWhatsAppUrl(locale, {
          items: cart.map((i) => ({
            nameEn: i.nameEn,
            nameAr: i.nameAr,
            size: i.size,
            colorName: i.colorName,
            quantity: i.quantity,
            unitPriceKwd: i.unitPriceKwd,
          })),
          pricing,
          couponCode: appliedCoupon?.code ?? null,
          orderNumber,
          areaLabel: `${isArabic ? selectedGov.name_ar : selectedGov.name_en} - ${
            isArabic ? selectedArea.name_ar : selectedArea.name_en
          }`,
        });
        clearCart();
        window.open(waUrl, "_blank", "noopener,noreferrer");
        router.push(
          `/orders/${encodeURIComponent(orderNumber)}?token=${encodeURIComponent(publicToken)}`,
        );
        return;
      }

      // Online Gateway (knet | apple_pay | card)
      const chargeRes = await fetch("/api/payments/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderNumber,
          token: publicToken,
          phone: cleanPhone,
          paymentMethod,
          locale: isArabic ? "ar" : "en",
        }),
      });

      const chargeData = (await chargeRes.json()) as {
        redirectUrl?: string;
        error?: string;
      };

      if (!chargeRes.ok || !chargeData.redirectUrl) {
        setErrorMsg(chargeData.error ?? t("gatewayFailed"));
        return;
      }

      window.location.assign(chargeData.redirectUrl);
    } catch {
      setErrorMsg(t("submitFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const requestCodOtp = async (cleanPhone: string) => {
    setOtpBusy(true);
    try {
      const sendRes = await fetch("/api/cod/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          phone: cleanPhone,
          locale: isArabic ? "ar" : "en",
        }),
      });
      const sendData = (await sendRes.json()) as {
        sent?: boolean;
        challengeToken?: string;
        devHintCode?: string;
        error?: string;
      };
      if (!sendRes.ok || !sendData.challengeToken) {
        setErrorMsg(sendData.error ?? t("submitFailed"));
        return;
      }
      setOtpChallengeToken(sendData.challengeToken);
      setOtpDevHint(sendData.devHintCode ?? null);
      setOtpModalOpen(true);
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyCodOtp = async () => {
    const cleanPhone = normalizeKuwaitPhoneInput(phone);
    setOtpBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/cod/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          phone: cleanPhone,
          challengeToken: otpChallengeToken,
          code: otpCode.trim(),
        }),
      });
      const data = (await res.json()) as {
        verified?: boolean;
        verifiedToken?: string;
        error?: string;
      };
      if (!res.ok || !data.verified || !data.verifiedToken) {
        setErrorMsg(data.error ?? t("codOtpInvalid"));
        return;
      }
      setOtpVerifiedToken(data.verifiedToken);
      setOtpModalOpen(false);
      await submitOrder(data.verifiedToken);
    } finally {
      setOtpBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (cart.length === 0) {
      setErrorMsg(t("emptyCartError"));
      return;
    }
    if (!customerName.trim() || !isValidKuwaitPhone(phone)) {
      setErrorMsg(t("phoneError"));
      return;
    }
    if (!block.trim() || !street.trim() || !houseBuilding.trim()) {
      setErrorMsg(t("addressError"));
      return;
    }
    if (!isValidPaciNumber(paciNumber)) {
      setErrorMsg(t("paciError"));
      return;
    }
    if (!termsAccepted) {
      setErrorMsg(t("termsError"));
      return;
    }

    const cleanPhone = normalizeKuwaitPhoneInput(phone);
    if (
      paymentMethod === "cod" &&
      STORE_CONFIG.codOtpEnabled &&
      pricing.totalKwd >= STORE_CONFIG.codOtpThresholdKwd &&
      !otpVerifiedToken
    ) {
      setSubmitting(true);
      try {
        const checkRes = await fetch("/api/cod/otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "check",
            phone: cleanPhone,
            totalKwd: pricing.totalKwd,
          }),
        });
        const checkData = (await checkRes.json()) as { otpRequired?: boolean };
        if (checkData.otpRequired) {
          await requestCodOtp(cleanPhone);
          return;
        }
      } finally {
        setSubmitting(false);
      }
    }

    await submitOrder();
  };

  if (cart.length === 0) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12">
        <EmptyState
          title={tCart("emptyTitle")}
          description={tCart("emptyBody")}
          action={
            <Link
              href="/shop"
              className="inline-flex h-11 items-center justify-center rounded-full bg-chocolate px-6 text-sm font-bold text-cream"
            >
              {tCart("browseShop")}
            </Link>
          }
        />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 text-start">
        <h1 className="font-display text-3xl font-bold text-chocolate sm:text-4xl">
          {t("pageTitle")}
        </h1>
        <p className="mt-1 text-sm text-chocolate-soft">{t("pageSubtitle")}</p>
      </div>

      {/* Step Breadcrumb Bar */}
      <ol className="mb-8 flex gap-2 overflow-x-auto no-scrollbar rounded-[20px] border border-chocolate/10 bg-white p-2.5 text-center text-xs font-bold text-chocolate shadow-paw-soft sm:grid sm:grid-cols-5 sm:p-3">
        {[
          { label: t("stepContact"), href: "#step-contact" },
          { label: t("stepAddress"), href: "#step-address" },
          { label: t("stepDelivery"), href: "#step-delivery" },
          { label: t("stepPayment"), href: "#step-payment" },
          { label: t("stepReview"), href: "#step-review" },
        ].map((step, idx) => (
          <li key={step.href} className="shrink-0 sm:shrink">
            <a
              href={step.href}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-[14px] px-3 py-1.5 transition-colors hover:bg-peach/60 sm:flex-col sm:gap-1"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-peach text-[11px] font-bold text-berry">
                {idx + 1}
              </span>
              <span className="whitespace-nowrap">{step.label}</span>
            </a>
          </li>
        ))}
      </ol>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Left: Steps 1-4 */}
        <div className="space-y-6 text-start lg:col-span-7">
          {/* 1. Contact */}
          <section
            id="step-contact"
            className="scroll-mt-24 space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft"
          >
            <h2 className="font-display text-xl font-bold text-chocolate">
              1. {t("stepContact")}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                id="chk-name"
                required
                label={t("nameLabel")}
                placeholder={t("namePlaceholder")}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />

              <div className="flex flex-col gap-1.5">
                <label htmlFor="chk-phone" className="text-sm font-semibold text-chocolate">
                  {t("phoneLabel")}
                </label>
                <div dir="ltr" className="flex items-center overflow-hidden rounded-[14px] border border-chocolate/15 bg-white focus-within:border-blush-deep">
                  <span className="bg-peach px-3.5 py-3 text-sm font-bold text-chocolate">
                    +965
                  </span>
                  <input
                    id="chk-phone"
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={8}
                    placeholder="55123456"
                    value={phone}
                    onChange={(e) => setPhone(normalizeKuwaitPhoneInput(e.target.value))}
                    className="w-full px-3 py-3 text-sm text-chocolate focus:outline-none"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <Input
                  id="chk-email"
                  type="email"
                  label={t("emailLabel")}
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>
            {(paymentMethod === "knet" || paymentMethod === "apple_pay" || paymentMethod === "card") && (
              <p className="text-xs text-chocolate-soft">{t("orderHoldNote")}</p>
            )}
          </section>

          {/* 2. Kuwait Address */}
          <section
            id="step-address"
            className="scroll-mt-24 space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-chocolate">
                2. {t("stepAddress")}
              </h2>
              <Button variant="ghost" size="sm" onClick={handleCaptureLocation}>
                <MapPin className="h-4 w-4 text-berry" aria-hidden="true" />
                <span>{mapLat ? t("locationReady") : t("sharePinButton")}</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                id="chk-gov"
                label={t("governorateLabel")}
                value={governorateId}
                onChange={(e) => handleGovernorateChange(e.target.value)}
              >
                {KUWAIT_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {isArabic ? g.name_ar : g.name_en}
                  </option>
                ))}
              </Select>

              <Select
                id="chk-area"
                label={t("areaLabel")}
                value={areaId}
                onChange={(e) => setAreaId(e.target.value)}
              >
                {selectedGov.areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {isArabic ? a.name_ar : a.name_en}
                  </option>
                ))}
              </Select>

              <Input
                id="chk-block"
                required
                label={t("blockLabel")}
                placeholder="4"
                value={block}
                onChange={(e) => setBlock(e.target.value)}
              />
              <Input
                id="chk-street"
                required
                label={t("streetLabel")}
                placeholder="12"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
              />
              <Input
                id="chk-avenue"
                label={t("avenueLabel")}
                placeholder="3"
                value={avenue}
                onChange={(e) => setAvenue(e.target.value)}
              />
              <Input
                id="chk-house"
                required
                label={t("houseLabel")}
                placeholder="18"
                value={houseBuilding}
                onChange={(e) => setHouseBuilding(e.target.value)}
              />
              <Input
                id="chk-floor"
                label={t("floorLabel")}
                placeholder="Floor 2 / Apt 5"
                value={floorFlat}
                onChange={(e) => setFloorFlat(e.target.value)}
              />
              <Input
                id="chk-paci"
                inputMode="numeric"
                maxLength={8}
                label={t("paciLabel")}
                placeholder="12345678"
                value={paciNumber}
                onChange={(e) => setPaciNumber(e.target.value.replace(/\D/g, "").slice(0, 8))}
              />
              <div className="sm:col-span-2">
                <Textarea
                  id="chk-notes"
                  label={t("notesLabel")}
                  placeholder={t("notesPlaceholder")}
                  value={mapLinkNote}
                  onChange={(e) => setMapLinkNote(e.target.value)}
                />
              </div>
            </div>
            {(paymentMethod === "knet" || paymentMethod === "apple_pay" || paymentMethod === "card") && (
              <p className="text-xs text-chocolate-soft">{t("orderHoldNote")}</p>
            )}

            {otpModalOpen && paymentMethod === "cod" && (
              <div className="space-y-3 rounded-[16px] border border-blush-deep/30 bg-peach/45 p-4 text-start">
                <p className="text-sm font-bold text-chocolate">{t("codOtpTitle")}</p>
                <p className="text-xs text-chocolate-soft">
                  {t("codOtpBody", {
                    threshold: formatKWD(STORE_CONFIG.codOtpThresholdKwd, locale),
                  })}
                </p>
                {otpDevHint && (
                  <p className="rounded-[10px] bg-white/80 px-3 py-1.5 font-mono text-xs font-bold text-chocolate">
                    {t("codOtpDevCode", { code: otpDevHint })}
                  </p>
                )}
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[160px] flex-1">
                    <Input
                      id="cod-otp-code"
                      dir="ltr"
                      maxLength={6}
                      inputMode="numeric"
                      label={t("codOtpCodeLabel")}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replaceAll(/\D/g, ""))}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    loading={otpBusy}
                    onClick={() => void handleVerifyCodOtp()}
                  >
                    {t("codOtpVerify")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={otpBusy}
                    onClick={() => void requestCodOtp(normalizeKuwaitPhoneInput(phone))}
                  >
                    {t("codOtpResend")}
                  </Button>
                </div>
              </div>
            )}
          </section>

          {/* 3. Delivery */}
          <section
            id="step-delivery"
            className="scroll-mt-24 space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft"
          >
            <h2 className="font-display text-xl font-bold text-chocolate">
              3. {t("stepDelivery")}
            </h2>
            <div className="space-y-2.5">
              {deliveryPreference === "express" && !expressCheck.eligible && (
                <p
                  data-testid="express-fallback-notice"
                  className="rounded-[14px] border border-warning/40 bg-peach/65 px-3.5 py-2.5 text-xs font-semibold text-espresso"
                >
                  {tPdp("expressInvalidFallback", {
                    reason: expressCheck.reason ?? "unavailable",
                  })}
                </p>
              )}
              {(
                [
                  {
                    id: "standard" as const,
                    title: t("deliveryStandard"),
                    desc: t("deliveryStandardDesc", {
                      amount: formatKWD(storeSettings.delivery.free_threshold_kwd, locale),
                    }),
                    fee:
                      pricing.netMerchandiseKwd >= storeSettings.delivery.free_threshold_kwd
                        ? tCart("free")
                        : formatKWD(storeSettings.delivery.standard_fee_kwd, locale),
                    disabled: false,
                  },
                  ...(storeSettings.express.enabled
                    ? [
                        {
                          id: "express" as const,
                          title: t("deliveryExpress"),
                          desc: t("deliveryExpressDesc", {
                            hour: storeSettings.express.cutoff_time.split(":")[0] || "17",
                          }),
                          fee: formatKWD(storeSettings.express.fee_kwd, locale),
                          disabled: !expressCheck.eligible,
                        },
                      ]
                    : []),
                  {
                    id: "scheduled" as const,
                    title: t("deliveryScheduled"),
                    desc: t("deliveryScheduledDesc"),
                    fee:
                      pricing.netMerchandiseKwd >= storeSettings.delivery.free_threshold_kwd
                        ? tCart("free")
                        : formatKWD(storeSettings.delivery.standard_fee_kwd, locale),
                    disabled: false,
                  },
                ]
              ).map((opt) => (
                <label
                  key={opt.id}
                  className={cn(
                    "flex items-start justify-between gap-3 rounded-[18px] border p-4 transition-colors",
                    opt.disabled ? "cursor-not-allowed opacity-55" : "cursor-pointer",
                    deliveryType === opt.id
                      ? "border-chocolate bg-peach/65"
                      : "border-chocolate/12 bg-cream/60 hover:bg-peach/30",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="delivery_type"
                      disabled={opt.disabled}
                      checked={deliveryType === opt.id}
                      onChange={() => setDeliveryType(opt.id)}
                      className="mt-1 h-4 w-4 accent-chocolate"
                    />
                    <div>
                      <p className="font-display text-sm font-bold text-chocolate">
                        {opt.title}
                      </p>
                      <p className="text-xs text-chocolate-soft">{opt.desc}</p>
                    </div>
                  </div>
                  <span dir="ltr" className="shrink-0 text-xs font-bold text-chocolate">
                    {opt.fee}
                  </span>
                </label>
              ))}
            </div>

            {deliveryType === "scheduled" && (
              <div className="grid grid-cols-1 gap-3 rounded-[18px] bg-peach/45 p-4 sm:grid-cols-2">
                <Input
                  id="chk-sched-date"
                  type="date"
                  label={t("scheduleDateLabel")}
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                />
                <Select
                  id="chk-sched-slot"
                  label={t("scheduleSlotLabel")}
                  value={scheduledSlot}
                  onChange={(e) => setScheduledSlot(e.target.value)}
                >
                  {STORE_CONFIG.scheduledTimeSlots.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {(paymentMethod === "knet" || paymentMethod === "apple_pay" || paymentMethod === "card") && (
              <p className="text-xs text-chocolate-soft">{t("orderHoldNote")}</p>
            )}
          </section>

          {/* 4. Payment */}
          <section
            id="step-payment"
            className="scroll-mt-24 space-y-4 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft"
          >
            <h2 className="font-display text-xl font-bold text-chocolate">
              4. {t("stepPayment")}
            </h2>

            {availableCredit > 0 && (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[16px] border border-blush/50 bg-peach/50 px-4 py-3 text-sm font-bold text-chocolate">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={useStoreCredit}
                    onChange={(e) => setUseStoreCredit(e.target.checked)}
                    className="h-4 w-4 accent-chocolate"
                  />
                  <span>{t("useStoreCredit")}</span>
                </span>
                <span>{formatKWD(availableCredit, locale)}</span>
              </label>
            )}

            {!onlinePaymentsAvailable && (
              <p className="rounded-[14px] bg-peach/70 px-4 py-3 text-xs font-semibold text-chocolate">
                {t("onlinePaymentsUnavailable")}
              </p>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(
                [
                  ...(onlinePaymentsAvailable
                    ? ([
                        { id: "knet" as const, label: t("payKnet"), badge: "Kuwait" },
                        ...(applePaySupported
                          ? [{ id: "apple_pay" as const, label: t("payApplePay"), badge: "Express" }]
                          : []),
                        { id: "card" as const, label: t("payCard"), badge: "Visa / MC" },
                      ] as const)
                    : []),
                  { id: "cod" as const, label: t("payCod"), badge: "Door" },
                  { id: "whatsapp" as const, label: t("payWhatsApp"), badge: "Chat" },
                ] as const
              ).map((pm) => (
                <label
                  key={pm.id}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-2 rounded-[16px] border p-3.5 text-sm font-bold transition-colors",
                    paymentMethod === pm.id
                      ? "border-chocolate bg-peach/70 text-chocolate"
                      : "border-chocolate/12 bg-cream/60 text-chocolate hover:bg-peach/30",
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="payment_method"
                      checked={paymentMethod === pm.id}
                      onChange={() => setPaymentMethod(pm.id)}
                      className="h-4 w-4 accent-chocolate"
                    />
                    {pm.id === "knet" ? (
                      <Image
                        src="/brand/knet-logo.svg"
                        alt={pm.label}
                        width={54}
                        height={19}
                        className="h-5 w-auto rounded-[4px]"
                      />
                    ) : pm.id === "apple_pay" ? (
                      <Image
                        src="/brand/apple-pay-logo.svg"
                        alt={pm.label}
                        width={54}
                        height={19}
                        className="h-5 w-auto rounded-[4px]"
                      />
                    ) : (
                      <CreditCard className="h-4 w-4 text-berry" aria-hidden="true" />
                    )}
                    <span>{pm.label}</span>
                  </span>
                  <Badge variant="neutral">{pm.badge}</Badge>
                </label>
              ))}
            </div>
            {(paymentMethod === "knet" || paymentMethod === "apple_pay" || paymentMethod === "card") && (
              <p className="text-xs text-chocolate-soft">{t("orderHoldNote")}</p>
            )}

            {otpModalOpen && paymentMethod === "cod" && (
              <div
                ref={otpCardRef}
                role="region"
                aria-label={t("codOtpTitle")}
                className="space-y-3 rounded-[16px] border border-berry/30 bg-peach/45 p-4 text-start"
              >
                <p className="text-sm font-bold text-chocolate">{t("codOtpTitle")}</p>
                <p className="text-xs text-chocolate-soft">
                  {t("codOtpBody", {
                    threshold: formatKWD(STORE_CONFIG.codOtpThresholdKwd, locale),
                  })}
                </p>
                {otpDevHint && (
                  <p className="rounded-[10px] bg-white/80 px-3 py-1.5 font-mono text-xs font-bold text-chocolate">
                    {t("codOtpDevCode", { code: otpDevHint })}
                  </p>
                )}
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[160px] flex-1">
                    <Input
                      id="cod-otp-code"
                      dir="ltr"
                      maxLength={6}
                      inputMode="numeric"
                      label={t("codOtpCodeLabel")}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replaceAll(/\D/g, ""))}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    loading={otpBusy}
                    onClick={() => void handleVerifyCodOtp()}
                  >
                    {t("codOtpVerify")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={otpBusy}
                    onClick={() => void requestCodOtp(normalizeKuwaitPhoneInput(phone))}
                  >
                    {t("codOtpResend")}
                  </Button>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right: Step 5 Review & Place Order */}
        <aside id="step-review" className="scroll-mt-24 lg:sticky lg:top-24 lg:col-span-5">
          <div className="space-y-5 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-card text-start">
            <h2 className="font-display text-xl font-bold text-chocolate">
              5. {t("stepReview")}
            </h2>

            <div className="max-h-64 divide-y divide-chocolate/8 overflow-y-auto">
              {cart.map((item) => {
                const name = isArabic ? item.nameAr : item.nameEn;
                const isSub =
                  item.purchaseType === "subscription" &&
                  Boolean(item.isSubscribable) &&
                  storeSettings.subscription.enabled &&
                  isSignedIn;
                const subPrice = calculateSubscriptionUnitPrice(
                  item.unitPriceKwd,
                  item.subscriptionDiscountPercent,
                  storeSettings.subscription.default_discount_percent,
                );
                const lineUnit = isSub ? subPrice.unitPriceKwd : item.unitPriceKwd;
                const lineKey = `${item.productId}-${item.variantId ?? "base"}-${item.purchaseType ?? "one_time"}-${item.intervalWeeks ?? 0}`;
                return (
                  <div
                    key={lineKey}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs sm:text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-chocolate">{name}</p>
                      <p className="text-xs text-chocolate-soft">
                        {[item.size, item.colorName].filter(Boolean).join(" · ")} × {item.quantity}
                      </p>
                    </div>
                    <span dir="ltr" className="font-bold text-chocolate">
                      {formatKWD(lineUnit * item.quantity, locale)}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Inline Promo / VIP Code inside Checkout */}
            <div className="rounded-[16px] border border-chocolate/10 bg-cream/60 p-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Tag
                    className="pointer-events-none absolute top-1/2 start-3 h-3.5 w-3.5 -translate-y-1/2 text-chocolate-soft"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder={tCart("couponPlaceholder")}
                    aria-label={tCart("couponPlaceholder")}
                    className="w-full rounded-full border border-chocolate/15 bg-white py-2 ps-8 pe-3 text-xs font-bold uppercase text-chocolate focus:border-espresso focus:outline-none focus-visible:ring-2 focus-visible:ring-berry/30"
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={validatingCoupon}
                  onClick={() => void handleApplyCoupon()}
                >
                  {tCart("applyCoupon")}
                </Button>
              </div>
              {appliedCoupon && (
                <div className="mt-2 flex items-center justify-between gap-2 text-xs font-bold text-success">
                  <span>{tCart("couponActive", { code: appliedCoupon.code })}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponInput("");
                    }}
                    className="inline-flex items-center gap-1 text-chocolate-soft hover:text-danger cursor-pointer"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                    <span>{tCart("removeCoupon")}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-chocolate/10 pt-3 text-sm">
              <div className="flex justify-between text-chocolate-soft">
                <span>{tCart("subtotal")}</span>
                <span dir="ltr">{formatKWD(pricing.subtotalKwd, locale)}</span>
              </div>
              {pricing.bundleDiscountKwd > 0 && (
                <div className="flex justify-between font-semibold text-berry">
                  <span>{tCart("bundleSavings")}</span>
                  <span dir="ltr">-{formatKWD(pricing.bundleDiscountKwd, locale)}</span>
                </div>
              )}
              {pricing.couponDiscountKwd > 0 && (
                <div className="flex justify-between font-semibold text-success">
                  <span>
                    {tCart("couponSavings")} ({appliedCoupon?.code})
                  </span>
                  <span dir="ltr">-{formatKWD(pricing.couponDiscountKwd, locale)}</span>
                </div>
              )}
              <div className="flex justify-between text-chocolate-soft">
                <span className="inline-flex items-center gap-1">
                  <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tCart("deliveryEstimate")}</span>
                </span>
                <span dir={pricing.deliveryFeeKwd === 0 ? undefined : "ltr"}>
                  {pricing.deliveryFeeKwd === 0
                    ? tCart("free")
                    : formatKWD(pricing.deliveryFeeKwd, locale)}
                </span>
              </div>
              {pricing.creditUsedKwd > 0 && (
                <div className="flex justify-between font-semibold text-success">
                  <span>{t("creditApplied")}</span>
                  <span dir="ltr">-{formatKWD(pricing.creditUsedKwd, locale)}</span>
                </div>
              )}
              {(() => {
                const rawTotal = Math.max(
                  0,
                  roundKwd(
                    pricing.netMerchandiseKwd + pricing.deliveryFeeKwd - pricing.creditUsedKwd,
                  ),
                );
                const codRoundingAdj = roundKwd(pricing.totalKwd - rawTotal);
                if (codRoundingAdj === 0) return null;
                return (
                  <div className="flex justify-between text-xs text-chocolate-soft">
                    <span>{t("codRoundingAdjustment")}</span>
                    <span dir="ltr">
                      {codRoundingAdj > 0 ? "+" : ""}
                      {formatKWD(codRoundingAdj, locale)}
                    </span>
                  </div>
                );
              })()}
              <div className="flex justify-between border-t border-chocolate/10 pt-2.5 font-display text-xl font-bold text-chocolate">
                <span>{tCart("total")}</span>
                <span dir="ltr">{formatKWD(pricing.totalKwd, locale)}</span>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-chocolate-soft leading-relaxed">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-chocolate"
              />
              <span>
                {t("termsPrefix")}{" "}
                <Link
                  href="/terms"
                  target="_blank"
                  className="font-semibold text-chocolate underline hover:text-berry"
                >
                  {t("termsLinkText")}
                </Link>
                ,{" "}
                <Link
                  href="/returns"
                  target="_blank"
                  className="font-semibold text-chocolate underline hover:text-berry"
                >
                  {t("returnsLinkText")}
                </Link>{" "}
                {t("termsAnd")}{" "}
                <Link
                  href="/privacy"
                  target="_blank"
                  className="font-semibold text-chocolate underline hover:text-berry"
                >
                  {t("privacyLinkText")}
                </Link>
                .
              </span>
            </label>

            {errorMsg && (
              <p className="rounded-[12px] bg-danger/10 px-3.5 py-2.5 text-xs font-semibold text-danger">
                {errorMsg}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              disabled={submitting}
              className="w-full"
            >
              {paymentMethod === "whatsapp" ? (
                <MessageCircle className="h-4.5 w-4.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4.5 w-4.5" aria-hidden="true" />
              )}
              <span>{t("placeOrderButton")}</span>
            </Button>

            <p className="flex items-center justify-center gap-1.5 text-[11px] text-chocolate-soft">
              <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" />
              <span>{t("secureNote")}</span>
            </p>
          </div>
        </aside>
      </form>
    </main>
  );
}
