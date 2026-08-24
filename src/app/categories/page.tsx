import type { Metadata } from "next";
import Link from "next/link";
import { getCategories, getSubcategories } from "@/lib/data/public-repository";

export const metadata: Metadata = { title: "Sponsored marketplace categories", description: "Browse India-first product, brand, software and service categories ranked by verified promotional spend.", alternates: { canonical: "/categories" } };
export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const [categories, subcategories] = await Promise.all([getCategories(), getSubcategories()]);
  return <div className="shell interior-page categories-page"><header className="category-hero"><span className="eyebrow">Browse the sponsored market</span><h1>Categories</h1><p>Find products and businesses by interest. Within every category, verified promotional spend—not editorial preference—decides the rank.</p></header><div className="category-grid category-grid--marketplace">{categories.map((category, index) => { const childCount = subcategories.filter((subcategory) => subcategory.categoryId === category.id).length; return <Link key={category.slug} href={`/category/${category.slug}`}><span>{String(index + 1).padStart(2, "0")}</span><h2>{category.name}</h2><p>{category.description}</p><strong>{childCount ? `${childCount} subcategories` : "Open category"} · View sponsored ranking →</strong></Link>; })}</div></div>;
}
