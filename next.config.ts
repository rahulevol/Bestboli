import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";
const managedImageRemotePatterns: NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]> = [];
try {
  if (process.env.SUPABASE_URL) {
    const storageUrl = new URL(process.env.SUPABASE_URL);
    if (storageUrl.protocol === "https:" || (!isProduction && storageUrl.protocol === "http:")) {
      managedImageRemotePatterns.push({
        protocol: storageUrl.protocol.slice(0, -1) as "http" | "https",
        hostname: storageUrl.hostname,
        port: storageUrl.port,
        pathname: "/storage/v1/object/public/product-images/**",
      });
    }
  }
} catch {
  // Runtime configuration validation reports malformed service URLs elsewhere.
}
const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"} https://checkout.razorpay.com`,
  "frame-src https://api.razorpay.com https://checkout.razorpay.com",
  "connect-src 'self' https://*.supabase.co https://*.razorpay.com https://*.upstash.io",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: ["127.0.0.1"],
  images: { remotePatterns: managedImageRemotePatterns },
  experimental: {
    typedEnv: true,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
          { key: "X-Frame-Options", value: "DENY" },
          ...(isProduction
            ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
            : []),
        ],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
