import { Site } from "../website/Site";
import { Topics, Faq } from "../website/Sections";
import { Brief } from "../website/Interactive";
export default function Page() {
  return (
    <Site path="/contact">
      <Brief />
      <Topics />
      <Faq />
    </Site>
  );
}
