import { searchMetadata } from "../../lib/search";
import { Site } from "../../components/Site";
import { Projects } from "../../components/Projects";
import { pages } from "../../lib/content";

export const metadata = searchMetadata("/portfolio", pages["/portfolio"]);

export default function Page(){
  return <Site path="/portfolio"><div className="wrap block work-show" id="work">
    <small>From the studio</small><h2>Case studies</h2><Projects/>
  </div></Site>;
}
