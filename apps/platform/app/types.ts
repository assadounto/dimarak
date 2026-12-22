export type Account = {
  id: string;
  name: string;
  email: string;
  provider: string;
  created_at: string;
};
export type Workspace = {
  id: string;
  name: string;
  role: "owner" | "member";
  created_at: string;
};
export type Product = {
  slug: string;
  name: string;
  category: string;
  description: string;
  icon: string;
  color: string;
  stage: string;
  available: boolean;
  url: string;
  enabled: boolean;
  connected: boolean;
};
export type Member = {
  id: string;
  name: string;
  email: string;
  role: string;
  created_at: string;
};
export type Invitation = { id: string; email: string; expires_at: string };
export type Activity = { id: string; label: string; created_at: string };
export type Dashboard = {
  account: Account;
  workspaces: Workspace[];
  workspace: Workspace;
  products: Product[];
  members: Member[];
  invites: Invitation[];
  recent: Activity[];
};
export type View = "overview" | "apps" | "workspaces" | "team" | "settings" | "help";
export type Dialog = {
  type: "workspace" | "invite" | "product" | "search";
  product?: Product;
};
