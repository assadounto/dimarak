import "../../styles/trust.css";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Building2, Cookie, FileCheck2, FileText, Fingerprint, LockKeyhole, Mail, MapPin, Phone, ReceiptText, ShieldCheck } from "lucide-react";
import { Site } from "../../components/Site";
import { PrintPolicy } from "../../components/PrintPolicy";
import { contact } from "../../lib/content";
import { searchMetadata } from "../../lib/search";
import { business, keys, policies, type PolicyKey } from "../../lib/trust";

const icons = {privacy:Fingerprint,terms:FileText,cookies:Cookie,"acceptable-use":ShieldCheck,
  refunds:ReceiptText,"data-processing":FileCheck2,security:LockKeyhole,company:Building2};
const hub = {title:"Trust Center", intro:"Explore how Dimarak handles personal data, protects workspace access and works with you on software and electronics projects."};
const groups: [string,PolicyKey[]][] = [
  ["Data and security",["privacy","cookies","data-processing","security"]],
  ["Working with Dimarak",["terms","acceptable-use","refunds","company"]]
];
type Props = {params: Promise<{policy:string}>};
export const dynamicParams = false;
export function generateStaticParams(){
  return ["trust",...keys].map(policy=>({policy}));
}
function resolve(slug:string){
  if(slug==="trust")return slug;
  if(Object.hasOwn(policies,slug))return slug as PolicyKey;
  notFound();
}
export async function generateMetadata({params}:Props){
  const id=resolve((await params).policy);
  const data=id==="trust"?hub:policies[id];
  return searchMetadata("/"+id,{title:data.title,description:data.intro});
}

function ContactBlock(){
  return <address className="trust-address">
    <strong>{business.name}</strong>
    <span><MapPin/>{business.address}</span>
    <a href={"tel:"+business.phone}><Phone/>{business.displayPhone}</a>
    <a href={"mailto:"+contact}><Mail/>{contact}</a>
  </address>;
}

function Directory(){
  return <div className="trust-wrap directory">
    {groups.map(([heading,items])=><section key={heading}>
      <h2>{heading}</h2>
      <div className="trust-grid">
        {items.map(id=>{
          const Icon=icons[id];
          return <a key={id} href={"/"+id} className="policy-card">
            <span className="trust-icon"><Icon/></span>
            <div><h3>{policies[id].title}</h3><p>{policies[id].intro}</p></div>
            <ArrowUpRight aria-hidden="true"/>
          </a>;
        })}
      </div>
    </section>)}
    <div className="trust-help">
      <div><h2>Have a question?</h2><p>Use our contact form for general enquiries. For a private report, follow our <a href="/security">security reporting guide</a>.</p>
        <a className="trust-button" href="/contact#brief">Contact us <ArrowUpRight/></a>
      </div>
      <ContactBlock/>
    </div>
  </div>;
}

function DocumentBody({id}:{id:PolicyKey}){
  const {sections,subject,action}=policies[id];
  return <div className="trust-wrap trust-document">
    <nav aria-label="On this page" className="policy-index">
      <strong>On this page</strong>
      {sections.map(([key,title],i)=><a href={"#"+key} key={key}><span>0{i+1}</span>{title}</a>)}
      <PrintPolicy/>
    </nav>
    <div className="policy-copy">
      {id==="company"&&<ContactBlock/>}
      {sections.map(([key,title,first,second],i)=><section key={key} id={key}>
        <h2><span aria-hidden="true">0{i+1}</span>{title}</h2>
        <p>{first}</p>{second&&<p>{second}</p>}
        {key==="rights"&&id==="privacy"&&<a className="policy-source" href="https://dataprotection.org.gh/">Ghana Data Protection Commission <ArrowUpRight/></a>}
      </section>)}
      <div className="policy-contact">
        {id!=="company"&&<ContactBlock/>}
        <a className="trust-button" href={"mailto:"+contact+"?subject="+encodeURIComponent(subject)}>{action}<Mail/></a>
        {id==="company"&&<a className="policy-source" href="/contact#brief">Open the enquiry form <ArrowUpRight/></a>}
      </div>
      <a href="/trust" className="policy-return"><ArrowLeft/>All policies and company information</a>
    </div>
  </div>;
}

export default async function Page({params}:Props){
  const id=resolve((await params).policy);
  const center=id==="trust";
  const data=center?hub:policies[id];
  return <Site path="/trust" cover={false}>
    <div className={"trust-hero"+(center?" trust-center":"")}>
      <div className="trust-wrap">
        <div className="trust-heading">
          {center?<small>Dimarak Limited Company</small>:<a href="/trust"><ArrowLeft/>Trust Center</a>}
          <h1>{data.title}</h1>
          <p>{data.intro}</p>
          {center?<div className="trust-actions"><a href="/security#report">Report a security issue <ArrowUpRight/></a><a href="/data-processing#review">Request a DPA <ArrowUpRight/></a></div>:
            <time dateTime={business.updated}>Last updated {new Date(business.updated).toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})}</time>}
        </div>
        <div className="trust-emblem" aria-hidden="true">
          <div/><div/><div/>
          <ShieldCheck strokeWidth={1.15}/>
          <span><Fingerprint/></span><span><LockKeyhole/></span>
        </div>
      </div>
    </div>
    {center?<Directory/>:<DocumentBody id={id}/>}
  </Site>;
}
