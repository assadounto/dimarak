import { Site } from "../website/Site";
import { EmailGuide, LaunchGuide, Faq, Services } from "../website/Sections";
export default function Page() {
  return (
    <Site path="/developers">
      <EmailGuide />
      <LaunchGuide />
      <Faq />
      <Services />
    </Site>
  );
}
