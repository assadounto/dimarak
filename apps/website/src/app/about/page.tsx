import { Site } from "../../components/Site";
import { Story, Banner, Process } from "../../components/Sections";
import { Planner } from "../../components/Interactive";
import { pages } from "../../lib/content";

export const metadata = pages["/about"];

export default function Page() {
  return (
    <Site path="/about">
      <Story />
      <Banner />
      <Process />
      <Planner />
    </Site>
  );
}
