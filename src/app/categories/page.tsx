import Link from "next/link";
import { getCategories } from "@/lib/data/public-repository";

export const metadata = { title: "Categories", description: "Browse every Best Boli paid-attention leaderboard category." };

export default async function CategoriesPage() {
  const categories = await getCategories();
  return <div className="shell interior-page"><div className="category-hero"><span className="eyebrow">Browse the market</span><h1>Categories</h1><p>Every listing competes globally and within one clear category.</p></div><div className="category-grid">{categories.map((category, index) => <Link key={category.slug} href={`/category/${category.slug}`}><span>{String(index + 1).padStart(2,"0")}</span><h2>{category.name}</h2><p>{category.description}</p><strong>View leaderboard →</strong></Link>)}</div></div>;
}
