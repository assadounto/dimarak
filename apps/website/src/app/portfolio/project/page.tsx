import { searchMetadata } from "../../../lib/search";
import { CaseStudy } from "../../../components/Projects";
import { Site } from "../../../components/Site";

export const metadata = searchMetadata("/portfolio/project", {title:"Project · Case study",description:"View a selected Dimarak project and its solution."});
export default function Page(){
  return <Site path="/portfolio" cover={false}><CaseStudy slug="project"/></Site>;
}
