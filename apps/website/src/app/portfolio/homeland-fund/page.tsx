import { searchMetadata } from "../../../lib/search";
import { CaseStudy } from "../../../components/Projects";
import { Site } from "../../../components/Site";

export const metadata = searchMetadata("/portfolio/homeland-fund", {title:"Homeland.Fund · Case study",description:"Explore the brief and solution behind Homeland.Fund, with desktop and mobile previews."});
export default function Page(){
  return <Site path="/portfolio" cover={false}><CaseStudy slug="homeland-fund"/></Site>;
}
