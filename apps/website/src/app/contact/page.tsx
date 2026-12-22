import { Site } from "../../components/Site";
import { Topics, Faq } from "../../components/Sections";
import { Brief } from "../../components/Interactive";
import { pages } from "../../lib/content";

export const metadata = pages["/contact"];

export default function Page() {
  return (
    <Site path="/contact">
      <Brief />
      <Topics />
      <Faq />
    </Site>
  );
}
