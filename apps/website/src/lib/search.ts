import type { Metadata } from "next";

const photos: Record<string,string> = {
  "/":"engineering", "/services":"studio", "/services/connected":"sensor",
  "/services/electronics":"board", "/services/ai":"agent", "/services/software":"code",
  "/products":"desk", "/products/emailpad":"work", "/products/vpspad":"infrastructure",
  "/portfolio/xonbay":"xonbay-desktop", "/portfolio/homeland-fund":"homeland-desktop",
  "/about":"team", "/developers":"code", "/pricing":"studio", "/contact":"support"
};

export function searchMetadata(path:string, data:{title:string; description:string}): Metadata {
  // Admin-created case studies share a query-driven shell. Index the portfolio instead.
  const shell = path === "/portfolio/project";
  const url = "https://dimarak.com" + (shell ? "/portfolio" : path);
  const title = data.title + " | Dimarak";
  const images = [{url:"https://dimarak.com/assets/"+(photos[path] ?? "work")+".jpg", alt:title}];
  return {
    ...data,
    alternates:{canonical:url},
    robots:shell ? {index:false,follow:true} : undefined,
    openGraph:{type:"website",siteName:"Dimarak",title,description:data.description,url,images},
    twitter:{card:"summary_large_image",title,description:data.description,images}
  };
}
