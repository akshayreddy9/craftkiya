import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const supabaseOrigin = (() => {
  try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").origin; } catch { return "https://*.supabase.co"; }
})();

/**
 * Enforced now: these directives can't break any page (no framing, no plugins, no <base> hijack, https only).
 * Pages stay statically cached, which rules out per-request nonces, so inline scripts are still allowed.
 */
const enforcedCsp = ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "upgrade-insecure-requests"].join("; ");

/**
 * Full allow-list, report-only for now (audit CK-04). Violations are sent to /api/csp-report and show in the
 * Vercel logs. After a week with no unexpected reports, including a test payment, rename the header below
 * to Content-Security-Policy to enforce it.
 */
const reportOnlyCsp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://checkout.razorpay.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseOrigin} https://images.unsplash.com https://*.razorpay.com`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabaseOrigin} https://*.razorpay.com`,
  "frame-src https://api.razorpay.com https://checkout.razorpay.com https://www.youtube-nocookie.com https://www.youtube.com",
  "media-src 'self' https:",
  "worker-src 'self' blob:",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "report-uri /api/csp-report",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: enforcedCsp },
  { key: "Content-Security-Policy-Report-Only", value: reportOnlyCsp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  // Don't advertise the framework in every response (audit S-5).
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Locally, a custom folder avoids OneDrive file locks; hosts like Vercel expect the default.
  distDir: process.env.VERCEL ? ".next" : ".next-craftkiya",
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
    ],
  },
  experimental: {
    // Studio proof/catalog uploads and review photos are sent through Server Actions.
    // Studio uploads (several slideshow images at once), proofs and review photos go through Server Actions.
    serverActions: { bodySizeLimit: "30mb" },
    // /studio and /account requests pass through src/proxy.ts, which buffers bodies.
    proxyClientMaxBodySize: "30mb",
  },
  // Products were renamed to Single Face / Double Face / Family; keep old links working.
  async redirects() {
    return [
      // One canonical host for search engines: www → apex.
      { source: "/:path*", has: [{ type: "host", value: "www.craftkiya.com" }], destination: "https://craftkiya.com/:path*", permanent: true },
      { source: "/products/mini-string-art-keepsake", destination: "/products/single-face-string-art-portrait", permanent: true },
      { source: "/products/couple-string-art-portrait", destination: "/products/double-face-string-art-portrait", permanent: true },
      { source: "/products/custom-string-art-portrait", destination: "/products/family-string-art-portrait", permanent: true },
      // The pet portraits page was replaced by best-friend gifts.
      { source: "/gifts/pet-string-art-portrait", destination: "/gifts/best-friend-string-art-gift", permanent: true },
    ];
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

export default nextConfig;
