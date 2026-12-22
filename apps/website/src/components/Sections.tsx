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
        <path d="M768 127l4-7 7 7q7-13 13-18l-7 3m7-3 1 8M334 257l-17-1 10-4-11-7 12-1-8-11 11 4v-14q7 7 12 17"></path>
        <path d="M131 176c-5 5-13-1-6-7-12-3 4-19 7-6 0-10 14-4 8 5l-3 1m-3 0 7 6m-10-2 9 7M675 239c-8-1-2-9 2-9 4-12 17-2 11 4 11-6 11 12 0 8 6 6-7 10-10 4l-10 1z"></path>
      </svg>
      <div className="hero-copy">
        <h1>
          Custom software &amp;
          <br />
          electronics for business
        </h1>
        <p>Take bookings online, automate paperwork or monitor equipment from your phone.</p>
        <div className="hero-links">
          <a className="pill" href="#plan">
            Plan my project →
          </a>
          <a href="#use-cases">See project examples ↓</a>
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
export function Faq() {
  return (
    <section className="wrap split block faq" id="help">
      <div>
        <small>Common questions</small>
        <h2>Before you start</h2>
      </div>
      <div>
        {questions.map(([question, answer]) => (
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
