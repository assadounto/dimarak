import { searchMetadata } from "../../../lib/search";
import { CaseStudy } from "../../../components/Projects";
import { Site } from "../../../components/Site";

export const metadata = searchMetadata("/portfolio/xonbay", {title:"Xonbay · Case study",description:"Explore Dimarak’s work on Xonbay, with desktop and mobile website previews."});
export default function Page(){
  return <Site path="/portfolio" cover={false}><CaseStudy slug="xonbay"/></Site>;
}
