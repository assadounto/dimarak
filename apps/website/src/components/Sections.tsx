import { contact } from "../lib/content";
export function Hero() {
  return (
    <div className="hero">
      <svg
        className="sketch"
        viewBox="0 0 1000 300"
        fill="none"
        stroke="white"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M484 74l-6-9m12 0q-2-6-1-8m11 12q0-4 2-6m9 10 6-6M246 102q4-2 11-1m-14 10q12-5 27-4M824 207q14-6 29-4m-26-5q5-2 11-1"></path>
        <path d="M768 127l4-7 7 7q7-13 13-18l-7 3m7-3 1 8M228 257l-17-1 10-4-11-7 12-1-8-11 11 4v-14q7 7 12 17"></path>
        <path d="M131 176c-5 5-13-1-6-7-12-3 4-19 7-6 0-10 14-4 8 5l-3 1m-3 0 7 6m-10-2 9 7M776 239c-8-1-2-9 2-9 4-12 17-2 11 4 11-6 11 12 0 8 6 6-7 10-10 4l-10 1z"></path>
      </svg>
      <div className="hero-copy">
        <h1>
          Software &amp; electronics
          <br />
          built for <span className="ink-word">your<svg aria-hidden="true" viewBox="0 0 150 16"><path d="M3 13Q67 -3 147 6Q92 5 31 14"/></svg></span> business
        </h1>
        <p>We build custom apps and connected devices. Our developer tools help you send customer emails and deploy apps on your own server.</p>
        <div className="hero-links">
          <a className="pill" href="#plan">
            Start a project →
          </a>
          <a href="#products">Explore our products ↓</a>
        </div>
      </div>
    </div>
  );
}

export { Showcase } from "./Products";

export { Services } from "./Services";

export { Benefits } from "./Services";

export { EmailProduct } from "./Products";

export { LaunchProduct } from "./Products";

export { Devices } from "./Products";

const questions = [
  [
    "Do I need separate accounts?",
    "Use the same Dimarak account for both tools. Open the console, choose your workspace and select the app you need.",
  ],
  [
    "Can I send to any email address?",
    "While Amazon SES is in sandbox mode, use verified recipients or the SES mailbox simulator. Sending to unverified recipients requires production access in the sending region.",
  ],
  [
    "Will adding a sending domain change my inbox?",
    "Sending authentication and incoming mail have separate settings. Keep your existing inbox provider’s MX records unless you intend to move incoming mail.",
  ],
  [
    "Does Dimarak provide a VPS?",
    "You supply the server and manage the hosting bill. Launchpad helps you connect that server and deploy your projects.",
  ],
  [
    "Can Launchpad edit GitHub Actions?",
    "The read-only GitHub connection can fetch code from selected repositories. It cannot write a workflow file. Start a deployment from Launchpad.",
  ],
  [
    "What should I include in a support request?",
    "Include the product, approximate time, error message and steps to reproduce it. Remove passwords, tokens, API keys and customer data.",
  ],
];
const homeQuestions = [
  ["Can I start with just an idea?", "Yes. Tell us who needs help and what takes too much time today. A sketch, a spreadsheet or a description of your current process is enough for a first conversation."],
  ["Do I need to hire Dimarak to use the products?", "You can use EmailPad and VPS Launchpad independently through Dimarak Apps. If you need a custom integration, tell us about the software you already use."],
  ["Can you connect equipment we already have?", "We start by checking the model, available data ports and how you use the equipment. That helps us decide whether we can connect directly or need a sensor or gateway."],
  ["How much will a custom project cost?", "The scope, integrations, hardware and testing all affect cost. Include your priorities and any deadline in the planner so we can discuss what belongs in a first version."],
  ["Can a teammate connect a private repository?", "Yes. Give them the Repository Contributor role for the selected project in Dimarak Apps. A repository administrator can then authorize GitHub access without sharing a password."],
  questions[3],questions[0],
];
export function Faq({home=false}:{home?:boolean}) {
  return (
    <section className="wrap split block faq" id="help">
      <div>
        <small>Common questions</small>
        <h2>Before you start</h2>
      </div>
      <div>
        {(home?homeQuestions:questions).map(([question, answer]) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export { Expertise } from "./Services";

export { Process } from "./Services";

export { EmailGuide } from "./Products";

export { LaunchGuide } from "./Products";

export function Story() {
  return (
    <section className="wrap block split" id="work">
      <div>
        <small>Our work</small>
        <h2>Two ways to work with Dimarak</h2>
        <p>
          Use our own software when you need to deploy an app or send customer email. EmailPad and VPS
          Launchpad share a Dimarak account so developers can move between them.
        </p>
        <a className="pill" href="/products">
          Our products
        </a>
      </div>
      <div>
        <small>For organisations</small>
        <h2>A project shaped around your team</h2>
        <p>
          When your equipment, processes or customers need something specific, we work with you on a
          custom product. A project can start with a single circuit, a web application or both.
        </p>
        <a className="pill" href="/services">
          Our services
        </a>
      </div>
    </section>
  );
}

export function Banner() {
  return (
    <div className="banner">
      <div>Software　✳　Electronics　✳　Dimarak　✳　Software　✳　Electronics</div>
    </div>
  );
}

export function Topics() {
  return (
    <div className="mist">
      <section className="wrap split block" id="topics">
        <div>
          <small>Contact us</small>
          <h2>How can we help?</h2>
          <p>
            Choose a topic to open a draft in your email app, or write to{" "}
            <a href={"mailto:" + contact}>{contact}</a>.
          </p>
          <img loading="lazy" src="/assets/team.jpg" alt="A team gathered around a desk" />
        </div>
        <div>
          <a className="topic" href={"mailto:" + contact + "?subject=Product%20support"}>
            <h3>Product support ↗</h3>
            <p>Describe the issue and include a redacted error message.</p>
          </a>
          <a className="topic" href={"mailto:" + contact + "?subject=Software%20project"}>
            <h3>Software project ↗</h3>
            <p>Tell us who will use the app and what they need to do.</p>
          </a>
          <a className="topic" href={"mailto:" + contact + "?subject=Electronics%20project"}>
            <h3>Electronics project ↗</h3>
            <p>Share the device requirements, operating conditions and prototype stage.</p>
          </a>
          <a className="topic" href={"mailto:" + contact + "?subject=Partnerships"}>
            <h3>Partnerships ↗</h3>
            <p>Introduce your organisation and the collaboration you have in mind.</p>
          </a>
        </div>
      </section>
    </div>
  );
}
