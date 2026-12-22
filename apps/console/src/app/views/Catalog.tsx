import { Search, ShieldCheck } from "lucide-react";
import type { ConsoleProps, Product } from "../types";
import { Empty, Heading } from "../components/ui";
import { ProductGrid } from "../components/ProductCard";

type Props = Pick<ConsoleProps, "data" | "workspace" | "busy" | "openDialog" | "openProduct"> & {
  filtered: Product[];
  category: string;
  search: string;
  setCategory: (value: string) => void;
  setSearch: (value: string) => void;
};

export function Catalog({
  data,
  workspace,
  filtered,
  busy,
  category,
  search,
  openDialog,
  openProduct,
  setCategory,
  setSearch,
}: Props) {
  return (
    <>
      <Heading
        title="Application catalog"
        description="Discover and enable Dimarak products for your workspace."
      />
      <div className="filter-bar">
        <label className="search-input">
          <Search size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search applications"
            aria-label="Search applications"
          />
        </label>
        <select
          aria-label="Filter application category"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          {["All applications", ...new Set(data.products.map((product) => product.category))].map(
            (item) => (
              <option key={item}>{item}</option>
            ),
          )}
        </select>
        <span>{filtered.length} applications</span>
      </div>
      <ProductGrid
        catalog
        products={filtered}
        busy={busy}
        workspace={workspace}
        openProduct={openProduct}
        openDialog={openDialog}
      />
      {!filtered.length && (
        <Empty icon={Search} title="No matching applications">
          Try a different search or category.
        </Empty>
      )}
      <section className="panel catalog-note">
        <ShieldCheck size={23} />
        <div>
          <h3>Workspace access</h3>
          <p>
            Product previews can be enabled by workspace owners. Product account integration will be
            connected as each service is developed.
          </p>
        </div>
      </section>
    </>
  );
}
