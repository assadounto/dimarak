import type { Metadata } from "next";
import "./globals.css";
import "./views/enquiries.css";
import "./views/team.css";
import "../../../../packages/ui/member-card.css";
import "../../../../packages/ui/console-shell.css";
import "../../../../packages/ui/console-overview.css";
import "./views/projects.css";

export const metadata: Metadata = {
  icons: { icon: "/brand/favicon.svg" },
  title: "Dimarak Console",
  description: "One account for your applications, cloud tools and teams.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
