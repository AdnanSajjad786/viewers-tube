import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1", "192.168.100.72"],
  poweredByHeader: false,
  images: { formats: ["image/avif", "image/webp"], minimumCacheTTL: 3600 },
  compress: true,
  outputFileTracingExcludes: {
    '/*': [
      './node_modules/wrangler/**',
      './node_modules/workerd/**',
      './node_modules/miniflare/**',
    ],
  },
  async headers() {
    return [
        {
          source: "/",
          headers: [
            { key: "Cache-Control", value: "public, max-age=0, s-maxage=0, must-revalidate" },
          ],
        },
        {
          source: "/creator-guidelines",
          headers: [
            { key: "Cache-Control", value: "public, max-age=0, s-maxage=0, must-revalidate" },
          ],
        },

      {
        source: "/images/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" },
        ],
      },
      {
        source: "/assistant/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "geolocation=(), browsing-topics=()" }
        ]
      }
    ];
  },
  /* config options here */
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },

};

export default nextConfig;
// Initialize Cloudflare bindings for local Next.js development.
initOpenNextCloudflareForDev();
