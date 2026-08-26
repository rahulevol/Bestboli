import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { marketplaceCategories } from "@/config/categories";
import {
  getBrandBySlug,
  getBrandProducts,
  getCategories,
  getLeaderboard,
  getMarketplace,
  getSubcategories,
  getSubcategory,
} from "@/lib/data/public-repository";
import {
  addLocalListing,
  fixtureMarketplaceListings,
  resetLocalListings,
} from "@/lib/data/fixtures";
import type { Listing } from "@/types/domain";

const EXPECTED_PRIMARY_HIERARCHY = {
  books: [
    "Fiction", "Non-Fiction", "Business", "Entrepreneurship", "Personal Finance", "Self Help",
    "Psychology", "Biography", "Romance", "Thriller", "Fantasy", "Science Fiction", "Academic",
    "Children's Books", "Comics & Graphic Novels", "Regional Literature", "Other Books",
  ],
  "skincare-beauty": [
    "Face Wash & Cleansers", "Serums", "Moisturisers", "Sunscreen", "Acne Care", "Anti-Ageing",
    "Lip Care", "Body Care", "Hair Care", "Men's Grooming", "Makeup", "Ayurvedic Beauty",
    "Organic & Natural", "Dermatology", "Beauty Tools", "Other Beauty",
  ],
  "health-nutrition": [
    "Protein", "Vitamins", "Minerals", "Sports Nutrition", "Healthy Snacks", "Weight Management",
    "Protein Bars", "Energy Drinks", "Electrolytes", "Superfoods", "Ayurvedic Wellness",
    "Herbal Supplements", "Digestive Health", "Women's Health", "Men's Health",
    "Fitness Accessories", "Other Health & Nutrition",
  ],
  "fashion-clothing": [
    "Men's Clothing", "Women's Clothing", "Ethnic Wear", "Western Wear", "Streetwear", "Activewear",
    "Footwear", "Accessories", "Jewellery", "Bags", "Watches", "Sunglasses", "Kids Fashion",
    "Sustainable Fashion", "Designer Brands", "Other Fashion",
  ],
  "food-beverages": [
    "Snacks", "Healthy Snacks", "Beverages", "Coffee", "Tea", "Packaged Foods", "Organic Foods",
    "Spices", "Traditional Sweets", "Bakery", "Ready to Eat", "Gourmet Food", "Other Food",
  ],
  electronics: [
    "Smartphones", "Laptops", "Audio", "Smartwatches", "Accessories", "Gaming", "Cameras",
    "Home Electronics", "Smart Home", "Other Electronics",
  ],
  "home-lifestyle": [
    "Home Decor", "Furniture", "Kitchen", "Bedding", "Lighting", "Storage", "Gardening",
    "Lifestyle Accessories", "Other Home",
  ],
  "apps-software": [
    "AI Tools", "Productivity", "Finance", "Marketing", "Design", "Developer Tools", "Education",
    "Health", "Social Media", "Business Software", "SaaS", "Other Software",
  ],
  services: [
    "Marketing Agencies", "Web Development", "Design Agencies", "Consulting", "Legal", "Finance",
    "Real Estate", "Education", "Fitness", "Coaching", "Freelancers", "Other Services",
  ],
  "startups-brands": [
    "D2C", "Consumer Brands", "Technology", "Fintech", "Healthtech", "Edtech", "Foodtech",
    "Fashion", "Beauty", "Real Estate", "Media", "Other Startups",
  ],
} as const;

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.stubEnv("DEMO_MODE", "true");
  vi.stubEnv("NODE_ENV", "test");
  resetLocalListings();
});

afterEach(() => {
  resetLocalListings();
  vi.unstubAllEnvs();
});

function visibilityListing(id: string, name: string, overrides: Partial<Listing>): Listing {
  const source = fixtureMarketplaceListings[0];
  return {
    ...source,
    id,
    canonicalKey: `product:${id}`,
    slug: id,
    displayName: name,
    description: `${name} is isolated test data for public visibility checks.`,
    product: source.product ? { ...source.product, listingId: id, productName: name } : null,
    ...overrides,
  };
}

describe("marketplace taxonomy and discovery repository", () => {
  it("keeps the exact primary category hierarchy relational and ordered", async () => {
    const expectedSlugs = Object.keys(EXPECTED_PRIMARY_HIERARCHY);
    expect(marketplaceCategories.map((category) => category.slug)).toEqual(expectedSlugs);

    const repositoryCategories = await getCategories();
    const loadedHierarchy = await Promise.all(expectedSlugs.map(async (slug) => {
      const category = marketplaceCategories.find((entry) => entry.slug === slug)!;
      const children = await getSubcategories(slug);
      expect(repositoryCategories).toContainEqual(expect.objectContaining({ id: category.id, slug }));
      expect(children.map((entry) => entry.name)).toEqual(EXPECTED_PRIMARY_HIERARCHY[slug as keyof typeof EXPECTED_PRIMARY_HIERARCHY]);
      expect(children.map((entry) => entry.displayOrder)).toEqual(children.map((_, index) => index + 1));
      expect(children.every((entry) => entry.categoryId === category.id)).toBe(true);
      expect(new Set(children.map((entry) => entry.id)).size).toBe(children.length);
      return children;
    }));

    const allChildren = await getSubcategories();
    expect(allChildren).toHaveLength(loadedHierarchy.reduce((total, entries) => total + entries.length, 0));
    expect(new Set(allChildren.map((entry) => `${entry.categoryId}:${entry.slug}`)).size).toBe(allChildren.length);

    const healthSnack = await getSubcategory("health-nutrition", "healthy-snacks");
    const foodSnack = await getSubcategory("food-beverages", "healthy-snacks");
    expect(healthSnack?.categoryId).toBe(marketplaceCategories.find((entry) => entry.slug === "health-nutrition")!.id);
    expect(foodSnack?.categoryId).toBe(marketplaceCategories.find((entry) => entry.slug === "food-beverages")!.id);
    expect(healthSnack?.id).not.toBe(foodSnack?.id);
    expect(await getSubcategory("books", "sunscreen")).toBeNull();
    expect(await getSubcategories(marketplaceCategories[0].id)).toEqual(loadedHierarchy[0]);
  });

  it("filters discovery by search, category, subcategory, verification, and effective price", async () => {
    const [search, category, subcategory, verified, price, invalidHierarchy] = await Promise.all([
      getMarketplace({ query: "field notes", listingType: "product" }),
      getMarketplace({ categorySlug: "books", listingType: "product" }),
      getMarketplace({ categorySlug: "food-beverages", subcategorySlug: "healthy-snacks", listingType: "product" }),
      getMarketplace({ verified: true, listingType: "product" }),
      getMarketplace({ minPrice: 50_000, maxPrice: 60_000, listingType: "product" }),
      getMarketplace({ categorySlug: "books", subcategorySlug: "sunscreen", listingType: "product" }),
    ]);

    expect(search.entries.map((entry) => entry.slug)).toEqual(["small-business-money-field-notes"]);
    expect(category.entries.map((entry) => entry.slug)).toEqual(["small-business-money-field-notes"]);
    expect(subcategory.entries.map((entry) => entry.slug)).toEqual(["kaveri-crunch-ragi-bites"]);
    expect(verified.entries.map((entry) => entry.slug)).toEqual([
      "aamra-leaf-mineral-sunscreen",
      "kaveri-crunch-ragi-bites",
    ]);
    expect(price.entries.map((entry) => entry.slug)).toEqual(["aamra-leaf-mineral-sunscreen"]);
    expect(invalidHierarchy).toMatchObject({ entries: [], total: 0 });
  });

  it("excludes unpaid or pending new listings while retaining legacy visibility", async () => {
    const approvedButUnpaid = addLocalListing(visibilityListing(
      "visibility-approved-unpaid",
      "Visibility Sentinel Approved Unpaid",
      { allTimeTotal: 0, todayTotal: 0, moderationStatus: "approved", legacyMigrated: false },
    ));
    const paidButPending = addLocalListing(visibilityListing(
      "visibility-paid-pending",
      "Visibility Sentinel Paid Pending",
      { allTimeTotal: 75_000, todayTotal: 75_000, moderationStatus: "pending", legacyMigrated: false },
    ));
    const legacyZeroSpend = addLocalListing(visibilityListing(
      "visibility-legacy-zero",
      "Visibility Sentinel Legacy Zero",
      {
        listingType: "website",
        product: null,
        brand: null,
        brandId: null,
        subcategory: null,
        subcategoryId: null,
        allTimeTotal: 0,
        todayTotal: 0,
        moderationStatus: "approved",
        legacyMigrated: true,
      },
    ));

    const [marketplace, leaderboard] = await Promise.all([
      getMarketplace({ query: "visibility sentinel" }),
      getLeaderboard("all-time", 1),
    ]);
    expect(marketplace.entries.map((entry) => entry.id)).toEqual([legacyZeroSpend.id]);
    expect(leaderboard.entries.some((entry) => entry.id === legacyZeroSpend.id)).toBe(true);
    expect(leaderboard.entries.some((entry) => entry.id === approvedButUnpaid.id)).toBe(false);
    expect(leaderboard.entries.some((entry) => entry.id === paidButPending.id)).toBe(false);

    approvedButUnpaid.allTimeTotal = 25_000;
    const paidMarketplace = await getMarketplace({ query: "visibility sentinel" });
    expect(new Set(paidMarketplace.entries.map((entry) => entry.id))).toEqual(new Set([
      approvedButUnpaid.id,
      legacyZeroSpend.id,
    ]));
  });

  it("preserves the exact brand-to-product relationship in brand and search reads", async () => {
    const brand = await getBrandBySlug("aamra-leaf");
    expect(brand).toMatchObject({ slug: "aamra-leaf", name: "Aamra Leaf" });

    const [products, search] = await Promise.all([
      getBrandProducts("aamra-leaf"),
      getMarketplace({ query: "Aamra Leaf", listingType: "product" }),
    ]);
    expect(products.map((entry) => entry.slug)).toEqual(["aamra-leaf-mineral-sunscreen"]);
    expect(products.every((entry) => entry.brandId === brand!.id && entry.brand?.slug === brand!.slug)).toBe(true);
    expect(products[0].product?.brandName).toBe(brand!.name);
    expect(search.entries.map((entry) => entry.id)).toEqual(products.map((entry) => entry.id));
  });
});
