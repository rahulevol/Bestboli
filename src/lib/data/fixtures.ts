import { categories } from "@/config/categories";
import type { ActivityItem, Listing } from "@/types/domain";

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
    categoryId: category.id,
    category,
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

const localListings: Listing[] = [];

export const addLocalListing = (listing: Listing) => {
  localListings.push(listing);
  return listing;
};

export const findLocalListingByCanonicalKey = (canonicalKey: string) => localListings.find((listing) => listing.canonicalKey === canonicalKey);

export const findLocalListingBySlug = (slug: string) => localListings.find((listing) => listing.slug === slug);

export const findDemoListingById = (id: string) => localListings.find((listing) => listing.id === id) || fixtureListings.find((listing) => listing.id === id);

export const allDemoListings = () => [...localListings, ...fixtureListings];

export const resetLocalListings = () => { localListings.splice(0, localListings.length); };

export const demoModeEnabled = () => process.env.NODE_ENV !== "production" && process.env.DEMO_MODE !== "false";
