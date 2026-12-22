import { Site } from "../website/Site";
import { Story, Banner, Process } from "../website/Sections";
import { Planner } from "../website/Interactive";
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
