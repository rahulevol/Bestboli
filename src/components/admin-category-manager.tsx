"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Category, Subcategory } from "@/types/domain";

type TaxonomyKind = "category" | "subcategory";

interface TaxonomyPayload {
  kind: TaxonomyKind;
  id?: string;
  categoryId?: string;
  name: string;
  slug: string;
  description: string;
  displayOrder: number;
  active: boolean;
}

interface TaxonomyResponse {
  error?: string;
}

export interface AdminCategoryManagerProps {
  categories: Category[];
  subcategories: Subcategory[];
  className?: string;
}

function payloadFromForm(form: HTMLFormElement, kind: TaxonomyKind, id?: string): TaxonomyPayload {
  const formData = new FormData(form);
  const categoryId = String(formData.get("categoryId") || "").trim();
  return {
    kind,
    ...(id ? { id } : {}),
    ...(kind === "subcategory" && categoryId ? { categoryId } : {}),
    name: String(formData.get("name") || "").trim(),
    slug: String(formData.get("slug") || "").trim().toLowerCase(),
    description: String(formData.get("description") || "").trim(),
    displayOrder: Number(formData.get("displayOrder")),
    active: formData.get("active") === "on",
  };
}

export function AdminCategoryManager({
  categories,
  subcategories,
  className = "",
}: AdminCategoryManagerProps) {
  const router = useRouter();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const orderedCategories = categories.toSorted(
    (left, right) => left.displayOrder - right.displayOrder || left.name.localeCompare(right.name, "en-IN"),
  );
  const subcategoriesByCategory = new Map<string, Subcategory[]>();
  for (const subcategory of subcategories) {
    const entries = subcategoriesByCategory.get(subcategory.categoryId) || [];
    entries.push(subcategory);
    subcategoriesByCategory.set(subcategory.categoryId, entries);
  }
  for (const entries of subcategoriesByCategory.values()) {
    entries.sort((left, right) => left.displayOrder - right.displayOrder || left.name.localeCompare(right.name, "en-IN"));
  }

  const nextCategoryOrder = Math.min(10_000, Math.max(0, ...categories.map((category) => category.displayOrder + 10)));
  const nextSubcategoryOrder = Math.min(10_000, Math.max(0, ...subcategories.map((subcategory) => subcategory.displayOrder + 10)));

  async function saveTaxonomy(payload: TaxonomyPayload, busyIdentifier: string) {
    setBusyKey(busyIdentifier);
    setStatus("idle");
    setMessage(`Saving ${payload.name || payload.kind}…`);

    try {
      const response = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => ({}))) as TaxonomyResponse;
      if (!response.ok) throw new Error(result.error || "The taxonomy change could not be saved.");
      setStatus("success");
      setMessage(`${payload.name} was saved.`);
      router.refresh();
      return true;
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "The taxonomy change could not be saved.");
      return false;
    } finally {
      setBusyKey(null);
    }
  }

  async function createTaxonomy(event: React.FormEvent<HTMLFormElement>, kind: TaxonomyKind) {
    event.preventDefault();
    const form = event.currentTarget;
    const saved = await saveTaxonomy(payloadFromForm(form, kind), `new-${kind}`);
    if (saved) form.reset();
  }

  async function updateTaxonomy(event: React.FormEvent<HTMLFormElement>, kind: TaxonomyKind, id: string) {
    event.preventDefault();
    await saveTaxonomy(payloadFromForm(event.currentTarget, kind, id), `${kind}-${id}`);
  }

  return (
    <section
      className={`admin-category-manager${className ? ` ${className}` : ""}`}
      aria-label="Category and subcategory management"
      aria-busy={busyKey !== null}
    >
      <div className="admin-category-manager__create-grid">
        <form className="admin-category-manager__create-form" onSubmit={(event) => void createTaxonomy(event, "category")}>
          <fieldset disabled={busyKey !== null}>
            <legend>Add category</legend>
            <label>
              <span>Name</span>
              <input name="name" minLength={2} maxLength={100} required />
            </label>
            <label>
              <span>Slug</span>
              <input name="slug" minLength={2} maxLength={80} pattern="[a-z0-9-]+" placeholder="books" required />
            </label>
            <label>
              <span>Description</span>
              <textarea name="description" rows={3} maxLength={500} />
            </label>
            <label>
              <span>Display order</span>
              <input name="displayOrder" type="number" min="0" max="10000" step="1" defaultValue={nextCategoryOrder} required />
            </label>
            <label className="admin-category-manager__active-control">
              <input name="active" type="checkbox" defaultChecked />
              <span>Active</span>
            </label>
            <button className="admin-category-manager__save admin-category-manager__save--new" type="submit">
              {busyKey === "new-category" ? "Adding…" : "Add category"}
            </button>
          </fieldset>
        </form>

        <form className="admin-category-manager__create-form" onSubmit={(event) => void createTaxonomy(event, "subcategory")}>
          <fieldset disabled={busyKey !== null}>
            <legend>Add subcategory</legend>
            <label>
              <span>Parent category</span>
              <select name="categoryId" required defaultValue="">
                <option value="" disabled>Choose a category</option>
                {orderedCategories.map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Name</span>
              <input name="name" minLength={2} maxLength={100} required />
            </label>
            <label>
              <span>Slug</span>
              <input name="slug" minLength={2} maxLength={80} pattern="[a-z0-9-]+" placeholder="personal-finance" required />
            </label>
            <label>
              <span>Description</span>
              <textarea name="description" rows={3} maxLength={500} />
            </label>
            <label>
              <span>Display order</span>
              <input name="displayOrder" type="number" min="0" max="10000" step="1" defaultValue={nextSubcategoryOrder} required />
            </label>
            <label className="admin-category-manager__active-control">
              <input name="active" type="checkbox" defaultChecked />
              <span>Active</span>
            </label>
            <button className="admin-category-manager__save admin-category-manager__save--new" type="submit">
              {busyKey === "new-subcategory" ? "Adding…" : "Add subcategory"}
            </button>
          </fieldset>
        </form>
      </div>

      <div className="admin-category-manager__list">
        {orderedCategories.map((category) => {
          const categorySubcategories = subcategoriesByCategory.get(category.id) || [];
          return (
            <article className="admin-category-manager__category" key={category.id}>
              <form
                className="admin-category-manager__edit-form admin-category-manager__edit-form--category"
                onSubmit={(event) => void updateTaxonomy(event, "category", category.id)}
              >
                <fieldset disabled={busyKey !== null}>
                  <legend>Edit category: {category.name}</legend>
                  <label>
                    <span>Name</span>
                    <input name="name" defaultValue={category.name} minLength={2} maxLength={100} required />
                  </label>
                  <label>
                    <span>Slug</span>
                    <input name="slug" defaultValue={category.slug} minLength={2} maxLength={80} pattern="[a-z0-9-]+" required />
                  </label>
                  <label>
                    <span>Description</span>
                    <textarea name="description" defaultValue={category.description} rows={3} maxLength={500} />
                  </label>
                  <label>
                    <span>Display order</span>
                    <input name="displayOrder" type="number" min="0" max="10000" step="1" defaultValue={category.displayOrder} required />
                  </label>
                  <label className="admin-category-manager__active-control">
                    <input name="active" type="checkbox" defaultChecked={category.active} />
                    <span>Active (uncheck to disable)</span>
                  </label>
                  <button className="admin-category-manager__save" type="submit">
                    {busyKey === `category-${category.id}` ? "Saving…" : "Save category"}
                  </button>
                </fieldset>
              </form>

              <section className="admin-category-manager__subcategories" aria-label={`Subcategories in ${category.name}`}>
                <h3>{categorySubcategories.length} {categorySubcategories.length === 1 ? "subcategory" : "subcategories"}</h3>
                {categorySubcategories.length ? categorySubcategories.map((subcategory) => (
                  <form
                    className="admin-category-manager__edit-form admin-category-manager__edit-form--subcategory"
                    key={subcategory.id}
                    onSubmit={(event) => void updateTaxonomy(event, "subcategory", subcategory.id)}
                  >
                    <fieldset disabled={busyKey !== null}>
                      <legend>Edit subcategory: {subcategory.name}</legend>
                      <label>
                        <span>Parent category</span>
                        <select name="categoryId" defaultValue={subcategory.categoryId} required>
                          {orderedCategories.map((parent) => (
                            <option key={parent.id} value={parent.id}>{parent.name}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Name</span>
                        <input name="name" defaultValue={subcategory.name} minLength={2} maxLength={100} required />
                      </label>
                      <label>
                        <span>Slug</span>
                        <input name="slug" defaultValue={subcategory.slug} minLength={2} maxLength={80} pattern="[a-z0-9-]+" required />
                      </label>
                      <label>
                        <span>Description</span>
                        <textarea name="description" defaultValue={subcategory.description} rows={2} maxLength={500} />
                      </label>
                      <label>
                        <span>Display order</span>
                        <input name="displayOrder" type="number" min="0" max="10000" step="1" defaultValue={subcategory.displayOrder} required />
                      </label>
                      <label className="admin-category-manager__active-control">
                        <input name="active" type="checkbox" defaultChecked={subcategory.active} />
                        <span>Active (uncheck to disable)</span>
                      </label>
                      <button className="admin-category-manager__save" type="submit">
                        {busyKey === `subcategory-${subcategory.id}` ? "Saving…" : "Save subcategory"}
                      </button>
                    </fieldset>
                  </form>
                )) : (
                  <p className="admin-category-manager__empty">No subcategories yet.</p>
                )}
              </section>
            </article>
          );
        })}
      </div>

      {message ? (
        <p className={`admin-category-manager__message admin-category-manager__message--${status}`} role={status === "error" ? "alert" : "status"}>
          {message}
        </p>
      ) : null}
    </section>
  );
}
