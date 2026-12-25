import { Headphones,Wallet,ShieldCheck,BriefcaseBusiness } from "lucide-react";
import { Building2, Grid2X2, House, Settings2, Users, type LucideIcon } from "lucide-react";
import type { View } from "./types";

type NavItem = { id: View; label: string; icon: LucideIcon };

export const groups: { label: string; items: NavItem[] }[] = [
  {
    label: "Console",
    items: [
      { id: "overview", label: "Dashboard", icon: House },
      { id: "apps", label: "Application catalog", icon: Grid2X2 },
      { id: "projects", label: "My projects", icon: BriefcaseBusiness },
      { id: "billing", label: "Billing", icon: Wallet },
      { id: "support", label: "Support", icon: Headphones },
    ],
  },
  {
    label: "Management",
    items: [
      { id: "workspaces", label: "Workspaces", icon: Building2 },
      { id: "team", label: "Team & access", icon: Users },
      { id: "settings", label: "Account settings", icon: Settings2 },
      { id: "security", label: "Security", icon: ShieldCheck },
    ],
  },
];

export const nav = groups.flatMap((group) => group.items);
