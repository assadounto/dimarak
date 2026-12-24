import { searchMetadata } from "../lib/search";
import { Site } from "../components/Site";
import { Paths, Process, DeveloperLinks } from "../components/Home";
import { Hero, Showcase, Services, Benefits, Faq } from "../components/Sections";
import { Examples } from "../components/Interactive";
import { Planner } from "../components/Planner";
import { pages } from "../lib/content";

export const metadata = searchMetadata("/", { ...pages["/"], title: "Custom Software, Electronics & Developer Tools | Dimarak" });

export default function Page() {
  return (
    <Site path="/">
      <Hero />
      <Showcase />
      <Paths />
      <Services />
      <Examples />
      <Process />
      <Benefits />
      <DeveloperLinks />
      <Faq home />
      <Planner />
    </Site>
  );
}
