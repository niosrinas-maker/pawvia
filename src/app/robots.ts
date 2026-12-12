import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/api",
          "/cart",
          "/en/cart",
          "/ar/cart",
          "/checkout",
          "/en/checkout",
          "/ar/checkout",
          "/account",
          "/en/account",
          "/ar/account",
          "/en/orders",
          "/ar/orders",
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
