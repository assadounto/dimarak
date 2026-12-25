"use client";
import {useEffect,useState} from "react";
import {Wallet,ReceiptText,ChartLine,CalendarDays,Download,ArrowLeft,ArrowRight,GripVertical} from "lucide-react";
import {DataTable} from "../../../../../packages/ui/Panel";
import {request} from "../request";

type Value={currency:string;amount:string};
type Card=Value&{updated:string;status:string;id:string;title:string;name:string;email:string;company:string;lane:string;followup:string;manager:string;total:number;revision:number;state:string};
export type Board={items:Card[];potential:Value[]};
export const lanes=["New","Contacted","Proposal","Won","Lost"];
export const fmt=(value:number|string,currency:string)=>currency+" "+(Number(value)/100).toLocaleString("en",{minimumFractionDigits:2,maximumFractionDigits:2});
export const projectLink=(id:string)=>"/admin?project="+id+"#projects";
const today=()=>new Date().toISOString().slice(0,10);
export function Pipeline({refresh}:{refresh:number}){
  const [query,search]=useState(""),[page,go]=useState(1),[version,update]=useState(0);
  const [data,set]=useState<Board>(),[error,report]=useState(""),[busy,wait]=useState(false),[over,hover]=useState("");
  useEffect(()=>{
    let current=true;
    const timer=setTimeout(()=>{
      request<Board>("/pipeline?"+new URLSearchParams({q:query,page:String(page)})).then(result=>{
        if(current){set(result);report("")}
      }).catch(e=>{if(current)report(e.message)});
    },query?220:0);
    return ()=>{current=false;clearTimeout(timer)};
  },[refresh,version,page,query]);
  async function move(card:Card,lane:string){
    if(busy||card.lane===lane)return;
    wait(true);
    try{
      await request("/projects/"+card.id,"POST",{staff:true,action:"move",revision:card.revision,lane});
      go(1);update(n=>n+1);
    }catch(e){report((e as Error).message)}
    finally{wait(false)}
  }
  return <section className="cp">
    <div className="cp-box cp-line">
      <div><h3>Open quotation value</h3><strong className="cp-total">{data?.potential.map(v=>fmt(v.amount,v.currency)).join(" · ")||"—"}</strong>
      <p>All active, unexpired proposals. Moving a card only updates the sales stage. Client approval and payment stay separate.</p></div>
      <a className="cp-link" href="#finance">View cash forecast <ArrowRight size={15}/></a>
    </div>
    <div className="cp-line board-tools">
      <label>Find a client or project<input type="search" value={query} onChange={e=>{search(e.target.value);go(1)}} maxLength={120} placeholder="Name, company or email"/></label>
      {(page>1||data?.items.some(c=>c.total>15))&&<div className="cp-actions"><button disabled={page===1} onClick={()=>go(page-1)}><ArrowLeft size={16}/>Previous</button>Page {page}
      <button disabled={!data?.items.some(c=>c.total>page*15)} onClick={()=>go(page+1)}>Next<ArrowRight size={16}/></button></div>}
    </div>
    {error&&<p className="cp-error" role="alert">{error}</p>}
    <p>Drag a card or choose a stage below its title. Each column shows up to 15 projects per page.</p>
    <div className="deal-board crm-lanes" aria-busy={busy}>
    {lanes.map(lane=>{
      const rows=data?.items.filter(c=>c.lane===lane)||[];
      return <section key={lane} data-over={over===lane} onDragOver={e=>{e.preventDefault();hover(lane)}} onDragLeave={()=>hover("")}
        onDrop={e=>{e.preventDefault();hover("");const card=data?.items.find(c=>c.id===e.dataTransfer.getData("application/x-dimarak-project"));if(card)void move(card,lane)}}>
        <h3>{lane} {rows.length>0&&<small>{rows[0].total}</small>}</h3>
        {!rows.length&&<p>{data?"No cards here":"Loading…"}</p>}
        {rows.map(c=><article key={c.id} draggable={!busy} onDragEnd={()=>hover("")} onDragStart={e=>e.dataTransfer.setData("application/x-dimarak-project",c.id)}>
          <a href={projectLink(c.id)}><GripVertical size={14}/>{c.title}</a>
          <p>{c.company||c.name}</p>
          {c.amount&&<strong>{fmt(c.amount,c.currency)} · {c.state}</strong>}
          <small>{c.manager||"Unassigned"}</small>
          {c.followup&&<small className={c.status!=="Closed"&&c.followup<=today()?"cp-due":""}>Follow up {c.followup}</small>}
          <select aria-label={"Sales stage for "+c.title} disabled={busy} value={lane} onChange={e=>move(c,e.target.value)}>{lanes.map(l=><option key={l}>{l}</option>)}</select>
        </article>)}
      </section>
    })}
    </div>
  </section>
}

type Line={id:string;enquiry:string;kind:string;day:string;category:string;description:string;amount:string};
type Report={entries:Line[];totals:{outstanding:string;overdue:string;scheduled:string};pending:{id:string;enquiry:string;due:string;amount:string;payment_ref:string;title:string;state:string}[]};
function csv(rows:unknown[][],name:string){
  const content=rows.map(row=>row.map(v=>{
    const text=String(v??"");
    return '"'+(/^[\s]*[=+@-]/.test(text)&&typeof v==="string"?"'":"")+text.replaceAll('"','""')+'"';
  }).join(",")).join("\r\n");
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob(["\ufeff"+content],{type:"text/csv;charset=utf-8"}));a.download=name+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
const financeIcons=[Wallet,ReceiptText,ChartLine,CalendarDays];
export function Finance({refresh}:{refresh:number}){
  const [currency,choose]=useState("GHS"),[period,month]=useState(today().slice(0,7)),[version,reload]=useState(0);
  const [data,set]=useState<Report>(),[error,report]=useState(""),[busy,wait]=useState(false);
  const [key,renew]=useState(()=>crypto.randomUUID());
  useEffect(()=>{
    let active=true;set(undefined);report("");
    if(!period)return;
    request<Report>("/finance?"+new URLSearchParams({currency,period})).then(r=>{if(active)set(r)}).catch(e=>{if(active)report(e.message)});
    return ()=>{active=false};
  },[currency,period,version,refresh]);
  async function save(body:object,form?:HTMLFormElement){
    if(busy)return;
    wait(true);report("");
    try{
      await request("/expenses","POST",body);
      if(form){form.reset();renew(crypto.randomUUID())}
      reload(n=>n+1);
    }catch(e){report((e as Error).message)}
    finally{wait(false)}
  }
  const amount=(n:number|string)=>fmt(n,currency);
  const total=(kind:string)=>data?.entries.filter(e=>e.kind===kind).reduce((sum,e)=>sum+Number(e.amount),0)||0;
  const income=total("Receipt"),cost=total("Expense");
  return <section className="cp">
    {error&&<p className="cp-error" role="alert">{error}</p>}
    <fieldset disabled={busy}>
      <div className="cp-line">
        <div className="cp-actions"><label>Report month<input type="month" min="2000-01" max="2099-12" value={period} onChange={e=>month(e.target.value)}/></label>
        <label>Currency<select value={currency} onChange={e=>choose(e.target.value)}>{["GHS","USD","GBP","EUR"].map(c=><option key={c}>{c}</option>)}</select></label></div>
        {data&&<button onClick={()=>csv([["Date","Type","Reference or category","Description","Currency","Amount"],...data.entries.map(r=>[r.day,r.kind,r.category,r.description,currency,Number(r.amount)/100*(r.kind==="Expense"?-1:1)])],"Dimarak-"+currency+"-"+period)}><Download size={16}/>Export month</button>}
      </div>
      {data&&<>
        <div className="cp-stats">{[["Received",income],["Expenses",cost],["Net cash flow",income-cost],["Due in selected month",data.totals.scheduled]].map(([label,n],i)=>{const Icon=financeIcons[i];return <div key={label}><Icon size={20}/>{label}<b>{amount(n)}</b></div>})}</div>
        <p>Monthly figures use confirmed payments and recorded expenses. Scheduled payments include invoices awaiting verification. Currencies are reported separately.</p>
        <details className="cp-box"><summary>Record an expense</summary>
          <form key={key} onSubmit={e=>{
            e.preventDefault();const form=e.currentTarget;
            void save({id:key,action:"add",currency,...Object.fromEntries(new FormData(form))},form);
          }}>
            <div className="cp-fields"><label>Date<input type="date" name="day" min={period+"-01"} max={period===today().slice(0,7)?today():new Date(Date.UTC(+period.slice(0,4),+period.slice(5),0)).toISOString().slice(0,10)} required/></label>
            <label>Category<input name="category" required maxLength={48} placeholder="Hosting"/></label>
            <label>Amount ({currency})<input type="number" min="0.01" step="0.01" required name="amount"/></label></div>
            <label>Description<input name="description" required maxLength={240}/></label>
            <button className="cp-primary" disabled={period>today().slice(0,7)}>Save expense</button>
          </form>
        </details>
        <article className="cp-box"><h3>Monthly transactions</h3>
          {!data.entries.length&&<p>No transactions in this period.</p>}
          {!!data.entries.length&&<DataTable columns={["Date","Transaction","Category","Amount","Actions"]}>
            {data.entries.map(r=><tr key={r.id}>
             <td>{r.day}</td><td>{r.enquiry?<a href={projectLink(r.enquiry)}>{r.description}</a>:r.description}<small>{r.kind}</small></td>
             <td>{r.category}</td><td><strong>{r.kind==="Expense"?"−":""}{amount(r.amount)}</strong></td>
             <td>{r.enquiry?<a href={projectLink(r.enquiry)}>View →</a>:<button onClick={()=>{if(window.confirm("Void this expense and remove it from totals?"))void save({action:"void",id:r.id})}}>Void</button>}</td>
            </tr>)}
          </DataTable>}
        </article>
        <article className="cp-box">
          <div className="cp-line"><div><h3>Outstanding across all months · {amount(data.totals.outstanding)}</h3><p>Overdue · {amount(data.totals.overdue)}</p></div>
          <button onClick={()=>csv([["Due","Project","Reference","Status","Currency","Balance"],...data.pending.map(r=>[r.due,r.title,r.payment_ref,r.state,currency,Number(r.amount)/100])],"Dimarak-outstanding-"+currency)}>Export balances</button></div>
          {data.pending.length?<DataTable columns={["Project","Reference","Due","Status","Balance"]}>
           {data.pending.map(r=><tr key={r.id}><td><a href={projectLink(r.enquiry)}>{r.title}</a></td><td>{r.payment_ref}</td><td>{r.due}</td><td><span className="cp-tag" data-state={r.state}>{r.state}</span></td><td><strong>{amount(r.amount)}</strong></td></tr>)}
          </DataTable>:<p>No outstanding balances in {currency}.</p>}
        </article>
      </>}
    </fieldset>
  </section>
}
