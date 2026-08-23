export const brand = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME || "Best Boli",
  shortName: "BB",
  domain: process.env.NEXT_PUBLIC_APP_DOMAIN || "bestboli.com",
  description:
    "A transparent paid-attention leaderboard where verified spending decides every position.",
  accent: "#304ffe",
  accentDark: "#1836d8",
  background: "#f5f1e8",
  currency: process.env.BID_CURRENCY || "INR",
  locale: process.env.BID_LOCALE || "en-IN",
  socialHandle: "@bestboli",
} as const;

export const appUrl = () => {
  const value = process.env.PUBLIC_APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  try {
    return value ? new URL(value) : new URL("http://localhost:3000");
  } catch {
    return new URL("http://localhost:3000");
  }
};
