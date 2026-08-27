import { beforeEach, describe, expect, it, vi } from "vitest";

describe("site identity SEO", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.PUBLIC_APP_URL = "https://bestboli.lol";
    delete process.env.NEXT_PUBLIC_BRAND_NAME;
    delete process.env.NEXT_PUBLIC_APP_DOMAIN;
  });

  it("publishes a canonical WebSite identity with useful name alternatives", async () => {
    const { websiteStructuredData } = await import("@/lib/seo/site-identity");

    expect(websiteStructuredData()).toEqual(expect.objectContaining({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Best Boli",
      alternateName: ["BestBoli", "bestboli.lol"],
      url: "https://bestboli.lol/",
    }));
  });

  it("escapes markup-significant characters in JSON-LD", async () => {
    const { serializeStructuredData } = await import("@/lib/seo/site-identity");

    expect(serializeStructuredData({ name: "</script><script>alert(1)</script>" })).not.toContain("<");
  });
});
