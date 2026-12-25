"use client";
import {useEffect,useRef,useState} from "react";
import {Search,ChevronRight,X} from "lucide-react";

export function PortalSearch({pages}:{pages:ReadonlyArray<readonly [string,string,...unknown[]]>}){
 const ref=useRef<HTMLDialogElement>(null);
 const [q,search]=useState("");
 const matches=pages.filter(([,title])=>title.toLowerCase().includes(q.toLowerCase().trim()));
 function open(){
   search("");
   ref.current?.showModal();
   ref.current?.querySelector("input")?.focus();
 }
 useEffect(()=>{
   function key(e:KeyboardEvent){
     if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"&&!document.querySelector("dialog[open]")){
       e.preventDefault();open();
     }
   }
   window.addEventListener("keydown",key);
   return ()=>window.removeEventListener("keydown",key);
 },[]);
 return <>
  <button type="button" className="portal-find" aria-label="Search pages" aria-keyshortcuts="Control+k Meta+k" onClick={open}><Search size={16}/><span>Search pages</span><kbd>Ctrl K</kbd></button>
  <dialog className="directory-dialog portal-results" ref={ref} aria-label="Find a page">
   <div><Search size={18}/><input value={q} onChange={e=>search(e.target.value)} aria-label="Page name" placeholder="Search pages" type="search" onKeyDown={e=>{
     if(e.key==="Escape"){e.preventDefault();ref.current?.close();return}
     if(e.key==="Enter"&&!e.nativeEvent.isComposing)ref.current?.querySelector("a")?.click()
   }}/><button aria-label="Close" onClick={()=>ref.current?.close()}><X size={18}/></button></div>
   {!matches.length&&<p>No matching pages</p>}
   {matches.map(([id,label])=><a href={"#"+id} key={id} onClick={()=>ref.current?.close()}>{label}<ChevronRight size={16}/></a>)}
  </dialog>
 </>
}
