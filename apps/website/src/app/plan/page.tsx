import "../../styles/company.css";
import "../../styles/planner.css";
import { Site } from "../../components/Site";
import { ProjectWizard } from "../../components/ProjectWizard";
import { searchMetadata } from "../../lib/search";

export const metadata = searchMetadata("/plan", {
  title:"Plan your project",
  description:"Build a project brief for custom software, automation or electronics. Save drafts in this browser, resume later and download or send your plan to Dimarak."
});

export default function Page() {
  return <Site path="/plan" cover={false}><ProjectWizard/></Site>;
}
