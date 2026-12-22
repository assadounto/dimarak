import { ArrowRight, Settings2 } from "lucide-react";
import type { Workspace, Product, Dialog } from "../types";
import { ProductIcon, Status } from "./ui";

type Props = {
  product: Product;
  busy: boolean;
  workspace: Workspace;
  openProduct: (product: Product, workspaceId: string) => Promise<void>;
  openDialog: (value: Dialog) => void;
};

function ProductCard({ product, busy, workspace, openProduct, openDialog }: Props) {
  return (
    <article className="product-card">
      <div className="product-card-top">
        <ProductIcon product={product} />
        <Status tone={product.enabled ? "green" : product.available ? "amber" : "neutral"}>
          {product.enabled ? "Enabled" : product.stage}
        </Status>
      </div>
      <div>
        <p className="product-category">{product.category}</p>
        <h3>{product.name}</h3>
        <p className="product-description">{product.description}</p>
      </div>
      <div className="product-card-actions">
        <button
          className="product-link"
          disabled={busy}
          onClick={() =>
            product.enabled && product.connected
              ? void openProduct(product, workspace.id)
              : openDialog({ type: "product", product })
          }
        >
          {product.enabled && product.connected
            ? "Open application"
            : product.enabled
              ? "Manage application"
              : "View application"}
          <ArrowRight size={15} />
        </button>
        {product.enabled && product.connected && (
          <button
            className="card-settings"
            aria-label={`Manage ${product.name}`}
            onClick={() => openDialog({ type: "product", product })}
          >
            <Settings2 size={16} />
          </button>
        )}
      </div>
    </article>
  );
}

type GridProps = Omit<Props, "product"> & { products: Product[]; catalog?: boolean };

export function ProductGrid({ products, catalog, ...actions }: GridProps) {
  return (
    <div className={catalog ? "product-grid catalog-grid" : "product-grid"}>
      {products.map((product) => (
        <ProductCard key={product.slug} product={product} {...actions} />
      ))}
    </div>
  );
}
