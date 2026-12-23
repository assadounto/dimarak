import { Distribution, type DistributionGroup } from "../../../../../packages/ui/Distribution";
import type { Product } from "../types";

export function AppBreakdown({ products, onView }: { products: Product[]; onView: () => void }) {
  const groups: DistributionGroup[] = [
    { label: "Enabled", color: "azure", count: products.filter((p) => p.enabled).length },
    {
      label: "Available",
      color: "mint",
      count: products.filter((p) => p.available && !p.enabled).length,
    },
    {
      label: "Planned",
      color: "gold",
      count: products.filter((p) => !p.available && !p.enabled).length,
    },
  ];
  return (
    <Distribution
      groups={groups}
      title="App distribution"
      caption="Total apps"
      meta={
        <button className="detail" onClick={onView}>
          View catalog
        </button>
      }
    />
  );
}
