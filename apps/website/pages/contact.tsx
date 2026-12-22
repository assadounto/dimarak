import { Site } from "../Site";
import { Topics, Faq } from "../Sections";
import { Brief } from "../Interactive";
export default function Page() {
  return (
    <Site path="/contact">
      <Brief />
      <Topics />
      <Faq />
    </Site>
  );
}
