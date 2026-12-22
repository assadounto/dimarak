import { Site } from "../website/Site";
import { Expertise, Process } from "../website/Sections";
import { Planner } from "../website/Interactive";
export default function Page() {
  return (
    <Site path="/services">
      <Expertise />
      <Planner />
      <Process />
    </Site>
  );
}
