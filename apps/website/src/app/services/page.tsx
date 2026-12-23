import { searchMetadata } from "../../lib/search";
import { Site } from "../../components/Site";
import { Expertise, Process } from "../../components/Sections";
import { Planner } from "../../components/Interactive";
import { pages } from "../../lib/content";

export const metadata = searchMetadata("/services", pages["/services"]);

export default function Page() {
  return (
    <Site path="/services">
      <Expertise />
      <Planner />
      <Process />
    </Site>
  );
}
