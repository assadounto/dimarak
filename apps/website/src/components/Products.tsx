import { Dashboard } from "./Signals";
import {ProductDemo} from "./Home";
import type { CSSProperties } from "react";
import { consoleUrl } from "../lib/content";

export function Showcase() {
  return (
    <section className="wrap pair" id="products" aria-label="Explore Dimarak products">
      <ProductDemo email><EmailPreview /></ProductDemo>
      <ProductDemo><LaunchPreview /></ProductDemo>
    </section>
  );
}

export function EmailProduct() {
  return (
    <section className="wrap block split" id="emailpad">
      <div>
        <small>Transactional email</small>
        <h2>EmailPad</h2>
        <p>
          When a customer signs up, requests a password reset or completes an order, your app can send
          the next message from your own domain. Check delivery events when someone says their email
          never arrived.
        </p>
        <ul>
          <li>Domain verification</li>
          <li>API keys</li>
          <li>Delivery history</li>
          <li>Bounce handling</li>
          <li>Complaint events</li>
          <li>Suppression list</li>
        </ul>
        <a className="pill" href="https://emailpad.dimarak.com/">
          Explore EmailPad →
        </a>
      </div>
      <div className="stack">
        <div className="browser">
          <Dashboard email/>
        </div>
        <div className="browser">
          <img loading="lazy" src="/assets/art-mail.svg" alt="" />
        </div>
        <svg className="icon" aria-hidden="true" viewBox="0 0 100 100">
          <rect x="12" y="27" width="76" height="52" rx="8" fill="#89e1ff"></rect>
          <path d="M12 33l38 29 38-29v40H12" fill="#4379fc"></path>
          <path d="M12 76l38-23 38 23" fill="#3053df"></path>
          <circle cx="78" cy="28" r="16" fill="#86d620"></circle>
          <path d="M71 28l5 5 10-11" stroke="white" strokeWidth="4" fill="none"></path>
        </svg>
      </div>
    </section>
  );
}

export function LaunchProduct() {
  return (
    <div className="mist">
      <section className="wrap block split" id="vpspad">
        <div>
          <small>Application deployment</small>
          <h2>VPS Launchpad</h2>
          <p>
            Bring a VPS you already rent. Select a GitHub repository, choose a branch and follow the
            deployment from your browser. You can also import supported projects already managed by
            Launchpad.
          </p>
          <ul>
            <li>Your own server</li>
            <li>GitHub App</li>
            <li>Branch selection</li>
            <li>Deployment logs</li>
            <li>Project import</li>
            <li>Manual deploys</li>
          </ul>
          <a className="pill" href="https://vps.dimarak.com/">
          Explore VPS Launchpad →
          </a>
        </div>
        <div className="stack">
          <div className="browser">
            <Dashboard/>
          </div>
          <div className="browser">
            <img loading="lazy" src="/assets/art-deploy.svg" alt="" />
          </div>
          <svg className="icon" aria-hidden="true" viewBox="0 0 100 100">
            <rect x="13" y="12" width="74" height="23" rx="6" fill="#7060ff"></rect>
            <circle cx="28" cy="23" r="4" fill="#6dffd2"></circle>
            <path stroke="white" strokeWidth="3" d="M55 23h20"></path>
            <rect x="13" y="40" width="74" height="23" rx="6" fill="#4135be"></rect>
            <circle cx="28" cy="51" r="4" fill="#6dffd2"></circle>
            <path stroke="white" strokeWidth="3" d="M55 51h20"></path>
            <rect x="13" y="68" width="74" height="23" rx="6" fill="#282173"></rect>
            <circle cx="28" cy="79" r="4" fill="#6dffd2"></circle>
            <path stroke="white" strokeWidth="3" d="M55 79h20"></path>
          </svg>
        </div>
      </section>
    </div>
  );
}

export function Devices() {
  return (
    <section className="wrap split devices">
      <div>
        <small>Across devices</small>
        <h2>Check in from anywhere</h2>
        <p>
          Look up an email on your phone or review a deployment from your laptop. Your Dimarak account
          brings both tools into the same workspace.
        </p>
        <a className="pill" href={consoleUrl}>
          Open Dimarak Apps
        </a>
      </div>
      <div className="phones" aria-hidden="true">
        <div>
          <img loading="lazy" src="/assets/art-mail.svg" alt="" />
          <small>Workspace</small>
          <strong>EmailPad</strong>Delivery activity
          <span>
            Sent<i style={{ width: "87%" } as CSSProperties}></i>
          </span>
          <span>
            Delivered<i style={{ width: "64%" } as CSSProperties}></i>
          </span>
          <span>
            Opened<i style={{ width: "93%" } as CSSProperties}></i>
          </span>
          <span>
            Bounced<i style={{ width: "53%" } as CSSProperties}></i>
          </span>
        </div>
        <div>
          <img loading="lazy" src="/assets/art-deploy.svg" alt="" />
          <small>Workspace</small>
          <strong>Launchpad</strong>Project overview
          <span>
            Build<i style={{ width: "87%" } as CSSProperties}></i>
          </span>
          <span>
            Release<i style={{ width: "64%" } as CSSProperties}></i>
          </span>
          <span>
            Deploy<i style={{ width: "93%" } as CSSProperties}></i>
          </span>
          <span>
            Verify<i style={{ width: "53%" } as CSSProperties}></i>
          </span>
        </div>
        <div>
          <img loading="lazy" src="/assets/art-products.svg" alt="" />
          <small>Workspace</small>
          <strong>Dimarak</strong>Your apps
          <span>
            Account<i style={{ width: "87%" } as CSSProperties}></i>
          </span>
          <span>
            EmailPad<i style={{ width: "64%" } as CSSProperties}></i>
          </span>
          <span>
            VPS Launchpad<i style={{ width: "93%" } as CSSProperties}></i>
          </span>
          <span>
            Settings<i style={{ width: "53%" } as CSSProperties}></i>
          </span>
        </div>
      </div>
    </section>
  );
}

export function EmailGuide() {
  return (
    <section className="wrap block" id="guide-emailpad">
      <small>Getting started</small>
      <h2>EmailPad</h2>
      <div className="steps">
        <article>
          <small>01</small>
          <h3>Verify a domain</h3>
          <p>
            Add the sending domain in EmailPad. Copy each DNS record into your DNS provider, then check
            verification before using a sender on that domain.
          </p>
        </article>
        <article>
          <small>02</small>
          <h3>Connect your app</h3>
          <p>
            Create an API key in your workspace and save it as a server-side secret. Start with a receipt
            or verification message addressed to a verified test recipient.
          </p>
        </article>
        <article>
          <small>03</small>
          <h3>Read delivery events</h3>
          <p>
            Look up the recipient in activity. A delivery means the receiving server accepted the
            message. For a hard bounce, correct the address before trying again.
          </p>
        </article>
      </div>
      <a className="pill" href={consoleUrl + "?open=emailpad"}>
        Open EmailPad
      </a>
    </section>
  );
}

export function LaunchGuide() {
  return (
    <div className="mist">
      <section className="wrap block" id="guide-vpspad">
        <small>Getting started</small>
        <h2>VPS Launchpad</h2>
        <div className="steps">
          <article>
            <small>01</small>
            <h3>Connect a server</h3>
            <p>
              Add a server in Launchpad. Review the installer before running it on your VPS. The agent
              connects back to the service and uses a privileged helper for system changes.
            </p>
          </article>
          <article>
            <small>02</small>
            <h3>Choose a repository</h3>
            <p>
              Install the Launchpad GitHub App for the repositories you want to deploy. If one is
              missing, update repository access in GitHub and refresh the list.
            </p>
          </article>
          <article>
            <small>03</small>
            <h3>Deploy and verify</h3>
            <p>
              Choose a branch, set the app port and review the deployment settings. Start the deploy,
              check the logs and open the application to confirm it responds.
            </p>
          </article>
        </div>
        <a className="pill" href={consoleUrl + "?open=vpspad"}>
          Open VPS Launchpad
        </a>
      </section>
    </div>
  );
}

function EmailPreview() {
  return (
    <div className="mini " aria-hidden="true">
      <div className="toolbar">
        <span className="brand-mark" aria-hidden="true"></span>EmailPad
        <span>Overview　 Domains　 Activity　 Docs　　 ◯</span>
        <em>Open console</em>
      </div>
      <div className="stage">
        <div className="scene">
          <img width="1200" height="801" src="/assets/work.jpg" srcSet="/assets/work-small.webp 480w, /assets/work.jpg 1200w" sizes="(max-width: 760px) 46vw, 24vw" alt="" />
          <div className="chart">
            <strong>Weekly delivery</strong>
            <div>
              <i style={{ "--h": "42%" } as CSSProperties}></i>
              <i style={{ "--h": "76%" } as CSSProperties}></i>
              <i style={{ "--h": "64%" } as CSSProperties}></i>
              <i style={{ "--h": "39%" } as CSSProperties}></i>
              <i style={{ "--h": "91%" } as CSSProperties}></i>
              <i style={{ "--h": "72%" } as CSSProperties}></i>
              <i style={{ "--h": "29%" } as CSSProperties}></i>
              <span>
                Delivered<b>98.6%</b>Messages<b>1,562</b>
              </span>
            </div>
          </div>
        </div>
        <div className="pitch">
          <strong>
            Email built for
            <br />
            your app
          </strong>
          <p>Send receipts, account alerts and verification messages from your domain.</p>
          <em>Get started</em> <em>Learn more</em>
        </div>
      </div>
      <div className="micro">Domain setup　　 Delivery events　　 API keys</div>
    </div>
  );
}

function LaunchPreview() {
  return (
    <div className="mini night" aria-hidden="true">
      <div className="toolbar">
        <span className="brand-mark" aria-hidden="true"></span>VPS Launchpad
        <span>Overview　 Projects　 Servers　 Docs　　 ◯</span>
        <em>Open console</em>
      </div>
      <div className="stage">
        <div className="scene">
          <img width="1200" height="800" src="/assets/desk.jpg" srcSet="/assets/desk-small.webp 480w, /assets/desk.jpg 1200w" sizes="(max-width: 760px) 46vw, 24vw" alt="" />
        </div>
        <div className="pitch">
          <strong>
            Deploy apps
            <br />
            on your own
            <br />
            server
          </strong>
          <i>✳</i>
          <em>Get started</em> <em>Learn more</em>
        </div>
      </div>
      <div className="micro">Connect a VPS　 →　 Select a repository　 →　 Deploy</div>
    </div>
  );
}
