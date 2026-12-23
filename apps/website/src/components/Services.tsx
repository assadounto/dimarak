import { ServiceCards } from "./Home";
import { consoleUrl } from "../lib/content";

export function Services() {
  return (
    <section className="service-grid" id="services" aria-labelledby="services-title">
      <div className="wrap">
        <div className="service-intro">
          <div>
            <small>Our services</small>
            <h2 id="services-title">What we build</h2>
          </div>
          <p>
            We build websites and business software, design electronics and connect equipment to
            dashboards your team can use from anywhere.
          </p>
        </div>
        <ServiceCards>
          <a href="/services#area-0" aria-describedby="service-desc-0">
            <div className="service-art art-web" aria-hidden="true"></div>
            <h3>Web development</h3>
            <span className="service-caption" id="service-desc-0">
              Build a storefront, booking site or customer portal.
            </span>
          </a>
          <a href="/services#area-1" aria-describedby="service-desc-1">
            <div className="service-art art-circuit" aria-hidden="true"></div>
            <h3>Circuit design</h3>
            <span className="service-caption" id="service-desc-1">
              Turn a device idea into a working circuit board.
            </span>
          </a>
          <a href="/services#area-0" aria-describedby="service-desc-2">
            <div className="service-art art-ai" aria-hidden="true"></div>
            <h3>AI for business</h3>
            <span className="service-caption" id="service-desc-2">
              Extract invoice details or draft replies for review.
            </span>
          </a>
          <a href="/services#area-2" aria-describedby="service-desc-3">
            <div className="service-art art-automation" aria-hidden="true"></div>
            <h3>Equipment automation</h3>
            <span className="service-caption" id="service-desc-3">
              Control pumps, lighting and machinery with sensors.
            </span>
          </a>
          <a href="/services#area-0" aria-describedby="service-desc-4">
            <div className="service-art art-dashboard" aria-hidden="true"></div>
            <h3>Business dashboards</h3>
            <span className="service-caption" id="service-desc-4">
              Compare sales and stock across all your locations.
            </span>
          </a>
          <a href="/services#area-2" aria-describedby="service-desc-5">
            <div className="service-art art-monitor" aria-hidden="true"></div>
            <h3>Remote monitoring</h3>
            <span className="service-caption" id="service-desc-5">
              Get an alert when temperature or water levels change.
            </span>
          </a>
          <a href="/services#area-0" aria-describedby="service-desc-6">
            <div className="service-art art-cloud" aria-hidden="true"></div>
            <h3>Cloud deployment</h3>
            <span className="service-caption" id="service-desc-6">
              Move your app to a VPS and plan for higher traffic.
            </span>
          </a>
          <a href="/services#area-1" aria-describedby="service-desc-7">
            <div className="service-art art-embedded" aria-hidden="true"></div>
            <h3>Embedded software</h3>
            <span className="service-caption" id="service-desc-7">
              Give devices local controls that work offline.
            </span>
          </a>
          <a href="/services#area-0" aria-describedby="service-desc-8">
            <div className="service-art art-api" aria-hidden="true"></div>
            <h3>APIs & integrations</h3>
            <span className="service-caption" id="service-desc-8">
              Connect orders, payments and reporting across your apps.
            </span>
          </a>
        </ServiceCards>
      </div>
    </section>
  );
}

export function Benefits() {
  return (
    <section className="wrap center block benefits">
      <small>The Dimarak platform</small>
      <h2>Why work with Dimarak?</h2>
      <div className="tiles">
        <article>
          <svg className="icon" aria-hidden="true" viewBox="0 0 100 100">
            <rect x="12" y="27" width="76" height="52" rx="8" fill="#89e1ff"></rect>
            <path d="M12 33l38 29 38-29v40H12" fill="#4379fc"></path>
            <path d="M12 76l38-23 38 23" fill="#3053df"></path>
            <circle cx="78" cy="28" r="16" fill="#86d620"></circle>
            <path d="M71 28l5 5 10-11" stroke="white" strokeWidth="4" fill="none"></path>
          </svg>
          <h3>Your sender address</h3>
          <p>Use a verified domain for customer messages.</p>
        </article>
        <article>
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
          <h3>Your own VPS</h3>
          <p>Connect an existing server and keep your hosting provider.</p>
        </article>
        <article>
          <svg className="icon" aria-hidden="true" viewBox="0 0 100 100">
            <rect x="4" y="16" width="92" height="70" rx="8" fill="#dfe8ee"></rect>
            <path d="M8 32h84v49H8" fill="white"></path>
            <circle cx="14" cy="24" r="3" fill="tomato"></circle>
            <circle cx="23" cy="24" r="3" fill="orange"></circle>
            <circle cx="32" cy="24" r="3" fill="#46ce64"></circle>
            <path
              d="M35 45L21 56l14 11m30-22 14 11-14 11m-10-27L45 72"
              stroke="#ff444e"
              strokeWidth="6"
              fill="none"
            ></path>
          </svg>
          <h3>One Dimarak account</h3>
          <p>Sign in once to switch between EmailPad and VPS Launchpad.</p>
          <a className="pill" href={consoleUrl + ""}>
            Open Console
          </a>
        </article>
        <article>
          <svg className="icon" aria-hidden="true" viewBox="0 0 100 100">
            <path
              d="M30 9v82M50 9v82M70 9v82M9 30h82M9 50h82M9 70h82"
              stroke="#a3c6d6"
              strokeWidth="6"
            ></path>
            <rect x="17" y="17" width="66" height="66" rx="9" fill="#182b51"></rect>
            <rect x="28" y="28" width="44" height="44" rx="5" fill="#08b0fa"></rect>
            <path d="M56 29L35 55h13l-4 16 21-26H51" fill="white"></path>
          </svg>
          <h3>Software and electronics</h3>
          <p>Discuss connected devices, firmware and the apps that support them.</p>
        </article>
        <article>
          <svg className="icon" aria-hidden="true" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="42" fill="#ffe6ec"></circle>
            <circle cx="50" cy="36" r="17" fill="#ff817e"></circle>
            <path d="M20 78q30-50 60 0q-30 28-60 0" fill="#ed3862"></path>
          </svg>
          <h3>Developer support</h3>
          <p>Ask about a DNS record, a deployment or your account.</p>
        </article>
      </div>
    </section>
  );
}

export function Expertise() {
  return (
    <section className="wrap block" id="expertise">
      <small>Services for companies</small>
      <h2>What we can build for you</h2>
      <div className="areas">
        <article>
          <a href="/contact#brief" id="area-0">
            <img loading="lazy" src="/assets/engineering.jpg" alt="" />
            <h3>
              Software development <span>↗</span>
            </h3>
          </a>
          <p>
            We build websites, customer portals and dashboards. We can add AI document processing,
            connect business tools and tune applications for higher traffic.
          </p>
          <ul>
            <li>Web applications</li>
            <li>Business automation</li>
            <li>APIs</li>
            <li>Reporting</li>
          </ul>
        </article>
        <article>
          <a href="/contact#brief" id="area-1">
            <img loading="lazy" src="/assets/electronics.jpg" alt="" />
            <h3>
              Electronics design <span>↗</span>
            </h3>
          </a>
          <p>
            Start with what a device needs to sense or control. We work through component choices,
            circuit design, firmware and prototype testing.
          </p>
          <ul>
            <li>Circuit design</li>
            <li>Embedded software</li>
            <li>Sensor integration</li>
            <li>Prototyping</li>
          </ul>
        </article>
        <article>
          <a href="/contact#brief" id="area-2">
            <img loading="lazy" src="/assets/infrastructure.jpg" alt="" />
            <h3>
              Connected systems <span>↗</span>
            </h3>
          </a>
          <p>
            Automate irrigation, lighting or equipment alerts. Connect local controllers to dashboards
            and plan for outages, manual overrides and missing data.
          </p>
          <ul>
            <li>Device connectivity</li>
            <li>Data collection</li>
            <li>Monitoring</li>
            <li>Notifications</li>
          </ul>
        </article>
      </div>
    </section>
  );
}

export function Process() {
  return (
    <section className="block mist" id="process">
      <div className="wrap split">
        <div>
          <small>How we work</small>
          <h2>From a first conversation to handover</h2>
          <p>
            You might have a sketch, a working prototype or a process that takes too much time. We start
            by looking at what happens today and what a better result would look like.
          </p>
          <a className="pill" href="/contact#brief">
            Start a project
          </a>
        </div>
        <div className="timeline">
          <div>
            <b>01</b>
            <h3>Define the problem</h3>
            <p>
              Identify the people using the product, the environment it operates in and the constraints
              on cost and time.
            </p>
          </div>
          <div>
            <b>02</b>
            <h3>Test the idea</h3>
            <p>
              Try the most uncertain part first. That could be a sensor on a workbench, an interactive
              screen or a connection to an existing API.
            </p>
          </div>
          <div>
            <b>03</b>
            <h3>Build and verify</h3>
            <p>
              Test the software and hardware together against agreed requirements. Check what happens
              when a device loses power or the network goes down.
            </p>
          </div>
          <div>
            <b>04</b>
            <h3>Plan the handover</h3>
            <p>
              Agree on documentation, training, deployment and who will maintain each part after launch.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
