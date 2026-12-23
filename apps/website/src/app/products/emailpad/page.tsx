import { searchMetadata } from "../../../lib/search";
import { ProductPage } from "../../../components/ProductPage";

export const metadata = searchMetadata("/products/emailpad", {
  title: "EmailPad",
  description: "Send receipts, verification emails and password resets from your domain. Explore delivery events and learn how to get started with EmailPad.",
});

export default function Page() {
  return <ProductPage email={true} />;
}
