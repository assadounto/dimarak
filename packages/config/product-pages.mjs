import sharp from "sharp";
import { resources } from "./resources.mjs";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { createHash } from "node:crypto";

const email = {
  name: "EmailPad", slug: "emailpad", host: "emailpad", guide: "email-api",
  title: "EmailPad – Transactional Email API & Delivery Tracking",
  description: "Send receipts, password resets and account alerts from your own domain. Use EmailPad’s transactional email API to trace deliveries, bounces and complaints.",
  category: "Transactional email API", headline: "Email built for<br><em>your app</em>",
  intro: "Send receipts, account alerts and verification emails from your domain. Track every message from API request to delivery.",
  prompt: "Try a delivery", guideText: "API reference", label: "Message activity",
  item: "Order receipt #1042", detail: "orders@studio.example", sample: "Delivery example",
  steps: [
    ["Verify", "Domain verified", "EmailPad checks your DNS records so your app can send from studio.example.", "DKIM verified"],
    ["Send", "Message accepted", "Your checkout calls POST /v1/emails. EmailPad accepts the request and returns a message ID.", "Accepted"],
    ["Trace", "Delivery confirmed", "The receiving server accepted the receipt. If delivery fails, open the message to inspect the bounce.", "Delivered"]
  ],
  heading: "Follow a receipt from checkout to delivery.",
  features: [
    ["domain","Send from your domain","Add the DNS records EmailPad gives you, then check verification before sending your first message."],
    ["code","Connect your application","Create an API key for your workspace and send transactional email from your backend."],
    ["pulse","Investigate failed sends","Find a message in Activity and check its delivery events. Review permanent bounces and complaints in Suppressions."]
  ],
  faq: [
    ["Do I need a domain?","Yes, to send from your own address you’ll need access to its DNS records. The dashboard shows the verification records to add."],
    ["Does delivered mean the email was opened?","Delivered means the receiving mail server accepted the message. It doesn’t confirm inbox placement or that the recipient opened it."],
    ["Where do I find my API key?","Open EmailPad in your Dimarak workspace and choose API keys. Create a key and store it on your server, away from browser code."]
  ],
  cta: "Send your first receipt", cross:"VPS Launchpad", other:"vps"
};
const vps = {
  name: "VPS Launchpad", slug: "vpspad", host: "vps", guide: "guide-vpspad",
  title: "VPS Launchpad – Deploy from GitHub to Your Own VPS",
  description: "Deploy applications from GitHub to your own virtual private server. Connect domains, inspect build logs and manage releases with VPS Launchpad by Dimarak.",
  category: "GitHub to VPS deployment", headline: "Deploy apps<br>on your own<br><em>server</em>",
  intro: "Connect GitHub, build on your VPS and publish to your own domain. Follow each release from one dashboard.",
  prompt: "Try a deployment", guideText: "Setup guide", label: "Deployment pipeline",
  item: "studio / booking", detail: "main · a71f2c9", sample: "Release example",
  steps: [
    ["Connect","Source connected","Choose your GitHub repository and branch, then select the server that will run the app.","Connected"],
    ["Build","Build completed","Follow the build logs on your VPS. Check any errors before sending traffic to a new version.","Built"],
    ["Deploy","Release is live","The health check passed. Open the app at booking.example and review the deployment history.","Live"]
  ],
  heading: "Follow a commit from GitHub to production.",
  features: [
    ["branch","Choose your source","Connect GitHub, select a branch and check the revision you’re about to deploy."],
    ["server","Use your existing VPS","Connect a supported server, configure the build and set the environment variables your application needs."],
    ["pulse","Follow each release","Watch deployment logs, check the app’s health and review past releases when something changes."]
  ],
  faq: [
    ["Does this include a server?","You bring a VPS you control. Launchpad connects to that server so you can deploy and manage projects from your Dimarak workspace."],
    ["Can I use my own domain?","Yes. Add your domain to the project, point its DNS records to your server and check the routing status in Launchpad."],
    ["Where can I see a failed build?","Open your project and choose Deployments. Select the release to review its build output and identify the step that failed."]
  ],
  cta: "Deploy your first project", cross:"EmailPad", other:"emailpad"
};

const icons = {
  mail:'<rect x="2" y="4" width="20" height="16" rx="4"/><path d="m3 6 9 7 9-7"/>',
  rocket:'<path d="M9 16 3 15l4-4h3c3-5 7-8 12-9-1 6-3 9-9 12v3l-4 4zM6 18l-3 3"/><circle cx="16" cy="8" r="1.6"/>',
  branch:'<path d="M6 3v13m0-2c0-5 12-1 12-7"/><circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/>',
  server:'<rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><path d="M6 6.5h1M6 17.5h1"/>',
  pulse:'<path d="M2 12h5l3-9 4 18 3-9h5"/>',
  code:'<path d="m6 7-5 5 5 5M18 7l5 5-5 5M15 3l-6 18"/>',
  domain:'<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  play:'<circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z"/>',
};
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${icons[key]}</svg>`;

function preview(p) {
  const mail = p === email;
  const visual = mail ? `<div class="letter"><div><b>Studio</b><span>Receipt</span></div>
    <strong>Thanks for your order.</strong><div><span>Workshop pass × 1</span><b>GHS 240</b></div>
    <div class="total"><b>Total paid</b><b>GHS 240</b></div></div>` :
    `<div class="logs"><div><i></i><i></i><i></i> build.log</div>
    <code><b>$</b> npm run build<br><b>✓</b> Compiled successfully<br><b>✓</b> Health check passed<br><b>↳</b> https://booking.example</code></div>`;
  const examples = mail ? [
    ["Sender domain","studio.example","DKIM","Verified","Sending","Enabled"],
    ["Email API","POST /v1/emails","Subject","Order #1042","Response","202 Accepted"]
  ].map(([label,name,a,b,c,d])=>`<div class="letter"><div><b>${label}</b></div><strong>${name}</strong><div><span>${a}</span><b>${b}</b></div><div class="total"><b>${c}</b><b>${d}</b></div></div>`) : [
    ["source","Repository: studio/booking","Branch: main","Commit: a71f2c9","Server connected"],
    ["build","npm ci","Dependencies installed","npm run build","Compiled successfully"]
  ].map(([name,...lines])=>`<div class="logs"><div><i></i><i></i><i></i> ${name}.log</div><code>${lines.map(line=>"<b>&gt;</b> "+line).join("<br>")}</code></div>`);
  return `<div class="panel" id="preview">
      <div class="bar">${icon(mail?"mail":"rocket")}${p.label}<span>Demo</span></div>
      <div class="panel-body">
        <div class="subject"><div><b>${p.item}</b><small>${p.detail}</small></div><span class="badge">${icon("check")}<span id="status">${p.steps[2][3]}</span></span></div>
        <div class="frames">${[...examples,visual].map((view,i)=>`<div id="view-${i}" aria-hidden="${i!==2}">${view}</div>`).join("")}</div>
        <div class="track" role="group" aria-label="${p.sample} steps">${p.steps.map(([label,title,desc,status],i)=>`<button data-status="${status}" aria-pressed="${i===2}" aria-controls="step-${i}"><span>${icon("check")}</span>${label}</button>`).join("")}</div>
      </div>
    <div class="note" aria-live="polite">${p.steps.map(([,title,desc],i)=>`<div id="step-${i}" ${i!==2?"hidden":""}><strong>${title}</strong><p>${desc}</p></div>`).join("")}</div>
  </div>`;
}

export async function productPage(app, output) {
  const p = app === "emailpad" ? email : vps;
  const url = "https://" + p.host + ".dimarak.com/";
  const main = "https://dimarak.com";
  const login = "https://apps.dimarak.com/?open=" + p.slug;
  const guide = "/docs";
  const title = p.title + " | Dimarak";
  const mail = p === email;
  const art = readFileSync(new URL("../ui/brand/"+app+"-hero.svg",import.meta.url),"utf8").trim();
  // Use the same artwork for link previews without making browsers download the JPEG.
  const card = await sharp(Buffer.from(art),{density:180}).resize(1200,630,{fit:"contain",background:mail?"#dcf3ff":"#0c1020"})
    .flatten({background:mail?"#dcf3ff":"#0c1020"}).jpeg({quality:89}).toBuffer();
  const cover = "product-"+createHash("sha256").update(card).digest("hex").slice(0,12)+".jpg";
  writeFileSync(output+cover,card);
  const image = url + cover;
  const css = readFileSync(new URL("./product.css",import.meta.url),"utf8").trim();
  const brand = `<a class="brand" href="/"><img width="20" height="39" src="/mark.svg" alt="">${p.name}</a>`;
  const schema = {
    "@context":"https://schema.org", "@type":"WebApplication", name:p.name,
    url, image, description:p.description, applicationCategory:"DeveloperApplication", operatingSystem:"Web",
    publisher:{"@type":"Organization", name:"Dimarak", url:main+"/"},
    featureList:p.features.map(([,name])=>name)
  };
  // Preserve the complete exported application at a stable, private dashboard URL.
  if (readFileSync(output+"index.html","utf8").includes("self.__next_f")) {
    renameSync(output+"index.html",output+"dashboard.html");
  } else if (!readFileSync(output+"dashboard.html","utf8").includes("self.__next_f")) {
    throw new Error("Missing dashboard export");
  }
  const asset = ext => {
    const data=readFileSync(new URL("./product."+ext,import.meta.url));
    const name="product-"+createHash("sha256").update(data).digest("hex").slice(0,12)+"."+ext;
    writeFileSync(output+name,data);
    return "/"+name;
  };
  const sketch = `<svg class="sketch" aria-hidden="true" viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round">
    <path d="${mail?'M7 33Q21 21 36 17M15 54Q43 32 73 31':'M41 5L39 75M6 39L75 41M17 13L64 67M14 63L65 16'}"/></svg>`;
  const script = asset("js");
  const sheet = asset("css");
  const pages = resources(p,preview(p));
  const links = { "":"Overview", docs:"Docs", walkthrough:"Walkthrough", pricing:"Pricing", faq:"FAQ" };
  const footer = `<footer>
    <div class="wrap">
      <div class="end">
        <h2>${p.cta}</h2>
        <svg class="trail" aria-hidden="true" viewBox="0 0 220 85" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
          <path d="M5 67C63 74 112 9 75 15S80 100 183 25" stroke-dasharray="5 8"/>
          <path d="M163 25L187 21 182 45" stroke-linejoin="round"/>
        </svg>
        <a class="primary" href="${login}">Open ${p.name} →</a>
      </div>
      <div class="foot-grid">
        <div class="signature">${brand}<p>${mail?"Transactional email and delivery tracking for your app.":"Deploy from GitHub to servers you control."}</p>
          <a class="parent" href="${main}/">By Dimarak ↗</a>
        </div>
        <div><h3>Product</h3><a href="/">Overview</a><a href="/walkthrough">Walkthrough</a><a href="/pricing">Pricing</a></div>
        <div><h3>Resources</h3><a href="${guide}">${p.guideText}</a><a href="/faq">FAQs</a><a href="/support">Support</a></div>
        <div class="related"><h3>More from Dimarak</h3>
          <a href="https://${p.other}.dimarak.com/">${icon(mail?"rocket":"mail")}${p.cross} ↗</a>
          <a href="https://apps.dimarak.com/">Dimarak Console ↗</a>
        </div>
      </div>
      <div class="legal"><span>© ${new Date().getUTCFullYear()} Dimarak Limited Company</span>
        <a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="#top">Back to top ↑</a>
      </div>
    </div>
  </footer>`;
  const render = (slug,body) => {
  const pageTitle = slug ? pages[slug][0]+" | "+p.name+" | Dimarak" : title;
  const description = slug ? pages[slug][1] : p.description;
  const canonical = url + slug;
  const meta = slug ? {"@context":"https://schema.org","@type":"WebPage",url:canonical,name:pageTitle,description,image,isPartOf:{"@type":"WebSite",name:p.name,url}} : schema;
  const navigation = Object.entries(links).map(([path,label])=>`<a href="/${path}"${path===slug?' aria-current="page"':''}>${label}</a>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${pageTitle}</title><meta name="description" content="${description}">
  <link rel="canonical" href="${canonical}"><link rel="icon" href="/mark.svg" type="image/svg+xml">
  <meta property="og:title" content="${pageTitle}"><meta property="og:type" content="website">
  <meta property="og:site_name" content="${p.name}"><meta property="og:url" content="${canonical}">
  <meta property="og:description" content="${description}"><meta property="og:image" content="${image}">
  <meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${p.name} · ${p.category}">
  <meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${pageTitle}">
  <meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${image}">
  <meta name="theme-color" content="${p===email?'#dbf2ff':'#0c0d0f'}">
  <link rel="preload" as="font" type="font/woff2" href="/quicksand.woff2" crossorigin>
  ${slug ? `<link rel="stylesheet" href="${sheet}">` : `<style>${css}</style>`}<script defer src="${script}"></script>
  <script type="application/ld+json">${JSON.stringify(meta)}</script>
  </head><body id="top" class="${app}">
  <header class="wrap">${brand}<nav aria-label="Product">${navigation}</nav>
    <a class="dash" href="/dashboard"><span>Open </span>Dashboard<span> ↗</span></a>
    <details class="menu">
      <summary aria-label="Navigation menu"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <path d="M3 6h18"/><path d="M3 12h18"/><path d="M3 18h18"/>
      </svg></summary>
      <nav aria-label="Mobile product">${navigation}<a href="/support"${slug==="support"?' aria-current="page"':''}>Support</a></nav>
    </details>
  </header>
  <main>${body}</main>
  ${footer}
  </body></html>`;
  };
  const landing = `<div class="sky"><div class="wrap hero"><div class="copy">
  <h1><span>${p.headline}${sketch}</span></h1><p>${p.intro}</p>
  <div class="actions"><a class="primary" href="${login}">Get started <span>→</span></a>
  <a id="try" href="#preview">${icon("play")}${p.prompt}</a></div>
  <a class="by" href="${main}/">By Dimarak ↗</a></div>
  <div class="illustration">${art}</div></div>
  <div class="wrap ribbon">${p.features.map(([key],i)=>`<a href="#preview" data-step="${i}">${icon(key)}${(mail?["Domain setup","Email API","Delivery events"]:["Connect GitHub","Build on your VPS","Deploy"])[i]}</a>`).join('<span aria-hidden="true">→</span>')}</div></div>
  <section id="features"><div class="wrap workflow"><div><span class="eyebrow">Interactive demo</span><h2>${p.heading}</h2>
  <div class="features">${p.features.map(([key,name,desc],i)=>`<article>${icon(key)}<div><h3>${name}</h3><p>${desc}</p></div></article>`).join("")}</div>
  <a class="more" href="/walkthrough">Explore the full ${p.name} walkthrough →</a></div>
  ${preview(p)}</div></section>
  <section class="wrap questions" id="questions"><div><span class="eyebrow">FAQ</span><h2>Before you start</h2><a class="more" href="/faq">All questions →</a></div>
  <div>${p.faq.map(([q,a])=>`<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</div></section>
`;
  writeFileSync(output+"index.html",render("",landing));
  for (const [slug,[name,description,content]] of Object.entries(pages)) {
    const body = `<div class="sky sub"><div class="wrap"><a href="/">${p.name}</a> / ${links[slug] || name}
      <h1>${name}</h1><p>${description}</p></div></div>
      <div class="wrap resource ${slug}">${content}</div>
`;
    writeFileSync(output+slug+".html",render(slug,body));
  }
  writeFileSync(output+"robots.txt","User-agent: *\nAllow: /\nSitemap: "+url+"sitemap.xml\n");
  const locations = ["",...Object.keys(pages)].map(path=>`<url><loc>${url}${path}</loc></url>`);
  writeFileSync(output+"sitemap.xml",`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locations.join("")}</urlset>`);
}
