import "../../styles/developers.css";
import { searchMetadata } from "../../lib/search";
import { Site } from "../../components/Site";
import { DeveloperPortal } from "../../components/DeveloperPortal";
import { pages } from "../../lib/content";

export const metadata = searchMetadata("/developers", pages["/developers"]);

export default function Page() {
  return (
    <Site path="/developers">
      <DeveloperPortal />
    </Site>
  );
}
