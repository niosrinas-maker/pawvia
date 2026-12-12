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

const remotePatterns: NonNullable<NextConfig["images"]>["remotePatterns"] = [
  {
    protocol: "https",
    hostname: "*.supabase.co",
    pathname: "/storage/v1/object/public/**",
  },
];

if (supabaseHostname && !supabaseHostname.endsWith(".supabase.co")) {
  remotePatterns.push({
    protocol: "https",
    hostname: supabaseHostname,
    pathname: "/storage/v1/object/public/**",
  });
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns,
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
