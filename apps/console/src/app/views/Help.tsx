import {ArrowRight,Building2,Grid2X2,Headphones,ShieldCheck,Users,UserRound} from "lucide-react";
import type { View } from "../types";
import { Heading } from "../components/ui";

const guides = [
  ["settings", UserRound, "Personal profile", "Update the display name your teammates see.", "Account settings"],
  ["workspaces", Building2, "Workspaces", "Keep projects and team access separate for each business.", "Manage workspaces"],
  ["apps", Grid2X2, "Applications", "Find EmailPad and VPS Launchpad in your workspace.", "Browse applications"],
  ["team", Users, "Team access", "Review roles and invitations for the current workspace.", "View team"],
  ["security", ShieldCheck, "Account security", "Check recent sign-ins and manage active sessions.", "Review security"],
  ["support", Headphones, "Get help", "Open a ticket or follow up on an existing request.", "Support centre"],
] as const;

export function Help({ navigate }: {navigate: (view:View)=>void}) {
  return <>
    <Heading title="Using the console" description="Choose what you want to do in Dimarak Apps." />
    <div className="help-grid">
      {guides.map(([view,Icon,title,body,action])=>
        <section className="panel" key={view}>
          <Icon size={22}/><h2>{title}</h2><p>{body}</p>
          <button onClick={()=>navigate(view)}>{action}<ArrowRight size={16}/></button>
        </section>)}
    </div>
  </>;
}
