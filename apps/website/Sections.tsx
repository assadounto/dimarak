import type {CSSProperties} from "react";
import {consoleUrl,contact} from "./content";
export function Hero(){return (<div className="hero"><svg className="sketch" viewBox="0 0 1000 300" fill="none" stroke="white" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
<path d="M484 74l-6-9m12 0q-2-6-1-8m11 12q0-4 2-6m9 10 6-6M246 102q4-2 11-1m-14 10q12-5 27-4M824 207q14-6 29-4m-26-5q5-2 11-1"></path>
<path d="M768 127l4-7 7 7q7-13 13-18l-7 3m7-3 1 8M334 257l-17-1 10-4-11-7 12-1-8-11 11 4v-14q7 7 12 17"></path>
<path d="M131 176c-5 5-13-1-6-7-12-3 4-19 7-6 0-10 14-4 8 5l-3 1m-3 0 7 6m-10-2 9 7M675 239c-8-1-2-9 2-9 4-12 17-2 11 4 11-6 11 12 0 8 6 6-7 10-10 4l-10 1z"></path></svg><div className="hero-copy"><h1>Custom software &amp;<br />electronics for business</h1>
 <p>Take bookings online, automate paperwork or monitor equipment from your phone.</p>
 <div className="hero-links"><a className="pill" href="#plan">Plan my project →</a><a href="#use-cases">See project examples ↓</a></div></div></div>)}

export function Showcase(){return (<div className="wrap pair"><a href="/products#emailpad"><div className="frame"><div className="mini " aria-hidden="true">
    <div className="toolbar"><span className="brand-mark" aria-hidden="true"></span>EmailPad<span>Overview　 Domains　 Activity　 Docs　　 ◯</span><em>Open console</em></div>
    <div className="stage"><div className="scene"><img src="/assets/work.jpg" alt="" /><div className="chart"><strong>Weekly delivery</strong><div><i style={{"--h":"42%"} as CSSProperties}></i><i style={{"--h":"76%"} as CSSProperties}></i><i style={{"--h":"64%"} as CSSProperties}></i><i style={{"--h":"39%"} as CSSProperties}></i><i style={{"--h":"91%"} as CSSProperties}></i><i style={{"--h":"72%"} as CSSProperties}></i><i style={{"--h":"29%"} as CSSProperties}></i><span>Delivered<b>98.6%</b>Messages<b>1,562</b></span></div></div></div>
    <div className="pitch"><strong>Email built for<br />your app</strong>
    <p>Send receipts, account alerts and verification messages from your domain.</p>
    <em>Get started</em> <em>Learn more</em></div></div>
    <div className="micro">Domain setup　　 Delivery events　　 API keys</div>
  </div></div><h3>EmailPad ↗</h3><p>Send transactional email from your domain.</p></a><a href="/products#vpspad"><div className="frame"><div className="mini night" aria-hidden="true">
    <div className="toolbar"><span className="brand-mark" aria-hidden="true"></span>VPS Launchpad<span>Overview　 Projects　 Servers　 Docs　　 ◯</span><em>Open console</em></div>
    <div className="stage"><div className="scene"><img src="/assets/desk.jpg" alt="" /></div>
    <div className="pitch"><strong>Deploy apps<br />on your own<br />server</strong>
    <i>✳</i>
    <em>Get started</em> <em>Learn more</em></div></div>
    <div className="micro">Connect a VPS　 →　 Select a repository　 →　 Deploy</div>
  </div></div><h3>VPS Launchpad ↗</h3><p>Deploy from GitHub to a VPS you own.</p></a></div>)}

export function Services(){return (<section className="service-grid" id="services" aria-labelledby="services-title">
 <div className="wrap">
  <div className="service-intro"><div><small>Our services</small><h2 id="services-title">What we can do</h2></div>
   <p>We build websites and business software, design electronics and connect equipment to dashboards your team can use from anywhere.</p>
  </div>
  <div className="service-cards">
   <a href="/services#area-0" aria-describedby="service-desc-0">
    <div className="service-art art-web" aria-hidden="true"></div>
    <h3>Web development</h3><span hidden id="service-desc-0">Build a storefront, booking site or customer portal.</span>
   </a>
   <a href="/services#area-1" aria-describedby="service-desc-1">
    <div className="service-art art-circuit" aria-hidden="true"></div>
    <h3>Circuit design</h3><span hidden id="service-desc-1">Turn a device idea into a working circuit board.</span>
   </a>
   <a href="/services#area-0" aria-describedby="service-desc-2">
    <div className="service-art art-ai" aria-hidden="true"></div>
    <h3>AI for business</h3><span hidden id="service-desc-2">Extract invoice details or draft replies for review.</span>
   </a>
   <a href="/services#area-2" aria-describedby="service-desc-3">
    <div className="service-art art-automation" aria-hidden="true"></div>
    <h3>Equipment automation</h3><span hidden id="service-desc-3">Control pumps, lighting and machinery with sensors.</span>
   </a>
   <a href="/services#area-0" aria-describedby="service-desc-4">
    <div className="service-art art-dashboard" aria-hidden="true"></div>
    <h3>Business dashboards</h3><span hidden id="service-desc-4">Compare sales and stock across all your locations.</span>
   </a>
   <a href="/services#area-2" aria-describedby="service-desc-5">
    <div className="service-art art-monitor" aria-hidden="true"></div>
    <h3>Remote monitoring</h3><span hidden id="service-desc-5">Get an alert when temperature or water levels change.</span>
   </a>
   <a href="/services#area-0" aria-describedby="service-desc-6">
    <div className="service-art art-cloud" aria-hidden="true"></div>
    <h3>Cloud deployment</h3><span hidden id="service-desc-6">Move your app to a VPS and plan for higher traffic.</span>
   </a>
   <a href="/services#area-1" aria-describedby="service-desc-7">
    <div className="service-art art-embedded" aria-hidden="true"></div>
    <h3>Embedded software</h3><span hidden id="service-desc-7">Give devices local controls that work offline.</span>
   </a>
   <a href="/services#area-0" aria-describedby="service-desc-8">
    <div className="service-art art-api" aria-hidden="true"></div>
    <h3>APIs & integrations</h3><span hidden id="service-desc-8">Connect orders, payments and reporting across your apps.</span>
   </a>
  </div>
 </div>
</section>)}

export function Benefits(){return (<section className="wrap center block benefits"><small>The Dimarak platform</small><h2>Customer Benefits</h2><div className="tiles"><article><svg className="icon" aria-hidden="true" viewBox="0 0 100 100"><rect x="12" y="27" width="76" height="52" rx="8" fill="#89e1ff"></rect><path d="M12 33l38 29 38-29v40H12" fill="#4379fc"></path><path d="M12 76l38-23 38 23" fill="#3053df"></path><circle cx="78" cy="28" r="16" fill="#86d620"></circle><path d="M71 28l5 5 10-11" stroke="white" strokeWidth="4" fill="none"></path></svg><h3>Your sender address</h3><p>Use a verified domain for customer messages.</p></article><article><svg className="icon" aria-hidden="true" viewBox="0 0 100 100"><rect x="13" y="12" width="74" height="23" rx="6" fill="#7060ff"></rect><circle cx="28" cy="23" r="4" fill="#6dffd2"></circle><path stroke="white" strokeWidth="3" d="M55 23h20"></path><rect x="13" y="40" width="74" height="23" rx="6" fill="#4135be"></rect><circle cx="28" cy="51" r="4" fill="#6dffd2"></circle><path stroke="white" strokeWidth="3" d="M55 51h20"></path><rect x="13" y="68" width="74" height="23" rx="6" fill="#282173"></rect><circle cx="28" cy="79" r="4" fill="#6dffd2"></circle><path stroke="white" strokeWidth="3" d="M55 79h20"></path></svg><h3>Your own VPS</h3><p>Connect an existing server and keep your hosting provider.</p></article><article><svg className="icon" aria-hidden="true" viewBox="0 0 100 100"><rect x="4" y="16" width="92" height="70" rx="8" fill="#dfe8ee"></rect><path d="M8 32h84v49H8" fill="white"></path><circle cx="14" cy="24" r="3" fill="tomato"></circle><circle cx="23" cy="24" r="3" fill="orange"></circle><circle cx="32" cy="24" r="3" fill="#46ce64"></circle><path d="M35 45L21 56l14 11m30-22 14 11-14 11m-10-27L45 72" stroke="#ff444e" strokeWidth="6" fill="none"></path></svg><h3>One Dimarak account</h3><p>Sign in once to switch between EmailPad and VPS Launchpad.</p><a className="pill" href={consoleUrl+""}>Open Console</a></article><article><svg className="icon" aria-hidden="true" viewBox="0 0 100 100"><path d="M30 9v82M50 9v82M70 9v82M9 30h82M9 50h82M9 70h82" stroke="#a3c6d6" strokeWidth="6"></path><rect x="17" y="17" width="66" height="66" rx="9" fill="#182b51"></rect><rect x="28" y="28" width="44" height="44" rx="5" fill="#08b0fa"></rect><path d="M56 29L35 55h13l-4 16 21-26H51" fill="white"></path></svg><h3>Software and electronics</h3><p>Discuss connected devices, firmware and the apps that support them.</p></article><article><svg className="icon" aria-hidden="true" viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="#ffe6ec"></circle><circle cx="50" cy="36" r="17" fill="#ff817e"></circle><path d="M20 78q30-50 60 0q-30 28-60 0" fill="#ed3862"></path></svg><h3>Developer support</h3><p>Ask about a DNS record, a deployment or your account.</p></article></div></section>)}

export function EmailProduct(){return (<section className="wrap block split" id="emailpad"><div><small>Transactional email</small><h2>EmailPad</h2><p>When a customer signs up, requests a password reset or completes an order, your app can send the next message from your own domain. Check delivery events when someone says their email never arrived.</p><ul><li>Domain verification</li><li>API keys</li><li>Delivery history</li><li>Bounce handling</li><li>Complaint events</li><li>Suppression list</li></ul><a className="pill" href={consoleUrl+"?open=emailpad"}>Open EmailPad</a></div>
 <div className="stack"><div className="browser"><div className="mini " aria-hidden="true">
    <div className="toolbar"><span className="brand-mark" aria-hidden="true"></span>EmailPad<span>Overview　 Domains　 Activity　 Docs　　 ◯</span><em>Open console</em></div>
    <div className="stage"><div className="scene"><img src="/assets/work.jpg" alt="" /><div className="chart"><strong>Weekly delivery</strong><div><i style={{"--h":"42%"} as CSSProperties}></i><i style={{"--h":"76%"} as CSSProperties}></i><i style={{"--h":"64%"} as CSSProperties}></i><i style={{"--h":"39%"} as CSSProperties}></i><i style={{"--h":"91%"} as CSSProperties}></i><i style={{"--h":"72%"} as CSSProperties}></i><i style={{"--h":"29%"} as CSSProperties}></i><span>Delivered<b>98.6%</b>Messages<b>1,562</b></span></div></div></div>
    <div className="pitch"><strong>Email built for<br />your app</strong>
    <p>Send receipts, account alerts and verification messages from your domain.</p>
    <em>Get started</em> <em>Learn more</em></div></div>
    <div className="micro">Domain setup　　 Delivery events　　 API keys</div>
  </div></div><div className="browser"><img loading="lazy" src="/assets/engineering.jpg" alt="" /></div><svg className="icon" aria-hidden="true" viewBox="0 0 100 100"><rect x="12" y="27" width="76" height="52" rx="8" fill="#89e1ff"></rect><path d="M12 33l38 29 38-29v40H12" fill="#4379fc"></path><path d="M12 76l38-23 38 23" fill="#3053df"></path><circle cx="78" cy="28" r="16" fill="#86d620"></circle><path d="M71 28l5 5 10-11" stroke="white" strokeWidth="4" fill="none"></path></svg></div></section>)}

export function LaunchProduct(){return (<div className="mist"><section className="wrap block split" id="vpspad"><div><small>Application deployment</small><h2>VPS Launchpad</h2><p>Bring a VPS you already rent. Select a GitHub repository, choose a branch and follow the deployment from your browser. You can also import supported projects already managed by Launchpad.</p><ul><li>Your own server</li><li>GitHub App</li><li>Branch selection</li><li>Deployment logs</li><li>Project import</li><li>Manual deploys</li></ul><a className="pill" href={consoleUrl+"?open=vpspad"}>Open VPS Launchpad</a></div>
 <div className="stack"><div className="browser"><div className="mini night" aria-hidden="true">
    <div className="toolbar"><span className="brand-mark" aria-hidden="true"></span>VPS Launchpad<span>Overview　 Projects　 Servers　 Docs　　 ◯</span><em>Open console</em></div>
    <div className="stage"><div className="scene"><img src="/assets/desk.jpg" alt="" /></div>
    <div className="pitch"><strong>Deploy apps<br />on your own<br />server</strong>
    <i>✳</i>
    <em>Get started</em> <em>Learn more</em></div></div>
    <div className="micro">Connect a VPS　 →　 Select a repository　 →　 Deploy</div>
  </div></div><div className="browser"><img loading="lazy" src="/assets/studio.jpg" alt="" /></div><svg className="icon" aria-hidden="true" viewBox="0 0 100 100"><rect x="13" y="12" width="74" height="23" rx="6" fill="#7060ff"></rect><circle cx="28" cy="23" r="4" fill="#6dffd2"></circle><path stroke="white" strokeWidth="3" d="M55 23h20"></path><rect x="13" y="40" width="74" height="23" rx="6" fill="#4135be"></rect><circle cx="28" cy="51" r="4" fill="#6dffd2"></circle><path stroke="white" strokeWidth="3" d="M55 51h20"></path><rect x="13" y="68" width="74" height="23" rx="6" fill="#282173"></rect><circle cx="28" cy="79" r="4" fill="#6dffd2"></circle><path stroke="white" strokeWidth="3" d="M55 79h20"></path></svg></div></section></div>)}

export function Devices(){return (<section className="wrap split devices"><div><small>Across devices</small><h2>Check in from anywhere</h2><p>Look up an email on your phone or review a deployment from your laptop. Your Dimarak account brings both tools into the same workspace.</p><a className="pill" href="/products">Explore Products</a></div><div className="phones" aria-hidden="true"><div><img loading="lazy" src="/assets/team.jpg" alt="" /><small>Workspace</small><strong>EmailPad</strong>Delivery activity<span>Sent<i style={{"width":"87%"} as CSSProperties}></i></span><span>Delivered<i style={{"width":"64%"} as CSSProperties}></i></span><span>Opened<i style={{"width":"93%"} as CSSProperties}></i></span><span>Bounced<i style={{"width":"53%"} as CSSProperties}></i></span></div><div><img loading="lazy" src="/assets/infrastructure.jpg" alt="" /><small>Workspace</small><strong>Launchpad</strong>Project overview<span>Build<i style={{"width":"87%"} as CSSProperties}></i></span><span>Release<i style={{"width":"64%"} as CSSProperties}></i></span><span>Deploy<i style={{"width":"93%"} as CSSProperties}></i></span><span>Verify<i style={{"width":"53%"} as CSSProperties}></i></span></div><div><img loading="lazy" src="/assets/electronics.jpg" alt="" /><small>Workspace</small><strong>Dimarak</strong>Your apps<span>Account<i style={{"width":"87%"} as CSSProperties}></i></span><span>EmailPad<i style={{"width":"64%"} as CSSProperties}></i></span><span>VPS Launchpad<i style={{"width":"93%"} as CSSProperties}></i></span><span>Settings<i style={{"width":"53%"} as CSSProperties}></i></span></div></div></section>)}

export function Faq(){return (<section className="wrap split block faq" id="help"><div><small>Common questions</small><h2>Before you start</h2></div><div><details><summary>Do I need separate accounts?</summary><p>Use the same Dimarak account for both tools. Open the console, choose your workspace and select the app you need.</p></details><details><summary>Can I send to any email address?</summary><p>While Amazon SES is in sandbox mode, use verified recipients or the SES mailbox simulator. Sending to unverified recipients requires production access in the sending region.</p></details><details><summary>Will adding a sending domain change my inbox?</summary><p>Sending authentication and incoming mail have separate settings. Keep your existing inbox provider’s MX records unless you intend to move incoming mail.</p></details><details><summary>Does Dimarak provide a VPS?</summary><p>You supply the server and manage the hosting bill. Launchpad helps you connect that server and deploy your projects.</p></details><details><summary>Can Launchpad edit GitHub Actions?</summary><p>The read-only GitHub connection can fetch code from selected repositories. It cannot write a workflow file. Start a deployment from Launchpad.</p></details><details><summary>What should I include in a support request?</summary><p>Include the product, approximate time, error message and steps to reproduce it. Remove passwords, tokens, API keys and customer data.</p></details></div></section>)}

export function Expertise(){return (<section className="wrap block" id="expertise"><small>Services for companies</small><h2>What we can build for you</h2>
 <div className="areas"><article><a href="/contact#brief" id="area-0"><img loading="lazy" src="/assets/engineering.jpg" alt="" /><h3>Software development <span>↗</span></h3></a><p>We build websites, customer portals and dashboards. We can add AI document processing, connect business tools and tune applications for higher traffic.</p><ul><li>Web applications</li><li>Business automation</li><li>APIs</li><li>Reporting</li></ul></article><article><a href="/contact#brief" id="area-1"><img loading="lazy" src="/assets/electronics.jpg" alt="" /><h3>Electronics design <span>↗</span></h3></a><p>Start with what a device needs to sense or control. We work through component choices, circuit design, firmware and prototype testing.</p><ul><li>Circuit design</li><li>Embedded software</li><li>Sensor integration</li><li>Prototyping</li></ul></article><article><a href="/contact#brief" id="area-2"><img loading="lazy" src="/assets/infrastructure.jpg" alt="" /><h3>Connected systems <span>↗</span></h3></a><p>Automate irrigation, lighting or equipment alerts. Connect local controllers to dashboards and plan for outages, manual overrides and missing data.</p><ul><li>Device connectivity</li><li>Data collection</li><li>Monitoring</li><li>Notifications</li></ul></article></div></section>)}

export function Process(){return (<section className="block mist" id="process"><div className="wrap split"><div><small>How we work</small><h2>From a first conversation to handover</h2><p>You might have a sketch, a working prototype or a process that takes too much time. We start by looking at what happens today and what a better result would look like.</p><a className="pill" href="/contact#brief">Start a project</a></div>
 <div className="timeline"><div><b>01</b><h3>Define the problem</h3><p>Identify the people using the product, the environment it operates in and the constraints on cost and time.</p></div><div><b>02</b><h3>Test the idea</h3><p>Try the most uncertain part first. That could be a sensor on a workbench, an interactive screen or a connection to an existing API.</p></div><div><b>03</b><h3>Build and verify</h3><p>Test the software and hardware together against agreed requirements. Check what happens when a device loses power or the network goes down.</p></div><div><b>04</b><h3>Plan the handover</h3><p>Agree on documentation, training, deployment and who will maintain each part after launch.</p></div></div></div></section>)}

export function EmailGuide(){return (<section className="wrap block" id="guide-emailpad"><small>Getting started</small><h2>EmailPad</h2><div className="steps"><article><small>01</small><h3>Verify a domain</h3><p>Add the sending domain in EmailPad. Copy each DNS record into your DNS provider, then check verification before using a sender on that domain.</p></article><article><small>02</small><h3>Connect your app</h3><p>Create an API key in your workspace and save it as a server-side secret. Start with a receipt or verification message addressed to a verified test recipient.</p></article><article><small>03</small><h3>Read delivery events</h3><p>Look up the recipient in activity. A delivery means the receiving server accepted the message. For a hard bounce, correct the address before trying again.</p></article></div><a className="pill" href={consoleUrl+"?open=emailpad"}>Open EmailPad</a></section>)}

export function LaunchGuide(){return (<div className="mist"><section className="wrap block" id="guide-vpspad"><small>Getting started</small><h2>VPS Launchpad</h2><div className="steps"><article><small>01</small><h3>Connect a server</h3><p>Add a server in Launchpad. Review the installer before running it on your VPS. The agent connects back to the service and uses a privileged helper for system changes.</p></article><article><small>02</small><h3>Choose a repository</h3><p>Install the Launchpad GitHub App for the repositories you want to deploy. If one is missing, update repository access in GitHub and refresh the list.</p></article><article><small>03</small><h3>Deploy and verify</h3><p>Choose a branch, set the app port and review the deployment settings. Start the deploy, check the logs and open the application to confirm it responds.</p></article></div><a className="pill" href={consoleUrl+"?open=vpspad"}>Open VPS Launchpad</a></section></div>)}

export function Story(){return (<section className="wrap block split" id="work"><div><small>Our work</small><h2>Two ways to work with Dimarak</h2><p>Use our own software when you need to deploy an app or send customer email. EmailPad and VPS Launchpad share a Dimarak account so developers can move between them.</p><a className="pill" href="/products">Our products</a></div><div><small>For organisations</small><h2>A project shaped around your team</h2><p>When your equipment, processes or customers need something specific, we work with you on a custom product. A project can start with a single circuit, a web application or both.</p><a className="pill" href="/services">Our services</a></div></section>)}

export function Banner(){return (<div className="banner"><div>Software　✳　Electronics　✳　Dimarak　✳　Software　✳　Electronics</div></div>)}

export function Topics(){return (<div className="mist"><section className="wrap split block" id="topics"><div><small>Contact us</small><h2>How can we help?</h2><p>Choose a topic to open a draft in your email app, or write to <a href="mailto:hello@dimarak.com">hello@dimarak.com</a>.</p><img loading="lazy" src="/assets/team.jpg" alt="A team gathered around a desk" /></div><div><a className="topic" href={"mailto:"+contact+"?subject=Product%20support"}><h3>Product support ↗</h3><p>Describe the issue and include a redacted error message.</p></a><a className="topic" href={"mailto:"+contact+"?subject=Software%20project"}><h3>Software project ↗</h3><p>Tell us who will use the app and what they need to do.</p></a><a className="topic" href={"mailto:"+contact+"?subject=Electronics%20project"}><h3>Electronics project ↗</h3><p>Share the device requirements, operating conditions and prototype stage.</p></a><a className="topic" href={"mailto:"+contact+"?subject=Partnerships"}><h3>Partnerships ↗</h3><p>Introduce your organisation and the collaboration you have in mind.</p></a></div></section></div>)}
