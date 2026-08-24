import { categories, categoryBySlug, subcategoryBySlug } from "@/config/categories";
import type { ActivityItem, BrandProfile, Listing, ProductDetails } from "@/types/domain";

const fixtureProducts = [
  ["Northstar AI", "Agent observability for teams shipping autonomous workflows."],
  ["Pixel Ferry", "A quick, thoughtful handoff space for product design teams."],
  ["Paper Kite", "An editorial workspace for clear, collaborative writing."],
  ["Signal Nest", "Privacy-first audience insights without third-party cookies."],
  ["Stack Mint", "Beautiful infrastructure status pages for modern software teams."],
  ["Tempo Fox", "A gentle focus timer with practical team rhythms."],
  ["Launch Loom", "A launch planning toolkit for independent product makers."],
  ["Query Garden", "Search visibility research for humans and answer engines."],
  ["Relay Works", "Reliable webhooks, retries and event delivery for developers."],
  ["Copper Desk", "Simple finance operations for small internet businesses."],
  ["Form Field", "Accessible form infrastructure with polished defaults."],
  ["Studio Orbit", "A creative production calendar built for distributed studios."],
  ["Tiny Course", "Cohort learning tools for independent teachers."],
  ["Wellwise", "A private daily wellbeing journal with useful patterns."],
  ["Cart Grove", "Storefront analytics designed for small retail teams."],
  ["Curio Index", "A directory toolkit for building useful corners of the web."],
  ["Role River", "A focused job board for specialist technical careers."],
  ["Wave Room", "Remote recording and publishing for thoughtful podcasts."],
  ["Key Harbor", "Security posture checks for fast-moving product teams."],
  ["Roam Plan", "Collaborative itineraries without spreadsheet chaos."],
  ["Brief Wire", "A clean daily briefing for product and technology news."],
  ["Domain Cabin", "A calm workspace for managing domains and web assets."],
  ["Lot Atlas", "Research tools for commercial property operators."],
  ["Prompt Foundry", "Reusable evaluations for production AI applications."],
  ["Clip Bloom", "Fast social video repurposing with editorial controls."],
  ["Lead Lantern", "Account research that helps small sales teams prepare."],
  ["Arcade Noon", "Small, social browser games for remote teams."],
  ["Maker Page", "A minimal public profile for independent builders."],
  ["Clear Clause", "Plain-language contract workflows for growing companies."],
  ["Open Shelf", "A discovery feed for unusually useful internet products."],
] as const;

const baseTime = Date.UTC(2026, 7, 23, 9, 30, 0);

export const fixtureListings: Listing[] = fixtureProducts.map(([displayName, description], index) => {
  const category = categories[(index * 5 + 4) % categories.length];
  const slug = displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const allTimeTotal = Math.max(500, 248_000 - index * 7_400);
  return {
    id: `fixture-${String(index + 1).padStart(2, "0")}`,
    canonicalKey: `web:${slug}.example`,
    destinationUrl: `https://${slug}.example`,
    domain: `${slug}.example`,
    slug,
    displayName,
    description,
    faviconUrl: null,
    listingType: "website",
    categoryId: category.id,
    category,
    subcategoryId: null,
    subcategory: null,
    brandId: null,
    brand: null,
    product: null,
    primaryImageUrl: null,
    verified: false,
    moderationStatus: "approved",
    legacyMigrated: true,
    allTimeTotal,
    todayTotal: index < 14 ? Math.max(500, 34_000 - index * 2_100) : 0,
    clickCount: 18_420 - index * 431,
    createdAt: new Date(baseTime - (index + 40) * 86_400_000).toISOString(),
    updatedAt: new Date(baseTime - index * 420_000).toISOString(),
    lastBidAt: new Date(baseTime - index * 420_000).toISOString(),
    rankAchievedAt: new Date(baseTime - (30 - index) * 3_600_000).toISOString(),
    status: "active",
  };
});

const marketplaceFixtureTime = "2026-08-23T10:30:00.000Z";

export const fixtureBrands: BrandProfile[] = [
  {
    id: "fixture-brand-aamra-leaf",
    slug: "aamra-leaf",
    name: "Aamra Leaf",
    normalizedName: "aamra leaf",
    description: "A fictional Indian skincare label used only in the development marketplace preview.",
    logoUrl: null,
    websiteUrl: "https://aamra-leaf.example",
    instagramUrl: null,
    verified: true,
    createdAt: marketplaceFixtureTime,
    updatedAt: marketplaceFixtureTime,
  },
  {
    id: "fixture-brand-banyan-ledger-press",
    slug: "banyan-ledger-press",
    name: "Banyan Ledger Press",
    normalizedName: "banyan ledger press",
    description: "A fictional independent publisher used only for local demo data.",
    logoUrl: null,
    websiteUrl: "https://banyan-ledger-press.example",
    instagramUrl: null,
    verified: false,
    createdAt: marketplaceFixtureTime,
    updatedAt: marketplaceFixtureTime,
  },
  {
    id: "fixture-brand-kaveri-crunch",
    slug: "kaveri-crunch",
    name: "Kaveri Crunch",
    normalizedName: "kaveri crunch",
    description: "A fictional millet-snack brand used only in the development preview.",
    logoUrl: null,
    websiteUrl: "https://kaveri-crunch.example",
    instagramUrl: null,
    verified: true,
    createdAt: marketplaceFixtureTime,
    updatedAt: marketplaceFixtureTime,
  },
  {
    id: "fixture-brand-neel-loom",
    slug: "neel-loom",
    name: "Neel Loom",
    normalizedName: "neel loom",
    description: "A fictional clothing studio used only in the development marketplace preview.",
    logoUrl: null,
    websiteUrl: "https://neel-loom.example",
    instagramUrl: null,
    verified: false,
    createdAt: marketplaceFixtureTime,
    updatedAt: marketplaceFixtureTime,
  },
];

type MarketplaceFixtureSeed = {
  slug: string;
  name: string;
  description: string;
  longDescription: string;
  brandSlug: string;
  categorySlug: string;
  subcategorySlug: string;
  price: number;
  discountedPrice: number | null;
  allTimeTotal: number;
  todayTotal: number;
  clickCount: number;
  verified: boolean;
};

const marketplaceFixtureSeeds: readonly MarketplaceFixtureSeed[] = [
  {
    slug: "aamra-leaf-mineral-sunscreen",
    name: "Aamra Leaf Mineral Sunscreen",
    description: "A fictional lightweight SPF 50 sunscreen shown as development-only marketplace data.",
    longDescription: "Fictional demo copy for a broad-spectrum daily sunscreen. This listing is not a real product or health recommendation.",
    brandSlug: "aamra-leaf",
    categorySlug: "skincare-beauty",
    subcategorySlug: "sunscreen",
    price: 69_900,
    discountedPrice: 59_900,
    allTimeTotal: 182_500,
    todayTotal: 18_000,
    clickCount: 1_284,
    verified: true,
  },
  {
    slug: "small-business-money-field-notes",
    name: "Small Business Money: Field Notes",
    description: "A fictional practical-finance book shown only in the local sponsored-discovery preview.",
    longDescription: "A fictional collection of plain-language notes about cash flow and resilient small businesses, created solely for demo content.",
    brandSlug: "banyan-ledger-press",
    categorySlug: "books",
    subcategorySlug: "personal-finance",
    price: 49_900,
    discountedPrice: null,
    allTimeTotal: 151_000,
    todayTotal: 12_500,
    clickCount: 934,
    verified: false,
  },
  {
    slug: "kaveri-crunch-ragi-bites",
    name: "Kaveri Crunch Ragi Bites",
    description: "Fictional baked millet bites used to preview food-product discovery cards.",
    longDescription: "A fictional packaged snack listing for development and visual testing only; it is not available for purchase.",
    brandSlug: "kaveri-crunch",
    categorySlug: "food-beverages",
    subcategorySlug: "healthy-snacks",
    price: 22_500,
    discountedPrice: 19_900,
    allTimeTotal: 126_500,
    todayTotal: 9_000,
    clickCount: 782,
    verified: true,
  },
  {
    slug: "neel-loom-everyday-kurta",
    name: "Neel Loom Everyday Kurta",
    description: "A fictional cotton kurta used only to demonstrate fashion listings in development.",
    longDescription: "A fictional garment listing created for responsive-card and category-navigation testing.",
    brandSlug: "neel-loom",
    categorySlug: "fashion-clothing",
    subcategorySlug: "ethnic-wear",
    price: 189_900,
    discountedPrice: 159_900,
    allTimeTotal: 104_000,
    todayTotal: 6_500,
    clickCount: 645,
    verified: false,
  },
] as const;

export const fixtureMarketplaceListings: Listing[] = marketplaceFixtureSeeds.map((seed, index) => {
  const category = categoryBySlug(seed.categorySlug)!;
  const subcategory = subcategoryBySlug(category.id, seed.subcategorySlug)!;
  const brand = fixtureBrands.find((entry) => entry.slug === seed.brandSlug)!;
  const listingId = `fixture-marketplace-${String(index + 1).padStart(2, "0")}`;
  const productUrl = `https://${seed.slug}.example`;
  const product: ProductDetails = {
    listingId,
    productName: seed.name,
    brandName: brand.name,
    longDescription: seed.longDescription,
    productImageUrl: null,
    additionalImages: [],
    productUrl,
    sellerUrl: null,
    instagramUrl: null,
    amazonUrl: null,
    flipkartUrl: null,
    websiteUrl: brand.websiteUrl,
    contactDestination: null,
    price: seed.price,
    discountedPrice: seed.discountedPrice,
    currency: "INR",
    availabilityStatus: "in_stock",
    location: "India",
    shippingIndia: true,
  };
  return {
    id: listingId,
    canonicalKey: `product:${seed.slug}`,
    destinationUrl: productUrl,
    domain: `${seed.slug}.example`,
    slug: seed.slug,
    displayName: seed.name,
    description: seed.description,
    faviconUrl: null,
    listingType: "product",
    categoryId: category.id,
    category,
    subcategoryId: subcategory.id,
    subcategory,
    brandId: brand.id,
    brand,
    product,
    primaryImageUrl: null,
    verified: seed.verified,
    moderationStatus: "approved",
    legacyMigrated: false,
    allTimeTotal: seed.allTimeTotal,
    todayTotal: seed.todayTotal,
    clickCount: seed.clickCount,
    createdAt: new Date(baseTime - (index + 2) * 86_400_000).toISOString(),
    updatedAt: new Date(baseTime - index * 720_000).toISOString(),
    lastBidAt: new Date(baseTime - index * 720_000).toISOString(),
    rankAchievedAt: new Date(baseTime - index * 720_000).toISOString(),
    status: "active",
  };
});

export const fixtureActivity: ActivityItem[] = fixtureListings.slice(0, 8).map((listing, index) => ({
  id: `activity-${index + 1}`,
  listingId: listing.id,
  listingSlug: listing.slug,
  listingName: listing.displayName,
  amountAdded: 500 + index * 400,
  newTotal: listing.allTimeTotal,
  rankSnapshot: index + 1,
  createdAt: new Date(baseTime - index * 240_000).toISOString(),
}));

type LocalFixtureState = {
  listings: Listing[];
  brands: BrandProfile[];
};

// Next.js can evaluate route handlers and React Server Components in separate
// module bundles within the same development process. Keep mutable demo data on
// globalThis so a listing created by an API route is visible to its payment page.
const globalFixtures = globalThis as typeof globalThis & { __bestBoliFixtures?: LocalFixtureState };
const localFixtureState: LocalFixtureState = globalFixtures.__bestBoliFixtures ??= {
  listings: [],
  brands: [],
};
const localListings = localFixtureState.listings;
const localBrands = localFixtureState.brands;

export const addLocalListing = (listing: Listing) => {
  localListings.push(listing);
  return listing;
};

export const addLocalBrand = (brand: BrandProfile) => {
  const existingIndex = localBrands.findIndex((entry) => entry.id === brand.id || entry.slug === brand.slug);
  if (existingIndex >= 0) localBrands[existingIndex] = brand;
  else localBrands.push(brand);
  return brand;
};

export const findLocalListingByCanonicalKey = (canonicalKey: string) => localListings.find((listing) => listing.canonicalKey === canonicalKey);

export const findLocalListingBySlug = (slug: string) => localListings.find((listing) => listing.slug === slug);

export const findDemoListingById = (id: string) => allDemoListings().find((listing) => listing.id === id);

export const findDemoListingBySlug = (slug: string) => allDemoListings().find((listing) => listing.slug === slug);

export const findDemoListingByCanonicalKey = (canonicalKey: string) => allDemoListings().find((listing) => listing.canonicalKey === canonicalKey);

export const findDemoBrandBySlug = (slug: string) => localBrands.find((brand) => brand.slug === slug) || fixtureBrands.find((brand) => brand.slug === slug);

export const allDemoBrands = () => [...localBrands, ...fixtureBrands];

export const allDemoListings = () => [...localListings, ...fixtureMarketplaceListings, ...fixtureListings];

export const resetLocalListings = () => { localListings.splice(0, localListings.length); localBrands.splice(0, localBrands.length); };

export const demoModeEnabled = () => process.env.NODE_ENV !== "production" && process.env.DEMO_MODE !== "false";
