import { NavigationProgress } from "../components/NavigationProgress";
import type { Metadata } from "next";
import { business } from "../lib/trust";
import { contact } from "../lib/content";
import "../styles/globals.css";
import "../../public/assets/sky.css";
import "../styles/site.css";
import "../styles/home.css";
import "../styles/products.css";
import "../styles/services.css";
import "../styles/developers.css";
import "../styles/company.css";
import "../styles/business.css";
import "../styles/motion.css";
import "../styles/trust.css";

export const metadata: Metadata = {
  title: { default: "Dimarak", template: "%s | Dimarak" },
  icons: { icon: "/assets/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ backgroundColor: "#293fae" }}>
      <head>
        {/* Avoid painting an empty shell before the static page has been parsed. */}
        <link rel="expect" href="#page-ready" blocking="render" />
        <link rel="preload" href="/assets/body.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/assets/quicksand.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body id="top">
        <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify({
          "@context":"https://schema.org",
          "@graph":[
            {"@type":"Organization","@id":"https://dimarak.com/#organization",name:"Dimarak",url:"https://dimarak.com/",
              legalName:business.name,email:contact,telephone:business.phone,
              address:{"@type":"PostalAddress",streetAddress:"Achimota Mile 7",addressLocality:"Accra",addressCountry:"GH"}},
            {"@type":"WebSite",name:"Dimarak",url:"https://dimarak.com/",inLanguage:"en",
              publisher:{"@id":"https://dimarak.com/#organization"}}
          ]
        })}}/>
        <NavigationProgress />
        {children}
        <span hidden id="page-ready" />
      </body>
    </html>
  );
}
