import { Building2, Grid2X2, House, Settings2, Users, type LucideIcon } from "lucide-react";
import type { View } from "./types";

type NavItem = { id: View; label: string; icon: LucideIcon };

export const groups: { label: string; items: NavItem[] }[] = [
  {
    label: "CONSOLE",
    items: [
      { id: "overview", label: "Console home", icon: House },
      { id: "apps", label: "Application catalog", icon: Grid2X2 },
    ],
  },
  {
    label: "MANAGEMENT",
    items: [
      { id: "workspaces", label: "Workspaces", icon: Building2 },
      { id: "team", label: "Team & access", icon: Users },
      { id: "settings", label: "Account settings", icon: Settings2 },
    ],
  },
];

export const nav = groups.flatMap((group) => group.items);
