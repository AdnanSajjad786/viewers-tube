import type { MetadataRoute } from "next";

const SITE_ORIGIN = "https://web.adnansajjadnew786.workers.dev";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/account/",
        "/studio/",
        "/admin/",
        "/ai-command-centre/",
        "/repair-centre/",
      ],
    },
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  };
}
