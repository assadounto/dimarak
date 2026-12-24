import "../../styles/business.css";
import { searchMetadata } from "../../lib/search";
import { ArrowUpRight, Building2, Code2, Cpu, Mail, Server } from "lucide-react";
import { Site } from "../../components/Site";
import { pages } from "../../lib/content";
import { offers, type Offer } from "../../lib/pricing";

export const metadata = searchMetadata("/pricing", pages["/pricing"]);
const icons={email:Mail,vps:Server,custom:Code2,hardware:Cpu,enterprise:Building2};
function OfferCard({id}:{id:Offer}){
  const offer=offers[id], Icon=icons[id];
  return <section className={"offer offer-"+id} id={id}>
    <div>
      <Icon className="offer-icon" aria-hidden="true"/>
      <h3>{offer.name}</h3><p>{offer.summary}</p>
    </div>
    <div>
      <strong>What to include</strong>
      <ul>{offer.factors.map(text=><li key={text}>{text}</li>)}</ul>
      <div className="offer-actions">
        <a className="pill" href={"/contact?project="+id+"#brief"}>{id==="enterprise"?"Talk to our team":id==="custom"||id==="hardware"?"Request a quote":"Ask about pricing"} <ArrowUpRight size={17}/></a>
        {id!=="enterprise"&&<a href={offer.link}>Explore {offer.name} →</a>}
      </div>
    </div>
  </section>;
}

export default function Page(){
  return <Site path="/pricing">
    <div className="wrap block" id="tools">
      <small>Developer products</small><h2>Which tool do you need?</h2>
      <div className="offer-pair"><OfferCard id="email"/><OfferCard id="vps"/></div>
      <p>VPS hosting is billed separately by your server provider.</p>
    </div>
    <div className="mist"><div className="wrap block" id="projects">
      <small>Engineering services</small><h2>Plan a project</h2>
      <div className="offer-pair"><OfferCard id="custom"/><OfferCard id="hardware"/></div>
    </div></div>
    <div className="wrap block"><OfferCard id="enterprise"/></div>
  </Site>;
}
