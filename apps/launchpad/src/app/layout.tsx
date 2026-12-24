import type { Metadata } from "next";
import "../styles/globals.css";
import "../styles/style.css";
import "../../../../packages/ui/console-shell.css";
import "../../../../packages/ui/console-overview.css";
import "../../../../packages/ui/shell.css";

import "../styles/project.css";
import "../styles/entry.css";

export const metadata: Metadata = { robots: { index: false, follow: false }, title: "VPS Launchpad | Dimarak" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body id="top">{children}</body>
    </html>
  );
}
