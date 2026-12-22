import { Site } from "../Site";
import { Story, Banner, Process } from "../Sections";
import { Planner } from "../Interactive";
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
