import type { Metadata } from "next";
import Link from "next/link";
import { getCategories, getSubcategories } from "@/lib/data/public-repository";

export const metadata: Metadata = { title: "Explore categories", description: "Find your corner of the open sponsored discovery board.", alternates: { canonical: "/categories" } };
export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const [categories, subcategories] = await Promise.all([getCategories(), getSubcategories()]);
  return <div className="shell interior-page categories-page"><header className="category-hero"><span className="eyebrow">Find your corner of the board</span><h1>Every interest has a place.</h1><p>Explore products, brands and ideas by category. Completed promotional bids determine position—not editorial preference.</p></header><div className="category-grid category-grid--marketplace">{categories.map((category, index) => { const childCount = subcategories.filter((subcategory) => subcategory.categoryId === category.id).length; return <Link key={category.slug} href={`/category/${category.slug}`}><span>{String(index + 1).padStart(2, "0")}</span><h2>{category.name}</h2><p>{category.description}</p><strong>{childCount ? `${childCount} corners` : "Open category"} · Explore the ranking →</strong></Link>; })}</div></div>;
}
