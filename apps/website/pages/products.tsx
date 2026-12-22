import { Site } from "../Site";
import { EmailProduct, LaunchProduct, Devices, Faq } from "../Sections";
import { Planner } from "../Interactive";
export default function Page() {
  return (
    <Site path="/products">
      <EmailProduct />
      <LaunchProduct />
      <Planner />
      <Devices />
      <Faq />
    </Site>
  );
}
