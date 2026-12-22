import { Site } from "../components/Site";
import { Hero, Showcase, Services, Benefits } from "../components/Sections";
import { Examples, Planner } from "../components/Interactive";
import { pages } from "../lib/content";

export const metadata = { ...pages["/"], title: "Home | Dimarak" };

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
