import "../../styles/company.css";
import "../../styles/business.css";
import { searchMetadata } from "../../lib/search";
import { Site } from "../../components/Site";
import { Portfolio } from "../../components/Portfolio";
import { Banner, Process } from "../../components/Sections";
import { Team } from "../../components/Team";
import "../../../../../packages/ui/member-card.css";
import { Planner } from "../../components/Planner";
import { pages } from "../../lib/content";

export const metadata = searchMetadata("/about", pages["/about"]);

export default function Page() {
  return (
    <Site path="/about">
      <Portfolio />
      <Team />
      <Banner />
      <Process />
      <Planner />
    </Site>
  );
}
