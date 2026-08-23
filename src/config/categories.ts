import type { Category } from "@/types/domain";

const categoryEntries = [
  ["seo-ai-visibility", "SEO & AI Visibility", "Search, answer-engine and discoverability tools."],
  ["ai-agents-infrastructure", "AI Agents & Infrastructure", "Agents, models, orchestration and AI infrastructure."],
  ["ai-media-generation", "AI Media Generation", "Tools that create images, audio, video and media."],
  ["marketing-advertising", "Marketing & Advertising", "Campaign, attribution and audience growth products."],
  ["developer-tools", "Developer Tools", "Products that help software teams build and ship."],
  ["productivity", "Productivity", "Tools for focus, organization and everyday work."],
  ["people-profiles", "People & Profiles", "Public profiles, personal brands and independent makers."],
  ["design-creative", "Design & Creative", "Design systems, prototyping and creative software."],
  ["social-creator-tools", "Social Media & Creator Tools", "Publishing, community and creator growth products."],
  ["writing-content", "Writing & Content", "Writing, editing and content operations."],
  ["sales-lead-generation", "Sales & Lead Generation", "Prospecting, CRM and revenue acceleration."],
  ["business-finance-legal", "Business, Finance & Legal", "Operations, finance, compliance and legal products."],
  ["games-entertainment", "Games & Entertainment", "Games and interactive entertainment experiences."],
  ["education-learning", "Education & Learning", "Courses, tutoring and learning products."],
  ["health-fitness-wellness", "Health, Fitness & Wellness", "Fitness, wellbeing and healthy-living products."],
  ["ecommerce-retail", "Ecommerce & Retail", "Stores, commerce infrastructure and retail technology."],
  ["directories-discovery", "Directories & Discovery", "Curated directories and discovery platforms."],
  ["hiring-careers", "Hiring & Careers", "Recruiting, job boards and career development."],
  ["audio-podcasting", "Audio & Podcasting", "Audio production, hosting and podcast tools."],
  ["crypto-web3", "Crypto & Web3", "Blockchain, wallets and decentralized products."],
  ["agencies-services", "Agencies & Services", "Studios, consultancies and specialist services."],
  ["security-privacy", "Security & Privacy", "Security operations, identity and privacy products."],
  ["travel-lifestyle", "Travel & Lifestyle", "Travel planning, hospitality and lifestyle services."],
  ["media-news", "Media & News", "Newsrooms, publications and media businesses."],
  ["domains-web-assets", "Domains & Web Assets", "Domains, templates and internet properties."],
  ["real-estate", "Real Estate", "Property search, management and real-estate technology."],
  ["other", "Other", "Interesting products that do not fit another category."],
] as const;

export const categories: Category[] = categoryEntries.map(([slug, name, description], index) => ({
  id: `category-${String(index + 1).padStart(2, "0")}`,
  slug,
  name,
  description,
  createdAt: "2026-01-01T00:00:00.000Z",
}));

export const categoryBySlug = (slug: string) => categories.find((category) => category.slug === slug);
