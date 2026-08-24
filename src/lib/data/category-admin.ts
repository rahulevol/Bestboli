import { getServiceClient, hasDatabaseConfig } from "@/lib/data/public-repository";
import { categories as configuredCategories, subcategories as configuredSubcategories } from "@/config/categories";
import type { Category, Subcategory } from "@/types/domain";

export async function getAdminTaxonomy(): Promise<{ categories: Category[]; subcategories: Subcategory[] }> {
  if (!hasDatabaseConfig()) {
    return {
      categories: [...configuredCategories].sort((a, b) => a.displayOrder - b.displayOrder),
      subcategories: [...configuredSubcategories].sort((a, b) => a.displayOrder - b.displayOrder),
    };
  }
  const client = getServiceClient();
  const [categoryResult, subcategoryResult] = await Promise.all([
    client.from("categories").select("*").order("display_order").order("name"),
    client.from("subcategories").select("*").order("display_order").order("name"),
  ]);
  if (categoryResult.error) throw new Error(`Admin category query failed: ${categoryResult.error.message}`);
  if (subcategoryResult.error) throw new Error(`Admin subcategory query failed: ${subcategoryResult.error.message}`);
  return {
    categories: (categoryResult.data || []).map((row) => ({
      id: String(row.id), slug: String(row.slug), name: String(row.name), description: String(row.description || ""),
      icon: row.icon ? String(row.icon) : null, displayOrder: Number(row.display_order || 0), active: row.active !== false,
      createdAt: String(row.created_at),
    })),
    subcategories: (subcategoryResult.data || []).map((row) => ({
      id: String(row.id), categoryId: String(row.category_id), slug: String(row.slug), name: String(row.name),
      description: String(row.description || ""), displayOrder: Number(row.display_order || 0), active: row.active !== false,
      createdAt: String(row.created_at),
    })),
  };
}

export async function mutateTaxonomy(input: {
  kind: "category" | "subcategory";
  id?: string;
  categoryId?: string;
  name: string;
  slug: string;
  description?: string;
  displayOrder: number;
  active: boolean;
  adminIdentity: string;
}) {
  if (!hasDatabaseConfig()) throw new Error("Database configuration is required for taxonomy management.");
  const slug = input.slug.trim().toLowerCase();
  if (!/^[a-z0-9-]{2,80}$/.test(slug)) throw new Error("Slug must contain only lowercase letters, numbers, and hyphens.");
  const name = input.name.trim();
  if (name.length < 2 || name.length > 100) throw new Error("Name must be between 2 and 100 characters.");
  if (!Number.isSafeInteger(input.displayOrder) || input.displayOrder < 0 || input.displayOrder > 10_000) throw new Error("Display order is invalid.");
  if (input.kind === "subcategory") {
    if (!input.categoryId) throw new Error("A parent category is required.");
  }
  const client = getServiceClient();
  const { data, error } = await client.rpc("mutate_marketplace_taxonomy", {
    p_kind: input.kind,
    p_id: input.id ?? null,
    p_category_id: input.kind === "subcategory" ? input.categoryId ?? null : null,
    p_name: name,
    p_slug: slug,
    p_description: input.description?.trim() || "",
    p_display_order: input.displayOrder,
    p_active: input.active,
    p_admin_identity: input.adminIdentity,
  });
  if (error) throw new Error(`Taxonomy update failed: ${error.message}`);
  return data;
}
