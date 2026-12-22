import { Site } from "../website/Site";
import { Hero, Showcase, Services, Benefits } from "../website/Sections";
import { Examples, Planner } from "../website/Interactive";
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
