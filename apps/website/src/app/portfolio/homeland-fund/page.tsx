import { CaseStudy } from "../../../components/Projects";
import { Site } from "../../../components/Site";

export const metadata={title:"Homeland.Fund · Case study"};
export default function Page(){
  return <Site path="/portfolio" cover={false}><CaseStudy slug="homeland-fund"/></Site>;
}
