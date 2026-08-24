import type { Metadata } from "next";
import Link from "next/link";
import { AdminCategoryManager } from "@/components/admin-category-manager";
import { getAdminTaxonomy } from "@/lib/data/category-admin";

export const metadata: Metadata = {
  title: "Category management",
  description: "Protected Best Boli category and subcategory administration.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AdminCategoriesPage() {
  const { categories, subcategories } = await getAdminTaxonomy();

  return (
    <div className="shell admin-page admin-categories-page">
      <nav className="admin-page__back-nav" aria-label="Administration navigation">
        <Link href="/admin">← Admin overview</Link>
        <Link href="/admin/payments">Review payments</Link>
      </nav>

      <header className="admin-heading">
        <div>
          <span className="eyebrow">Protected operations</span>
          <h1>Categories and subcategories</h1>
          <p>Control the marketplace taxonomy without deleting historical listing relationships.</p>
        </div>
      </header>

      <aside className="admin-categories-page__guidance" role="note" aria-label="Category management guidance">
        <h2>Disable and reorder safely</h2>
        <p>
          Lower display-order numbers appear first. Use distinct whole numbers to make future reordering easier. Unchecking Active disables an item instead of deleting it, preserving existing listing and audit relationships while removing it from active public choices.
        </p>
        <p>Save each category or subcategory explicitly after changing its name, slug, parent, order, or active state.</p>
      </aside>

      <AdminCategoryManager categories={categories} subcategories={subcategories} />
    </div>
  );
}
