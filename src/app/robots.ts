import type { MetadataRoute } from "next";
import { appUrl } from "@/config/brand";

export default function robots(): MetadataRoute.Robots {
  const base = appUrl();
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/go/", "/payment/", "/bid/"] }, sitemap: new URL("/sitemap.xml", base).toString(), host: base.origin };
}
