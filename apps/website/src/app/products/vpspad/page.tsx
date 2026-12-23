import { searchMetadata } from "../../../lib/search";
import { ProductPage } from "../../../components/ProductPage";

export const metadata = searchMetadata("/products/vpspad", {
  title: "VPS Launchpad",
  description: "Deploy a GitHub project to your own VPS, import existing apps and manage domains. Explore a sample release and get started with VPS Launchpad.",
});

export default function Page() {
  return <ProductPage email={false} />;
}
