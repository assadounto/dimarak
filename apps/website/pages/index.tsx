import { Site } from "../Site";
import { Hero, Showcase, Services, Benefits } from "../Sections";
import { Examples, Planner } from "../Interactive";
export default function Page() {
  return (
    <Site path="/">
      <Hero />
      <Showcase />
      <Services />
      <Benefits />
      <Examples />
      <Planner />
    </Site>
  );
}
