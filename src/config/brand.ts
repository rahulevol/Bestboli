export const brand = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME || "Best Boli",
  shortName: "BB",
  domain: process.env.NEXT_PUBLIC_APP_DOMAIN || "bestboli.lol",
  description:
    "Discover products, brands, apps, websites and services through an open sponsored leaderboard where every position is visible.",
  accent: "#304ffe",
  accentDark: "#1836d8",
  background: "#f5f1e8",
  currency: process.env.BID_CURRENCY || "INR",
  locale: process.env.BID_LOCALE || "en-IN",
  socialHandle: process.env.NEXT_PUBLIC_SOCIAL_HANDLE || "@bestboli",
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "rs9729336@gmail.com",
  healthDisclaimer:
    process.env.HEALTH_PRODUCT_DISCLAIMER ||
    "Product information is provided by the seller or brand. Verify ingredients, claims and suitability before purchasing.",
} as const;

export const appUrl = () => {
  const value = process.env.PUBLIC_APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  try {
    return value ? new URL(value) : new URL("http://localhost:3000");
  } catch {
    return new URL("http://localhost:3000");
  }
};
