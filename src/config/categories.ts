import type { Category, Subcategory } from "@/types/domain";

type CategorySeed = readonly [slug: string, name: string, description: string, icon: string];

const marketplaceCategoryEntries: readonly CategorySeed[] = [
  ["books", "Books", "Sponsored discovery for books across Indian readers and genres.", "book-open"],
  ["skincare-beauty", "Skincare & Beauty", "Beauty, grooming, skincare, and personal-care products.", "sparkles"],
  ["health-nutrition", "Health & Nutrition", "Wellness, nutrition, sports, and healthy-living products.", "heart-pulse"],
  ["fashion-clothing", "Fashion & Clothing", "Clothing, footwear, jewellery, and personal style.", "shirt"],
  ["food-beverages", "Food & Beverages", "Packaged food, drinks, snacks, and Indian pantry brands.", "utensils"],
  ["electronics", "Electronics", "Personal technology, accessories, gaming, and smart-home products.", "smartphone"],
  ["home-lifestyle", "Home & Lifestyle", "Furniture, decor, kitchen, storage, and everyday living.", "house"],
  ["apps-software", "Apps & Software", "Apps, SaaS, AI tools, and software for work and life.", "blocks"],
  ["services", "Services", "Agencies, consultants, freelancers, coaching, and professional services.", "briefcase"],
  ["startups-brands", "Startups & Brands", "Indian companies and brands competing for discovery.", "building"],
] as const;

const legacyCategoryEntries: readonly CategorySeed[] = [
  ["seo-ai-visibility", "SEO & AI Visibility", "Search, answer-engine and discoverability tools.", "search"],
  ["ai-agents-infrastructure", "AI Agents & Infrastructure", "Agents, models, orchestration and AI infrastructure.", "bot"],
  ["ai-media-generation", "AI Media Generation", "Tools that create images, audio, video and media.", "wand"],
  ["marketing-advertising", "Marketing & Advertising", "Campaign, attribution and audience growth products.", "megaphone"],
  ["developer-tools", "Developer Tools", "Products that help software teams build and ship.", "code"],
  ["productivity", "Productivity", "Tools for focus, organization and everyday work.", "check"],
  ["people-profiles", "People & Profiles", "Public profiles, personal brands and independent makers.", "user"],
  ["design-creative", "Design & Creative", "Design systems, prototyping and creative software.", "palette"],
  ["social-creator-tools", "Social Media & Creator Tools", "Publishing, community and creator growth products.", "share"],
  ["writing-content", "Writing & Content", "Writing, editing and content operations.", "pen"],
  ["sales-lead-generation", "Sales & Lead Generation", "Prospecting, CRM and revenue acceleration.", "trending-up"],
  ["business-finance-legal", "Business, Finance & Legal", "Operations, finance, compliance and legal products.", "landmark"],
  ["games-entertainment", "Games & Entertainment", "Games and interactive entertainment experiences.", "gamepad"],
  ["education-learning", "Education & Learning", "Courses, tutoring and learning products.", "graduation-cap"],
  ["health-fitness-wellness", "Health, Fitness & Wellness", "Fitness, wellbeing and healthy-living products.", "activity"],
  ["ecommerce-retail", "Ecommerce & Retail", "Stores, commerce infrastructure and retail technology.", "store"],
  ["directories-discovery", "Directories & Discovery", "Curated directories and discovery platforms.", "compass"],
  ["hiring-careers", "Hiring & Careers", "Recruiting, job boards and career development.", "badge"],
  ["audio-podcasting", "Audio & Podcasting", "Audio production, hosting and podcast tools.", "mic"],
  ["crypto-web3", "Crypto & Web3", "Blockchain, wallets and decentralized products.", "wallet"],
  ["agencies-services", "Agencies & Services", "Studios, consultancies and specialist services.", "briefcase"],
  ["security-privacy", "Security & Privacy", "Security operations, identity and privacy products.", "shield"],
  ["travel-lifestyle", "Travel & Lifestyle", "Travel planning, hospitality and lifestyle services.", "plane"],
  ["media-news", "Media & News", "Newsrooms, publications and media businesses.", "newspaper"],
  ["domains-web-assets", "Domains & Web Assets", "Domains, templates and internet properties.", "globe"],
  ["real-estate", "Real Estate", "Property search, management and real-estate technology.", "building"],
  ["other", "Other", "Interesting products that do not fit another category.", "shapes"],
] as const;

export const categories: Category[] = [...marketplaceCategoryEntries, ...legacyCategoryEntries].map(([slug, name, description, icon], index) => ({
  id: `category-${slug}`,
  slug,
  name,
  description,
  icon,
  displayOrder: index < marketplaceCategoryEntries.length ? index + 1 : 100 + index,
  active: true,
  createdAt: "2026-01-01T00:00:00.000Z",
}));

export const marketplaceCategories = categories.slice(0, marketplaceCategoryEntries.length);

const subcategoryNames: Record<string, readonly string[]> = {
  books: ["Fiction", "Non-Fiction", "Business", "Entrepreneurship", "Personal Finance", "Self Help", "Psychology", "Biography", "Romance", "Thriller", "Fantasy", "Science Fiction", "Academic", "Children's Books", "Comics & Graphic Novels", "Indian Literature", "Other Books"],
  "skincare-beauty": ["Face Wash & Cleansers", "Serums", "Moisturisers", "Sunscreen", "Acne Care", "Anti-Ageing", "Lip Care", "Body Care", "Hair Care", "Men's Grooming", "Makeup", "Ayurvedic Beauty", "Organic & Natural", "Dermatology", "Beauty Tools", "Other Beauty"],
  "health-nutrition": ["Protein", "Vitamins", "Minerals", "Sports Nutrition", "Healthy Snacks", "Weight Management", "Protein Bars", "Energy Drinks", "Electrolytes", "Superfoods", "Ayurvedic Wellness", "Herbal Supplements", "Digestive Health", "Women's Health", "Men's Health", "Fitness Accessories", "Other Health & Nutrition"],
  "fashion-clothing": ["Men's Clothing", "Women's Clothing", "Ethnic Wear", "Western Wear", "Streetwear", "Activewear", "Footwear", "Accessories", "Jewellery", "Bags", "Watches", "Sunglasses", "Kids Fashion", "Sustainable Fashion", "Designer Brands", "Other Fashion"],
  "food-beverages": ["Snacks", "Healthy Snacks", "Beverages", "Coffee", "Tea", "Packaged Foods", "Organic Foods", "Spices", "Indian Sweets", "Bakery", "Ready to Eat", "Gourmet Food", "Other Food"],
  electronics: ["Smartphones", "Laptops", "Audio", "Smartwatches", "Accessories", "Gaming", "Cameras", "Home Electronics", "Smart Home", "Other Electronics"],
  "home-lifestyle": ["Home Decor", "Furniture", "Kitchen", "Bedding", "Lighting", "Storage", "Gardening", "Lifestyle Accessories", "Other Home"],
  "apps-software": ["AI Tools", "Productivity", "Finance", "Marketing", "Design", "Developer Tools", "Education", "Health", "Social Media", "Business Software", "SaaS", "Other Software"],
  services: ["Marketing Agencies", "Web Development", "Design Agencies", "Consulting", "Legal", "Finance", "Real Estate", "Education", "Fitness", "Coaching", "Freelancers", "Other Services"],
  "startups-brands": ["D2C", "Consumer Brands", "Technology", "Fintech", "Healthtech", "Edtech", "Foodtech", "Fashion", "Beauty", "Real Estate", "Media", "Other Startups"],
};

export function slugifyTaxonomy(value: string): string {
  return value.toLowerCase().replace(/['’]/g, "").replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export const subcategories: Subcategory[] = Object.entries(subcategoryNames).flatMap(([categorySlug, names]) => {
  const category = categories.find((entry) => entry.slug === categorySlug)!;
  return names.map((name, index) => {
    const slug = slugifyTaxonomy(name);
    return {
      id: `subcategory-${categorySlug}-${slug}`,
      categoryId: category.id,
      slug,
      name,
      description: `${name} listings ranked by verified promotional spend.`,
      displayOrder: index + 1,
      active: true,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
  });
});

export const categoryBySlug = (slug: string) => categories.find((category) => category.slug === slug);
export const subcategoryBySlug = (categoryId: string, slug: string) => subcategories.find((subcategory) => subcategory.categoryId === categoryId && subcategory.slug === slug);
export const subcategoriesForCategory = (categoryId: string) => subcategories.filter((subcategory) => subcategory.categoryId === categoryId && subcategory.active).sort((a, b) => a.displayOrder - b.displayOrder);
