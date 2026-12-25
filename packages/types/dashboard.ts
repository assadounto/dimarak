export type Workspace = { name: string; email: string; workspaceName: string; role: string };
export type Navigation = {
  unread?: number;
  apps: { slug: string; name: string; connected: boolean }[];
  workspace: Workspace;
  portal: string;
};
export type Session = { authenticated: boolean; integrated?: boolean; portal: string };
export type Product = "emailpad" | "vpspad";
