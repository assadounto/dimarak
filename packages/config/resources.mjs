import { requests } from "./public/requests.ts";
import { policies, business } from "./public/trust.ts";
import { offers } from "./public/pricing.ts";
import { results, paths, help } from "./public/guides.ts";

const escape = value => value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const questions = rows => rows.map(([q,a]) => `<details><summary>${escape(q)}</summary><p>${escape(a)}</p></details>`).join("");
const section = (title, body) => `<section class="chapter"><h2>${title}</h2>${body}</section>`;
const list = items => `<ul>${items.map(item=>`<li>${escape(item)}</li>`).join("")}</ul>`;
const email = (topic,body) => "mailto:hello@dimarak.com?subject="+encodeURIComponent(topic)+"&amp;body="+encodeURIComponent(body);

function documentation(mail) {
  if (!mail) return paths.map(([name, steps]) => section(name,
    `<ol class="instructions">${steps.map(([heading,detail])=>`<li><h3>${heading}</h3><p>${detail}</p></li>`).join("")}</ol>`
  )).join("") + section("Before you route traffic",list([
    "Verify the project’s internal port and health path. The health endpoint should respond without a login.",
    "Compare your DNS records with the targets shown for the domain. Check for conflicting records.",
    "Open the public URL over HTTPS and test the main user flow. Check the release logs if the response differs from what you expect."
  ]));
  return section("Verify your sender",`<p>In Domains, add your sending domain and publish the records shown in EmailPad. Once verification succeeds, create a key in the same workspace. Store it on your backend as <code>EMAILPAD_API_KEY</code>.</p>`)
    + section("POST /v1/emails",`<p>Replace both example addresses. Use one sender, one recipient, a single-line subject and either text or HTML. Choose a unique idempotency key of up to 128 characters per message. Reuse it only for the same payload and API credential.</p>
    ${Object.entries(requests).map(([name,request],i)=>`<details${i===0?" open":""}><summary>${name}</summary><button class="copy-code">Copy request</button><pre tabindex="0"><code>${escape(request)}</code></pre></details>`).join("")}`)
    + section("Read the response",`<p>Example of an accepted request</p><pre><code>{"id":"example-id","ses_id":"example-provider-id","status":"accepted"}</code></pre>`+questions(results.map(([code,label,hint])=>[code+" · "+label,hint])));
}

export function resources(p,preview) {
  const mail = p.slug==="emailpad";
  const offer = offers[mail?"email":"vps"];
  const issues = help.filter(([product])=>product===(mail?"EmailPad":"Launchpad")).map(([,q,a])=>[q,a]);
  const faqs = [...p.faq,...issues];
  const quote = email(offer.topic,"Hello Dimarak,\n\nPlease send me a quote for "+p.name+".\n\n"+offer.factors.map(f=>f+" — ").join("\n"));
  const support = email(p.name+" support","What I was trying to do — \nWhat happened — \nWhen it happened (with time zone) — \n");
  const pages = {
    docs: [mail?"Email API reference":"Deployment guide",mail?"Send your first transactional email with cURL, Node.js or Python. Find the response code and decide what to do next.":"Connect your VPS, deploy a GitHub project or import an existing Launchpad stack.",documentation(mail)],
    walkthrough: [mail?"Trace an order receipt":"Deploy a booking app",mail?"Follow order #1042 from the checkout to the recipient’s mail server.":"Follow commit a71f2c9 from the main branch to a working website.",
      `<div class="tour"><div><h2>Try each step</h2><p>${mail?"This example uses sample data. No email will be sent.":"This example uses sample data. It won’t change your server."}</p>
      ${p.steps.map(([label,title,detail],i)=>`<button class="tour-step" data-step="${i}" aria-pressed="${i===0}"><b>0${i+1} · ${label}</b><span>${detail}</span></button>`).join("")}</div>${preview}</div>`
      +section(mail?"If the receipt is missing":"If the release fails",questions(issues))],
    faq:["Frequently asked questions",mail?"Get help with domains, API keys, and delivery events.":"Get help with GitHub access, server setup, builds and domains.",questions(faqs)],
    pricing:["Pricing",offer.summary,section("Request a quote",`<p>${mail?"Tell us how much email your app sends and when demand peaks.":"Tell us how many projects and servers your team manages. Your hosting provider bills you separately for the VPS."} Include these details so we can prepare a quote.</p>${list(offer.factors)}
      <a class="primary" href="${quote}">Email a pricing request →</a><p class="hint">Opens an editable draft to hello@dimarak.com.</p>`)],
    support:["Support",mail?"Troubleshoot sending and delivery issues or contact the EmailPad team.":"Troubleshoot builds and deployments or contact the VPS Launchpad team.",questions(issues)+section("Contact the team",`<p>Include the time, time zone and ${mail?"message ID":"project name and deployment ID"}. Leave out passwords, keys, tokens and private data.</p><a class="primary" href="${support}">Email support →</a><p class="hint">hello@dimarak.com · ${business.displayPhone}</p>`)]
  };
  for (const key of ["privacy","terms"]) {
    const policy=policies[key];
    pages[key]=[policy.title,policy.intro,policy.sections.map(([,heading,...paras])=>section(escape(heading),paras.map(para=>`<p>${escape(para)}</p>`).join(""))).join("")+
      section(business.name,`<p>${business.address} · ${business.displayPhone}</p><a class="more" href="${email(policy.subject,"")}">${policy.action} →</a><p>hello@dimarak.com · Updated ${business.updated}</p>`)];
  }
  return pages;
}
