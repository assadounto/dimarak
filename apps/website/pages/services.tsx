import { Site } from "../Site";
import { Expertise, Process } from "../Sections";
import { Planner } from "../Interactive";
export default function Page() {
  return (
    <Site path="/services">
      <Expertise />
      <Planner />
      <Process />
    </Site>
  );
}
