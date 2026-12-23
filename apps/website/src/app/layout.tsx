import type { Metadata } from "next";
import "../styles/globals.css";
import "../styles/site.css";
import "../styles/home.css";
import "../styles/products.css";
import "../styles/services.css";
import "../styles/developers.css";
import "../styles/company.css";
import "../styles/business.css";
import "../styles/motion.css";

export const metadata: Metadata = {
  title: { default: "Dimarak", template: "%s | Dimarak" },
  icons: { icon: "/assets/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preload" href="/assets/quicksand.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body id="top">{children}</body>
    </html>
  );
}
