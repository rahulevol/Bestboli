import Form from "next/form";
import Link from "next/link";
import { minorToUnits } from "@/lib/money";
import type { Category, ListingType, MarketplaceFilters as FilterValues, Subcategory } from "@/types/domain";

const listingTypeOptions = [
  ["product", "Products"],
  ["brand", "Brands"],
  ["website", "Websites"],
  ["app", "Apps"],
  ["service", "Services"],
  ["creator", "Creators"],
  ["other", "Other"],
] as const satisfies ReadonlyArray<readonly [ListingType, string]>;

const sortOptions = [
  ["highest-bid", "Highest sponsored bid"],
  ["today", "Top today"],
  ["trending", "Trending"],
  ["newest", "Newest"],
  ["most-clicked", "Most clicked"],
] as const satisfies ReadonlyArray<readonly [NonNullable<FilterValues["sort"]>, string]>;

export interface MarketplaceFiltersProps {
  action?: string;
  filters?: FilterValues;
  categories: Category[];
  subcategories?: Subcategory[];
  className?: string;
}

export function MarketplaceFilters({
  action = "/discover",
  filters = {},
  categories,
  subcategories = [],
  className = "",
}: MarketplaceFiltersProps) {
  const activeCategories = categories.filter((category) => category.active);
  const activeSubcategories = subcategories.filter((subcategory) => subcategory.active);
  const categoryNames = new Map(activeCategories.map((category) => [category.id, category.name]));

  return (
    <Form
      className={`marketplace-filters${className ? ` ${className}` : ""}`}
      action={action}
      scroll={false}
      aria-label="Filter marketplace listings"
    >
      <div className="marketplace-filters__search">
        <label>
          <span>Search</span>
          <input
            id="board-search"
            type="search"
            name="query"
            defaultValue={filters.query || ""}
            placeholder="Search the board..."
            autoComplete="off"
            aria-label="Search the board"
            aria-keyshortcuts="/"
          />
          <kbd aria-hidden="true">/</kbd>
        </label>
      </div>

      <div className="marketplace-filters__selects">
        <label>
          <span>Category</span>
          <select name="categorySlug" defaultValue={filters.categorySlug || ""}>
            <option value="">All categories</option>
            {activeCategories.map((category) => (
              <option key={category.id} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Subcategory</span>
          <select name="subcategorySlug" defaultValue={filters.subcategorySlug || ""}>
            <option value="">All subcategories</option>
            {activeSubcategories.map((subcategory) => {
              const categoryName = categoryNames.get(subcategory.categoryId);
              return (
                <option key={subcategory.id} value={subcategory.slug}>
                  {subcategory.name}{categoryName ? ` — ${categoryName}` : ""}
                </option>
              );
            })}
          </select>
        </label>

        <label>
          <span>Listing type</span>
          <select name="listingType" defaultValue={filters.listingType || ""}>
            <option value="">All listing types</option>
            {listingTypeOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Sort by</span>
          <select name="sort" defaultValue={filters.sort || "highest-bid"}>
            {sortOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="marketplace-filters__price">
        <legend>Price <small>({process.env.BID_CURRENCY || "INR"})</small></legend>
        <label>
          <span>Minimum price</span>
          <input
            type="number"
            name="minPrice"
            min="0"
            step="1"
            inputMode="numeric"
            defaultValue={filters.minPrice === undefined ? "" : minorToUnits(filters.minPrice)}
            placeholder="Minimum"
          />
        </label>
        <label>
          <span>Maximum price</span>
          <input
            type="number"
            name="maxPrice"
            min="0"
            step="1"
            inputMode="numeric"
            defaultValue={filters.maxPrice === undefined ? "" : minorToUnits(filters.maxPrice)}
            placeholder="Maximum"
          />
        </label>
      </fieldset>

      <label className="marketplace-filters__verified">
        <input type="checkbox" name="verified" value="true" defaultChecked={filters.verified === true} />
        <span>Verified listings only</span>
      </label>

      <div className="marketplace-filters__actions">
        <button type="submit">Show Results</button>
        <Link href={action}>Reset</Link>
      </div>
    </Form>
  );
}
