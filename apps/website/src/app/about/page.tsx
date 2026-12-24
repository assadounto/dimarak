import "../../styles/company.css";
import "../../styles/business.css";
import { searchMetadata } from "../../lib/search";
import { Site } from "../../components/Site";
import { Portfolio } from "../../components/Portfolio";
import { Team } from "../../components/Team";
import "../../../../../packages/ui/member-card.css";
import { Planner } from "../../components/Planner";
import { pages } from "../../lib/content";

export const metadata = searchMetadata("/about", pages["/about"]);

export default function Page() {
  return (
    <Site path="/about">
      <Portfolio />
      <Team />
      <section className="about-process block" id="process" aria-labelledby="process-heading">
        <div className="wrap">
          <small>How we work</small>
          <h2 id="process-heading">From the first sketch to handover</h2>
          <div className="process-cards">
            {[
              ["sketch","Define the problem","Show us the task that slows you down. We map the steps with your team and agree on what a good result looks like."],
              ["prototype","Test a prototype","We build a working screen or circuit and try it with the people who’ll use it. Their feedback shapes the next version."],
              ["handover","Launch together","We check the finished system, train your team and hand over the documentation with a plan for ongoing support."],
            ].map(([art,title,detail],index) =>
              <article key={art}>
                <img src={"/assets/step-"+art+".svg"} alt="" width="360" height="224" loading="lazy" decoding="async"/>
                <div><span>0{index+1}</span><h3>{title}</h3><p>{detail}</p></div>
              </article>
            )}
          </div>
          <a href="/contact#brief" className="pill">Start a project →</a>
        </div>
      </section>
      <Planner />
    </Site>
  );
}
