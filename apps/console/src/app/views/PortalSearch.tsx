"use client";
import {useEffect,useRef,useState} from "react";
import {Search,ChevronRight,X} from "lucide-react";

export function PortalSearch({pages,current,groupName,base=""}:{base?:string;current?:string;groupName?:(id:string)=>string;pages:ReadonlyArray<readonly [string,string,...unknown[]]>}){
 const ref=useRef<HTMLDialogElement>(null);
 const [q,search]=useState("");
 const [index,select]=useState(0);
 const words=q.trim().toLowerCase().split(/\s+/);
 const matches=pages.filter(([id,title])=>{
   const text=[id,title,groupName?.(id)].join(" ").toLowerCase();
   return words.every(word=>text.includes(word));
 });
 function move(step:number){
   if(!matches.length)return;
   const next=(index+step+matches.length)%matches.length;
   select(next);
   ref.current?.querySelectorAll("a")[next]?.scrollIntoView({block:"nearest"});
 }
 function open(){
   search("");select(0);
   ref.current?.showModal();
   ref.current?.scrollTo(0,0);
   ref.current?.querySelector("input")?.focus();
 }
 useEffect(()=>{
   function key(e:KeyboardEvent){
     if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"&&!ref.current?.closest("[inert]")&&!document.querySelector("dialog[open]")){
       e.preventDefault();open();
     }
   }
   window.addEventListener("keydown",key);
   return ()=>window.removeEventListener("keydown",key);
 },[]);
 return <>
  <button type="button" className="portal-find" aria-label="Search pages" aria-keyshortcuts="Control+k Meta+k" onClick={open}><Search size={16}/><span>Search pages</span><kbd>Ctrl K</kbd></button>
  <dialog className="directory-dialog portal-results" ref={ref} aria-label="Find a page">
   <div><Search size={18}/><input value={q} role="combobox" aria-expanded="true" aria-controls="portal-options" aria-activedescendant={matches.length?"portal-result-"+index:undefined}
          onChange={e=>{select(0);search(e.target.value);ref.current?.scrollTo(0,0)}} aria-label="Page name" placeholder="Search pages" type="search" onKeyDown={e=>{
     if(e.key==="Escape"){e.preventDefault();ref.current?.close();return}
     if(e.nativeEvent.isComposing)return;
     if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();move(e.key==="ArrowDown"?1:-1)}
     if(e.key==="Enter"){e.preventDefault();ref.current?.querySelectorAll("a")[index]?.click()}
   }}/><button aria-label="Close" onClick={()=>ref.current?.close()}><X size={18}/></button></div>
   {!matches.length&&<p>No matching pages</p>}
   <div id="portal-options" role="listbox" aria-label="Pages">
    {matches.map(([id,label],i)=><a role="option" id={"portal-result-"+i} aria-selected={i===index} tabIndex={-1} href={base+"#"+id} key={id} onClick={()=>ref.current?.close()}>
      <span>{label}{groupName&&<small>{groupName(id)}</small>}</span>
      {id===current?<small>Current page</small>:<ChevronRight size={16}/>}
    </a>)}
   </div>
  </dialog>
 </>
}
