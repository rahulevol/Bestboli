import type { Metadata } from "next";
import Link from "next/link";
import { AnimatedArrow, EditorialLink, SectionLabel, SplitHeadline } from "@/components/editorial-ui";
import { getCategories, getSubcategories } from "@/lib/data/public-repository";

export const metadata: Metadata = {
  title: "Explore categories",
  description: "Pick your corner of the open sponsored attention board.",
  alternates: { canonical: "/categories" },
};

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const [categories, subcategories] = await Promise.all([getCategories(), getSubcategories()]);
  return (
    <div className="categories-page categories-page--editorial">
      <header className="shell categories-page__hero">
        <div><SectionLabel>Category index</SectionLabel><SplitHeadline as="h1" lines={["Pick your", "corner."]} /></div>
        <div><p>Every interest has a board. Completed promotional bids determine position—not editorial preference.</p><EditorialLink href="/submit" variant="competition">Enter a category</EditorialLink></div>
      </header>
      <div className="shell category-index category-index--page">
        {categories.map((category, index) => {
          const childCount = subcategories.filter((subcategory) => subcategory.categoryId === category.id).length;
          return (
            <Link key={category.slug} href={`/category/${category.slug}`}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <strong>{category.name}</strong>
              <small>{category.description}</small>
              <em>{childCount ? `${childCount} corners` : "Open category"}</em>
              <AnimatedArrow />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
