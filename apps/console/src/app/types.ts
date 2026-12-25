export type Account = {
  platformRole: "user" | "admin" | "owner";
  id: string;
  name: string;
  email: string;
  provider: string;
  created_at: string;
};
export type Workspace = {
  id: string;
  name: string;
  role: string;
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
  projects?:string[];
  id: string;
  name: string;
  email: string;
  role: string;
  created_at: string;
};
export type Invitation = { projects?:string[]; role: Workspace['role']; id: string; email: string; expires_at: string };
export type Activity = { id: string; label: string; created_at: string };
export type DailyActivity = { day: string; total: number; apps: number; team: number };
export type Dashboard = {
  planned?:boolean;
  roles?:{id:string;name:string;permissions:string[]}[];
  billing?:{billing_email?:string};
  account: Account;
  workspaces: Workspace[];
  workspace: Workspace;
  products: Product[];
  members: Member[];
  invites: Invitation[];
  recent: Activity[];
  daily?: DailyActivity[];
};
export type View = "overview" | "support" | "billing" | "security" | "projects" | "apps" | "workspaces" | "team" | "settings" | "help" | "admin";
export type Dialog = {
  type: "workspace" | "invite" | "product" | "search";
  product?: Product;
};

export type ConsoleProps = {
  data: Dashboard;
  account: Account;
  workspace: Workspace;
  owner: boolean;
  enabled: Product[];
  busy: boolean;
  mode: "demo" | "oidc";
  navigate: (view: View) => void;
  openDialog: (value: Dialog) => void;
  openProduct: (product: Product, workspaceId: string) => Promise<void>;
  load: (workspaceId?: string) => Promise<void>;
  logout: () => Promise<void>;
  mutate: (action: () => Promise<void>) => Promise<void>;
  flash: (message: string) => void;
};
