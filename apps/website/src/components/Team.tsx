"use client";

import { useEffect, useState } from "react";
import { MemberCard, type Member } from "../../../../packages/ui/MemberCard";
import { consoleUrl } from "../lib/content";

type Entry = {id:string; profile:Member; portrait:boolean};

export function Team() {
  const [members, setMembers] = useState<Entry[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(new URL("/api/team",consoleUrl), {
      credentials:"omit", cache:"no-store", signal:controller.signal
    }).then(async response=>{
      if (response.ok) {
        const rows = await response.json();
        if (Array.isArray(rows) && !controller.signal.aborted) setMembers(rows);
      }
    }).catch(()=>{ /* Keep the rest of About available if the directory is offline. */ });
    return ()=>controller.abort();
  },[]);
  useEffect(()=>{
    if (members.length && location.hash === "#team") document.getElementById("team")?.scrollIntoView();
  },[members]);
  if (!members.length) return null;
  return <section className="wrap team-section" id="team" aria-labelledby="team-heading">
    <small>Our team</small>
    <h2 id="team-heading">Meet the people behind Dimarak</h2>
    <div className="team-list">
      {members.map(({id,profile,portrait})=>
        <MemberCard key={id} person={{...profile, photo:portrait ? new URL("/api/team/"+id+"/photo",consoleUrl).href : ""}}/>)}
    </div>
  </section>;
}
