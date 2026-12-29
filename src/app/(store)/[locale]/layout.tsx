import type { CSSProperties, ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { Cairo, Fredoka, Nunito, Pacifico, Tajawal } from "next/font/google";
import { routing } from "@/i18n/routing";
import { BRAND_NAME_AR, STORE_CONFIG } from "@/lib/config";
import { validatePublicEnv } from "@/lib/env";
import { isLivePaymentConfigured } from "@/lib/payments";
import { getSiteUrl } from "@/lib/seo";
import { getActiveBanner } from "@/lib/supabase/banners";
import { getActiveCatalogCounts } from "@/lib/supabase/counts";
import { getStoreSettings } from "@/lib/supabase/settings";
import { AnnouncementBar } from "@/components/layout/AnnouncementBar";
import { IntroCurtain, IntroHeadScript } from "@/components/layout/IntroCurtain";
import { IntroController } from "@/components/layout/IntroController";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { WhatsAppFloat } from "@/components/layout/WhatsAppFloat";
import { DevHealthBadge } from "@/components/layout/DevHealthBadge";
import { SetupErrorScreen } from "@/components/layout/SetupErrorScreen";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { ToastViewport } from "@/components/ui/Toast";
import "@/app/globals.css";

const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-fredoka",
  display: "swap",
});

const nunito = Nunito({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-nunito",
  display: "swap",
});

const pacifico = Pacifico({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-pacifico",
  display: "swap",
});

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["600", "700", "800"],
  variable: "--font-cairo",
  display: "swap",
});

const tajawal = Tajawal({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700"],
  variable: "--font-tajawal",
  display: "swap",
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isArabic = locale === "ar";
  const siteUrl = getSiteUrl();
  const siteName = isArabic ? BRAND_NAME_AR : STORE_CONFIG.brandName;
  const defaultTitle = isArabic
    ? `${BRAND_NAME_AR} الكويت | حيوانات أليفة سعيدة ♥ وأنتم أسعد`
    : "Pawvia Kuwait | Happy Pets ♥ Happier You";
  const defaultDescription = isArabic
    ? `متجر ${BRAND_NAME_AR} لإكسسوارات وملابس الحيوانات الأليفة في الكويت.`
    : "Pawvia boutique pet accessories, winter knitwear & more, delivered across Kuwait.";

  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: defaultTitle,
      template: isArabic ? `%s | ${BRAND_NAME_AR}` : "%s | Pawvia",
    },
    description: defaultDescription,
    openGraph: {
      type: "website",
      siteName,
      locale: isArabic ? "ar_AR" : "en_US",
      alternateLocale: [isArabic ? "en_US" : "ar_AR"],
      title: defaultTitle,
      description: defaultDescription,
      url: `/${locale}`,
    },
    twitter: {
      card: "summary_large_image",
      title: defaultTitle,
      description: defaultDescription,
    },
    alternates: {
      canonical: `/${locale}`,
      languages: {
        en: "/en",
        ar: "/ar",
        "x-default": "/en",
      },
    },
  };
}

export default async function StoreLocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const [messages, announcementBanner, counts, storeSettings] = await Promise.all([
    getMessages(),
    getActiveBanner("announcement"),
    getActiveCatalogCounts(),
    getStoreSettings(),
  ]);
  const isArabic = locale === "ar";
  const envCheck = validatePublicEnv();
  const livePaymentsEnabled = isLivePaymentConfigured();
  const enableVercelTelemetry =
    process.env.VERCEL === "1" || process.env.NEXT_PUBLIC_ENABLE_VERCEL_INSIGHTS === "true";

  const fontClasses = isArabic
    ? `${cairo.variable} ${tajawal.variable} ${pacifico.variable}`
    : `${fredoka.variable} ${nunito.variable} ${pacifico.variable}`;

  const localeFontVars = {
    "--font-locale-display": isArabic ? "var(--font-cairo)" : "var(--font-fredoka)",
    "--font-locale-body": isArabic ? "var(--font-tajawal)" : "var(--font-nunito)",
    "--font-locale-script": "var(--font-pacifico)",
  } as CSSProperties;

  return (
    <html
      lang={locale}
      dir={isArabic ? "rtl" : "ltr"}
      data-scroll-behavior="smooth"
      className={fontClasses}
      style={localeFontVars}
      suppressHydrationWarning
    >
      <head>
        <IntroHeadScript />
      </head>
      <body className="min-h-screen bg-cream text-chocolate antialiased">
        <IntroController skipLabel={isArabic ? "تخطي" : "Skip"}>
          <IntroCurtain />
        </IntroController>
        <NextIntlClientProvider messages={messages}>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:rounded-full focus:bg-chocolate focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-cream"
          >
            {isArabic ? "انتقل إلى المحتوى الرئيسي" : "Skip to main content"}
          </a>

          <AnnouncementBar locale={locale} banner={announcementBanner} storeSettings={storeSettings} />
          <Header locale={locale} counts={counts} />

          <div id="main-content" className="min-h-[65vh]">
            {envCheck.ok ? children : <SetupErrorScreen envResult={envCheck} />}
          </div>

          <Footer
            locale={locale}
            categoryCounts={counts.categories}
            livePaymentsEnabled={livePaymentsEnabled}
            storeSettings={storeSettings}
          />
          <CartDrawer
            locale={locale}
            livePaymentsEnabled={livePaymentsEnabled}
            storeSettings={storeSettings}
          />
          <WhatsAppFloat locale={locale} />
          <ToastViewport closeLabel={isArabic ? "إغلاق" : "Close"} />
          {process.env.NODE_ENV === "development" && <DevHealthBadge />}
          {enableVercelTelemetry && (
            <>
              <Analytics />
              <SpeedInsights />
            </>
          )}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
