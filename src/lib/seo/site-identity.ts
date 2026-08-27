import { appUrl, brand } from "@/config/brand";

export function websiteStructuredData() {
  const base = appUrl();

  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: brand.name,
    alternateName: ["BestBoli", brand.domain],
    url: new URL("/", base).toString(),
    description: brand.description,
    publisher: {
      "@type": "Organization",
      name: brand.name,
      url: new URL("/", base).toString(),
      logo: new URL("/icon", base).toString(),
    },
  } as const;
}

export function serializeStructuredData(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
