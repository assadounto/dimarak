import "../../styles/company.css";
import { searchMetadata } from "../../lib/search";
import { Site } from "../../components/Site";
import { Topics, Faq } from "../../components/Sections";
import { Brief } from "../../components/Brief";
import { pages } from "../../lib/content";

export const metadata = searchMetadata("/contact", pages["/contact"]);

export default function Page() {
  return (
    <Site path="/contact">
      <Brief />
      <Topics />
      <Faq />
    </Site>
  );
}
