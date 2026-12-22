import { Site } from "../website/Site";
import { EmailProduct, LaunchProduct, Devices, Faq } from "../website/Sections";
import { Planner } from "../website/Interactive";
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
