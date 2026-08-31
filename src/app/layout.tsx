import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { PresenceHeartbeat } from "@/components/presence-heartbeat";
import { appUrl, brand } from "@/config/brand";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: appUrl(),
  title: { default: `${brand.name} — Live Sponsored Product & Website Leaderboard`, template: `%s · ${brand.name}` },
  description: brand.description,
  applicationName: brand.name,
  keywords: ["Best Boli", "BestBoli", "bestboli.lol", "sponsored leaderboard", "product leaderboard", "website leaderboard", "brand discovery"],
  creator: brand.name,
  publisher: brand.name,
  category: "technology",
  alternates: { canonical: "/" },
  manifest: "/manifest.webmanifest",
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
  verification: process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : undefined,
  openGraph: { type: "website", siteName: brand.name, title: `${brand.name} — Live Sponsored Product & Website Leaderboard`, description: brand.description, url: "/", locale: "en_IN" },
  twitter: { card: "summary_large_image", title: brand.name, description: brand.description },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: brand.background, colorScheme: "light" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const vercelObservability = process.env.VERCEL_ENV === "production";
  return <html lang="en" className={`${display.variable} ${geistMono.variable}`} data-scroll-behavior="smooth"><body><a className="skip-link" href="#main">Skip to content</a><Header /><main id="main">{children}</main><Footer /><PresenceHeartbeat />{vercelObservability && <><Analytics /><SpeedInsights /></>}</body></html>;
}
