import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { LEGACY_UNDERSCORE_CATEGORY_SLUGS } from "./src/lib/config";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const supabaseHostname = (() => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
})();

const remotePatterns: NonNullable<NextConfig["images"]>["remotePatterns"] = [];

if (supabaseHostname) {
  remotePatterns.push({
    protocol: "https",
    hostname: supabaseHostname,
    pathname: "/storage/v1/object/public/**",
  });
}

function buildSecurityHeaders(hostname: string | null) {
  const supabaseOrigin = hostname ? `https://${hostname}` : "";
  const supabaseWs = hostname ? `wss://${hostname}` : "";
  const connectSources = [
    "'self'",
    supabaseOrigin,
    supabaseWs,
    "https://api.tap.company",
    "https://*.tap.company",
    "https://api.myfatoorah.com",
    "https://apitest.myfatoorah.com",
    "https://*.myfatoorah.com",
    "https://va.vercel-scripts.com",
    "https://vitals.vercel-insights.com",
    "https://*.ingest.sentry.io",
    "https://*.ingest.us.sentry.io",
    "https://*.ingest.de.sentry.io",
  ]
    .filter(Boolean)
    .join(" ");

  const imgSources = [
    "'self'",
    "data:",
    "blob:",
    supabaseOrigin,
    "https://va.vercel-scripts.com",
  ]
    .filter(Boolean)
    .join(" ");

  const cspReportOnly = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://va.vercel-scripts.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    `img-src ${imgSources}`,
    `connect-src ${connectSources}`,
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    `media-src 'self' blob: ${supabaseOrigin}`.trim(),
    "frame-src 'self' https://*.tap.company https://*.myfatoorah.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://*.tap.company https://*.myfatoorah.com",
    "frame-ancestors 'self'",
  ].join("; ");

  return [
    {
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains; preload",
    },
    {
      key: "X-Content-Type-Options",
      value: "nosniff",
    },
    {
      key: "Referrer-Policy",
      value: "strict-origin-when-cross-origin",
    },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(self), payment=(self)",
    },
    {
      key: "X-Frame-Options",
      value: "SAMEORIGIN",
    },
    {
      key: "Content-Security-Policy-Report-Only",
      value: cspReportOnly,
    },
  ];
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: buildSecurityHeaders(supabaseHostname),
      },
    ];
  },
  async redirects() {
    return LEGACY_UNDERSCORE_CATEGORY_SLUGS.flatMap(({ legacy, slug }) => [
      {
        source: `/shop/${legacy}`,
        destination: `/shop/${slug}`,
        permanent: true,
      },
      {
        source: `/:locale(en|ar)/shop/${legacy}`,
        destination: `/:locale/shop/${slug}`,
        permanent: true,
      },
    ]);
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
