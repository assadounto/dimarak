import { Site } from "../../components/Site";
import { EmailGuide, LaunchGuide, Faq, Services } from "../../components/Sections";
import { pages } from "../../lib/content";

export const metadata = pages["/developers"];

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
