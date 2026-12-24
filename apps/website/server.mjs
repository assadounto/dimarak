import { createServer } from "node:http";
import { readFileSync, readdirSync, accessSync } from "node:fs";
import { serve, warmPublicFiles } from "./web-dist/static.mjs";

warmPublicFiles();

// Only anonymous, query-free public documents are shared-cache candidates.
// Keep lifetimes short because each release replaces the static chunk set.
function publicCache(url) {
  if (url.search || url.pathname === "/portfolio/project") return "no-store";
  if (pages.has(url.pathname)) return "public, max-age=30, s-maxage=90, stale-while-revalidate=15";
  if (url.pathname.startsWith("/assets/") || url.pathname === "/favicon.ico")
    return "public, max-age=86400, stale-while-revalidate=3600";
  return undefined; // fingerprinted Next assets retain their immutable policy
}

const root = new URL("./web-dist/", import.meta.url);
const origin = "https://dimarak.com";
const pages = new Set(readdirSync(root, {recursive:true})
  .map(file=>file.replaceAll("\\","/"))
  .filter(file=>/^[a-z0-9/-]+\.html$/.test(file) && file !== "404.html")
  .map(file=>file==="index.html" ? "/" : "/"+file.slice(0,-5)));
const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  [...pages].sort().filter(path=>path!=="/portfolio/project")
    .map(path=>"<url><loc>"+origin+path+"</loc></url>").join("\n")+"\n</urlset>";
const robots = "User-agent: *\nAllow: /\nSitemap: "+origin+"/sitemap.xml\n";
const dependencies = ["index.html","contact.html","products.html","trust.html","privacy.html","404.html","assets/emailpad-hero.svg","assets/launchpad-hero.svg"];
const index = readFileSync(new URL("index.html",root),"utf8");
// Only real resource URLs are dependencies. Inline Next styles have a space-separated data-href.
for (const match of index.matchAll(/\s(?:href|src)="\/(_next\/static\/[^"?]+)/g)) dependencies.push(match[1]);
const appOrigin = process.env.NODE_ENV === "development" ? "http://127.0.0.1:3040" : "https://apps.dimarak.com";
const policy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: "+appOrigin+"; font-src 'self'; connect-src 'self' "+appOrigin+"; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

// Hourly counts of page requests only. No visitors, referrers, identifiers or query strings.
const counts = new Map();
function flush() {
  if (counts.size) console.log(JSON.stringify({event:"page_requests",until:new Date().toISOString(),pages:Object.fromEntries(counts)}));
  counts.clear();
}
setInterval(flush,3600000).unref();
process.once("exit",flush);

// Probe a fixed set of service routes once per minute, sharing concurrent requests.
const checks = [
  ["Dimarak Apps","http://console:3040/"],
  ["Accounts API","http://api:4100/api/health"],
  ["EmailPad","http://emailpad:3042/dashboard"],
  ["VPS Launchpad","http://launchpad:3044/dashboard"]
];
let latestCheck, nextCheck=0;
function checkServices(){
  if(!latestCheck||Date.now()>=nextCheck){
    nextCheck=Date.now()+60000;
    latestCheck=Promise.all(checks.map(async ([name,url])=>{
      try{
        const response=await fetch(url,{method:"HEAD",redirect:"error",signal:AbortSignal.timeout(4500)});
        return {name,ok:response.ok};
      }catch{return {name,ok:false}}
    })).then(services=>({checked:new Date().toISOString(),services}));
  }
  return latestCheck;
}

createServer(async(req,res)=>{
  res.setHeader("Content-Security-Policy",policy);
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy","camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader("X-Frame-Options","DENY");
  res.setHeader("Strict-Transport-Security","max-age=31536000");
  const send=(status,type,body,cache="no-store")=>{
    res.writeHead(status,{"Content-Type":type+"; charset=utf-8","Content-Length":Buffer.byteLength(body),"Cache-Control":cache});
    res.end(req.method==="HEAD"?undefined:body);
  };
  if(!["GET","HEAD"].includes(req.method)){
    res.setHeader("Allow","GET, HEAD");
    return send(405,"text/plain","Method not allowed");
  }
  try {
    const url=new URL(req.url,origin);
    const path=url.pathname;
    // The home export uses a hashed stylesheet and no style attributes.
    if(path==="/") res.setHeader("Content-Security-Policy",policy.replace(" 'unsafe-inline'", ""));
    if(path==="/service-health")return send(200,"application/json",JSON.stringify(await checkServices()));
    if(path==="/health"){
      for(const file of dependencies) accessSync(new URL(file,root));
      return send(200,"application/json",'{"status":"ok"}');
    }
    if(path==="/robots.txt")return send(200,"text/plain",robots,"public, max-age=3600");
    if(path==="/sitemap.xml")return send(200,"application/xml",sitemap,"public, max-age=3600");
    const clean=path.replace(/(?:\/|\.html)$/,"").replace(/^\/index$/,"/") || "/";
    if(clean!==path && pages.has(clean)){
      res.writeHead(308,{Location:clean+url.search});
      return res.end();
    }
    if(pages.has(path) || path.startsWith("/assets/") || path.startsWith("/_next/static/") || path==="/favicon.ico"){
      // Next encodes brackets in chunk URLs for statically generated dynamic routes.
      const file=path.startsWith("/_next/static/") ? path.replace(/%5b/gi,"[").replace(/%5d/gi,"]") : path;
      if(serve(req,res,file,publicCache(url))){
        if(pages.has(path) && req.method==="GET" && req.headers.dnt!=="1" && req.headers["sec-gpc"]!=="1" && !req.headers.purpose)
          counts.set(path,(counts.get(path)||0)+1);
        return;
      }
    }
    res.setHeader("X-Robots-Tag","noindex");
    serve(req,{
      getHeader:key=>res.getHeader(key),
      setHeader:(key,value)=>res.setHeader(key,value),
      writeHead:(_,headers)=>res.writeHead(404,headers),
      end:body=>res.end(body)
    },"/404");
  } catch {
    if(res.headersSent)return res.end();
    if(req.url==="/health")return send(503,"application/json",'{"status":"unavailable"}');
    send(500,"text/html",'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dimarak | Service unavailable</title><style>body{font:1.2rem system-ui;color:#163361;background:#eef7ff;margin:15vh 10%}</style><main><strong>Dimarak · 500</strong><h1>Something went wrong.</h1><p>Try again in a moment.</p><a href="/">Back to home</a></main></html>');
  }
}).listen(Number(process.env.PORT || 3050),process.env.HOST || "127.0.0.1");
