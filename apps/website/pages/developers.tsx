import { Site } from "../Site";
import { EmailGuide, LaunchGuide, Faq, Services } from "../Sections";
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
