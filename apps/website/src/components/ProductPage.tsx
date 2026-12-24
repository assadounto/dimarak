"use client";

import { useState } from "react";
import { ArrowRight, ArrowUpRight, Check, CircleAlert, GitBranch, Globe, KeyRound, Mail, Rocket, Server, ShieldCheck, Users, Workflow, ChevronDown } from "lucide-react";
import { Site } from "./Site";
import { EmailGuide, LaunchGuide } from "./Products";
import { consoleUrl } from "../lib/content";

const delivery = [
  ["Receipt", "Your order #1042", "orders@shop.example", "Order placed", "Message accepted", "Delivered", "The receiving server accepted the receipt. If it’s missing, ask the customer to check spam and confirm the address."],
  ["Sign-up", "Verify your account", "welcome@shop.example", "Account created", "Message accepted", "Delivered", "Delivery confirms acceptance by the mail server. Your app still needs to check whether the customer used the verification link."],
  ["Reset", "Reset your password", "help@shop.example", "Reset requested", "Message accepted", "Hard bounce", "The mailbox doesn’t exist. Check the address and suppression list before sending another reset."],
];
const releases = [
  ["New app", "studio / booking", "main · 2a431cf", "Source fetched", "Build complete", "Healthy", "The booking page passed its health check. Open the site and test a reservation before sharing the link."],
  ["Update", "studio / booking", "main · 6fb80ac", "Source fetched", "Build complete", "Check failed", "The app didn’t answer on the configured port. Compare the start command and port with the runtime logs before retrying."],
  ["Import", "shop / storefront", "production · 8d915ab", "Stack discovered", "Repository linked", "Ready to deploy", "The existing stack is linked. Review the branch, environment and persistent storage before starting a new release."],
];
const mailFeatures = [
  [Globe, "Send from your domain", "Verify your domain once, then use recognizable addresses for receipts, account alerts and support messages."],
  [KeyRound, "Connect your backend", "Use an API key from your server to trigger a message when a customer takes an action in your app."],
  [ShieldCheck, "Investigate missing mail", "Find a recipient in delivery history. Review bounces, complaints and suppressions before you try again."],
] as const;
const serverFeatures = [
  [GitBranch, "Release from GitHub", "Pick a repository and branch. Follow the build logs and review the health check for the new release."],
  [Globe, "Connect more than one domain", "Attach a custom address, check DNS and choose the primary domain without rebuilding your application."],
  [Server, "Manage data services", "Check your project’s databases and Redis services alongside the application that uses them."],
  [Users, "Invite a teammate", "Give a collaborator access to a specific project so they can help with releases without managing every server."],
] as const;
const emailQuestions = [
  ["Do I need a domain?", "You’ll need access to your domain’s DNS settings to verify it for sending. You can leave the domain with your existing provider."],
  ["Does delivered mean the customer read it?", "No. It means the recipient’s mail server accepted the message. Inbox placement and reading are separate."],
  ["Where should I put my API key?", "Keep it in your backend’s environment or secret store. Keep it out of browser code, public repositories and support messages."],
];
const serverQuestions = [
  ["Is a server included?", "You bring a supported VPS from your hosting provider. Launchpad connects to it to build and manage your applications."],
  ["Can I bring a project from the CLI?", "Scan the connected server and import a supported Launchpad stack. Check the detected settings and backups before making changes."],
  ["Can I deploy a teammate’s private repository?", "Your workspace needs access through the GitHub App. Ask someone with permission to authorize the repository, then link it to the project."],
];

function Activity({ email }: { email: boolean }) {
  const [selected, select] = useState(0);
  const [stage, inspect] = useState(2);
  const examples = email ? delivery : releases;
  const [, title, detail, ...events] = examples[selected];
  const warning = email ? selected === 2 : selected === 1;
  const Icon = email ? Mail : GitBranch;
  return <div className={"pd-window" + (email ? "" : " pd-night")}>
    <div className="pd-bar"><i/><i/><i/><span>{email ? "Email activity" : "Project activity"}</span>Sample</div>
    <div className="pd-screen">
      <div className="pd-options" role="group" aria-label="Choose a sample scenario">
        {examples.map(([name], i) => <button key={name} aria-pressed={selected === i} onClick={() => { select(i); inspect(2); }}>{name}</button>)}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <div key={selected} className="pd-event">
          <div className="pd-subject"><Icon/><div><strong>{title}</strong>{detail}</div></div>
          {events.slice(0,3).map((event, i) => {
            const problem = warning && i === 2;
            const Mark = problem ? CircleAlert : Check;
            return <button className={"pd-row" + (problem ? " pd-error" : "")} key={event}
              aria-pressed={i===stage} onClick={()=>inspect(i)}>
              <Mark size={17}/>{event}<time>09:{12 + i}</time>
            </button>;
          })}
          <div className="event-notes">
            {[
              email?"The app created a message for this customer action. Check the recipient and sender before submitting.":selected===2?"Launchpad found an existing stack. Check the application service and its storage before linking code.":"The selected GitHub commit is available on the server. Compare the branch and revision with the intended change.",
              email?"The provider accepted the message for processing. Use its ID to follow delivery events.":selected===2?"Repository access is ready. Confirm the project points to the intended branch.":"The build finished. The new app still needs to respond on the expected port before it passes the health check.",
              events[3]
            ].map((text,i)=><p key={i} style={{visibility:i===stage?"visible":"hidden"}}>{text}</p>)}
          </div>
        </div>
      </div>
    </div>
  </div>;
}

export function ProductPage({ email }: { email: boolean }) {
  const slug = email ? "emailpad" : "vpspad";
  const name = email ? "EmailPad" : "VPS Launchpad";
  const Symbol = email ? Mail : Rocket;
  const Guide = email ? EmailGuide : LaunchGuide;
  return <Site path="/products" cover={false}>
    <div className="pd-page">
      <div className="pd-sky">
        <div className="wrap pd-lead">
          <div>
            <a href="/products" className="pd-name"><Symbol size={21}/>{name}</a>
            <h1>{email ? "Know where your email " : "Deploy to your own "}<span>{email ? "lands." : "server."}
              <svg viewBox="0 0 220 18" aria-hidden="true"><path d="M4 14Q96 -2 216 9Q126 7 78 16" fill="none" stroke="#ffdf52" strokeWidth="5" strokeLinecap="round"/></svg>
            </span></h1>
            <p>{email ? "Send receipts, password resets and account alerts from your domain. Follow each message from your app to the receiving mail server." : "Connect GitHub to a VPS you already rent. Build your app, follow the logs and manage domains from your browser."}</p>
            <div className="pd-actions">
              <a className="pill" href={consoleUrl+"?open="+slug}>Open {name} <ArrowUpRight size={18}/></a>
              <a href={"#guide-"+slug}>Setup guide <ChevronDown size={17}/></a>
            </div>
          </div>
          <div className="pd-demo">
            <svg className="pd-rays" viewBox="0 0 72 72" aria-hidden="true"><path d="M9 32L17 4M29 42L57 13M40 59L68 53" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round"/></svg>
            <Activity email={email}/>
          </div>
        </div>
      </div>
      <section className="wrap pd-tools">
        <div className="pd-photo">
          <img src={email?"/assets/art-mail.svg":"/assets/art-deploy.svg"} loading="lazy" alt=""/>
          <span><Workflow/>{email?"Checkout → Receipt":"GitHub → VPS"}</span>
        </div>
        <div>
          <small>Inside {name}</small>
          <h2>{email ? "From checkout to customer support" : "One place to run your project"}</h2>
          {(email ? mailFeatures : serverFeatures).map(([Icon, title, body]) =>
            <div className="pd-feature" key={title}><Icon/><div><h3>{title}</h3><p>{body}</p></div></div>)}
        </div>
      </section>
      <Guide/>
      <section className="wrap block pd-questions">
        <div><small>{name} FAQ</small><h2>Before you start</h2>
          <a href="/contact#brief">Ask Dimarak <ArrowUpRight size={18}/></a>
        </div>
        <div>{(email ? emailQuestions : serverQuestions).map(([question, answer]) =>
          <details key={question}><summary>{question}<ChevronDown size={20}/></summary><p>{answer}</p></details>)}</div>
      </section>
      <div className="wrap pd-next">
        <div><small>Also in Dimarak Apps</small><h2>{email ? "Ready to deploy your app?" : "Need to send receipts?"}</h2></div>
        <a className="pill" href={email ? "/products/vpspad" : "/products/emailpad"}>Explore {email ? "VPS Launchpad" : "EmailPad"} <ArrowRight size={18}/></a>
      </div>
    </div>
  </Site>;
}
