import { searchMetadata } from "../../lib/search";
import { Site } from "../../components/Site";
import { EmailProduct, LaunchProduct, Devices, Faq } from "../../components/Sections";
import { Planner } from "../../components/Interactive";
import { pages } from "../../lib/content";

export const metadata = searchMetadata("/products", pages["/products"]);

export default function Page() {
  return (
    <Site path="/products">
      <EmailProduct />
      <LaunchProduct />
      <Devices />
      <Planner />
      <Faq />
    </Site>
  );
}
