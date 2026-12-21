const consoleUrl=process.env.CONSOLE_URL || 'http://127.0.0.1:3040/';
const contact=process.env.CONTACT_EMAIL || 'hello@dimarak.com';
const esc=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function login(app){
  const url=new URL(consoleUrl);
  if(app) url.searchParams.set('open',app);
  return esc(url.href);
}
export const pages={
 '/':['Home','Custom software &amp;<br>electronics for business','Dimarak builds websites, AI tools, business software, electronics and automation systems. Explore projects, EmailPad and VPS Launchpad.'],
 '/products':['Products','Dimarak Products','Send customer emails with EmailPad and deploy apps with VPS Launchpad.'],
 '/services':['Services','Engineering services','Custom software development, electronics design and connected systems for companies.'],
 '/developers':['Developers','Developer Guides','Connect your domain, server and GitHub repository to Dimarak.'],
 '/about':['About','About Dimarak','Learn how Dimarak develops software and electronics products and works with businesses.'],
 '/contact':['Contact','Talk to Dimarak','Get help with an app or discuss a software or electronics project.']
};
const mark=`<span class="brand-mark" aria-hidden="true"></span>`;
const brand=`<a class="brand" href="/">${mark}Dimarak</a>`;
const doodles=`<svg class="sketch" viewBox="0 0 1000 300" fill="none" stroke="white" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<path d="M484 74l-6-9m12 0q-2-6-1-8m11 12q0-4 2-6m9 10 6-6M246 102q4-2 11-1m-14 10q12-5 27-4M824 207q14-6 29-4m-26-5q5-2 11-1"/>
<path d="M768 127l4-7 7 7q7-13 13-18l-7 3m7-3 1 8M334 257l-17-1 10-4-11-7 12-1-8-11 11 4v-14q7 7 12 17"/>
<path d="M131 176c-5 5-13-1-6-7-12-3 4-19 7-6 0-10 14-4 8 5l-3 1m-3 0 7 6m-10-2 9 7M675 239c-8-1-2-9 2-9 4-12 17-2 11 4 11-6 11 12 0 8 6 6-7 10-10 4l-10 1z"/></svg>`;
const button=(url,label)=>`<a class="pill" href="${url}">${label}</a>`;
const heading=(k,t)=>`<small>${k}</small><h2>${t}</h2>`;
const photo=(id,alt='')=>`<img loading="lazy" src="/assets/${id}.jpg" alt="${alt}">`;
const chart=`<div class="chart"><strong>Weekly delivery</strong><div>${[42,76,64,39,91,72,29].map(h=>`<i style="--h:${h}%"></i>`).join('')}<span>Delivered<b>98.6%</b>Messages<b>1,562</b></span></div></div>`;
function preview(vps=false){
  return `<div class="mini ${vps?'night':''}" aria-hidden="true">
    <div class="toolbar">${mark}${vps?'VPS Launchpad':'EmailPad'}<span>Overview　 ${vps?'Projects　 Servers':'Domains　 Activity'}　 Docs　　 ◯</span><em>Open console</em></div>
    <div class="stage"><div class="scene"><img src="/assets/${vps?'desk':'work'}.jpg" alt="">${vps?'':chart}</div>
    <div class="pitch"><strong>${vps?'Deploy apps<br>on your own<br>server':'Email built for<br>your app'}</strong>
    ${vps?'<i>✳</i>':'<p>Send receipts, account alerts and verification messages from your domain.</p>'}
    <em>Get started</em> <em>Learn more</em></div></div>
    <div class="micro">${vps?'Connect a VPS　 →　 Select a repository　 →　 Deploy':'Domain setup　　 Delivery events　　 API keys'}</div>
  </div>`;
}
const showcase=`<div class="wrap pair">${['EmailPad','VPS Launchpad'].map((title,i)=>`<a href="/products#${i?'vpspad':'emailpad'}"><div class="frame">${preview(i)}</div><h3>${title} ↗</h3><p>${i?'Deploy from GitHub to a VPS you own.':'Send transactional email from your domain.'}</p></a>`).join('')}</div>`;
const checks=items=>`<ul>${items.map(x=>`<li>${x}</li>`).join('')}</ul>`;
const art={
 mail:'<rect x="12" y="27" width="76" height="52" rx="8" fill="#89e1ff"/><path d="M12 33l38 29 38-29v40H12" fill="#4379fc"/><path d="M12 76l38-23 38 23" fill="#3053df"/><circle cx="78" cy="28" r="16" fill="#86d620"/><path d="M71 28l5 5 10-11" stroke="white" stroke-width="4" fill="none"/>',
 chip:'<path d="M30 9v82M50 9v82M70 9v82M9 30h82M9 50h82M9 70h82" stroke="#a3c6d6" stroke-width="6"/><rect x="17" y="17" width="66" height="66" rx="9" fill="#182b51"/><rect x="28" y="28" width="44" height="44" rx="5" fill="#08b0fa"/><path d="M56 29L35 55h13l-4 16 21-26H51" fill="white"/>',
 server:[12,40,68].map((y,i)=>`<rect x="13" y="${y}" width="74" height="23" rx="6" fill="${['#7060ff','#4135be','#282173'][i]}"/><circle cx="28" cy="${y+11}" r="4" fill="#6dffd2"/><path stroke="white" stroke-width="3" d="M55 ${y+11}h20"/>`).join(''),
 user:'<circle cx="50" cy="50" r="42" fill="#ffe6ec"/><circle cx="50" cy="36" r="17" fill="#ff817e"/><path d="M20 78q30-50 60 0q-30 28-60 0" fill="#ed3862"/>',
 code:'<rect x="4" y="16" width="92" height="70" rx="8" fill="#dfe8ee"/><path d="M8 32h84v49H8" fill="white"/><circle cx="14" cy="24" r="3" fill="tomato"/><circle cx="23" cy="24" r="3" fill="orange"/><circle cx="32" cy="24" r="3" fill="#46ce64"/><path d="M35 45L21 56l14 11m30-22 14 11-14 11m-10-27L45 72" stroke="#ff444e" stroke-width="6" fill="none"/>'
};
const icon=id=>`<svg class="icon" aria-hidden="true" viewBox="0 0 100 100">${art[id]}</svg>`;
const products=[
 ['emailpad','EmailPad','Transactional email','When a customer signs up, requests a password reset or completes an order, your app can send the next message from your own domain. Check delivery events when someone says their email never arrived.',['Domain verification','API keys','Delivery history','Bounce handling','Complaint events','Suppression list'],[
 ['Verify a domain','Add the sending domain in EmailPad. Copy each DNS record into your DNS provider, then check verification before using a sender on that domain.'],
 ['Connect your app','Create an API key in your workspace and save it as a server-side secret. Start with a receipt or verification message addressed to a verified test recipient.'],
 ['Read delivery events','Look up the recipient in activity. A delivery means the receiving server accepted the message. For a hard bounce, correct the address before trying again.']]],
 ['vpspad','VPS Launchpad','Application deployment','Bring a VPS you already rent. Select a GitHub repository, choose a branch and follow the deployment from your browser. You can also import supported projects already managed by Launchpad.',['Your own server','GitHub App','Branch selection','Deployment logs','Project import','Manual deploys'],[
 ['Connect a server','Add a server in Launchpad. Review the installer before running it on your VPS. The agent connects back to the service and uses a privileged helper for system changes.'],
 ['Choose a repository','Install the Launchpad GitHub App for the repositories you want to deploy. If one is missing, update repository access in GitHub and refresh the list.'],
 ['Deploy and verify','Choose a branch, set the app port and review the deployment settings. Start the deploy, check the logs and open the application to confirm it responds.']]]
];
function product(i){
 const [slug,name,k,description,list]=products[i];
 return `<section class="wrap block split" id="${slug}"><div>${heading(k,name)}<p>${description}</p>${checks(list)}${button(login(slug),'Open '+name)}</div>
 <div class="stack"><div class="browser">${preview(i)}</div><div class="browser">${photo(i?'studio':'engineering')}</div>${icon(i?'server':'mail')}</div></section>`;
}
function guide(i){
 const [slug,name,,,,steps]=products[i];
 return `<section class="wrap block" id="guide-${slug}">${heading('Getting started',name)}<div class="steps">${steps.map(([t,p],n)=>`<article><small>0${n+1}</small><h3>${t}</h3><p>${p}</p></article>`).join('')}</div>${button(login(slug),'Open '+name)}</section>`;
}
const portfolio=[
 ['Web development',0,'Build a storefront, booking site or customer portal.','web'],
 ['Circuit design',1,'Turn a device idea into a working circuit board.','circuit'],
 ['AI for business',0,'Extract invoice details or draft replies for review.','ai'],
 ['Equipment automation',2,'Control pumps, lighting and machinery with sensors.','automation'],
 ['Business dashboards',0,'Compare sales and stock across all your locations.','dashboard'],
 ['Remote monitoring',2,'Get an alert when temperature or water levels change.','monitor'],
 ['Cloud deployment',0,'Move your app to a VPS and plan for higher traffic.','cloud'],
 ['Embedded software',1,'Give devices local controls that work offline.','embedded'],
 ['APIs & integrations',0,'Connect orders, payments and reporting across your apps.','api']
];
const gallery=`<section class="service-grid" id="services" aria-labelledby="services-title">
 <div class="wrap">
  <div class="service-intro"><div><small>Our services</small><h2 id="services-title">What we can do</h2></div>
   <p>We build websites and business software, design electronics and connect equipment to dashboards your team can use from anywhere.</p>
  </div>
  <div class="service-cards">${portfolio.map(([label,area,description,visual],i)=>`
   <a href="/services#area-${area}" aria-describedby="service-desc-${i}">
    <div class="service-art art-${visual}" aria-hidden="true"></div>
    <h3>${label}</h3><span hidden id="service-desc-${i}">${description}</span>
   </a>`).join('')}
  </div>
 </div>
</section>`;
const mobile=`<section class="wrap split devices"><div>${heading('Across devices','Check in from anywhere')}<p>Look up an email on your phone or review a deployment from your laptop. Your Dimarak account brings both tools into the same workspace.</p>${button('/products','Explore Products')}</div><div class="phones" aria-hidden="true">${['EmailPad','Launchpad','Dimarak'].map((t,i)=>`<div>${photo(['team','infrastructure','electronics'][i])}<small>Workspace</small><strong>${t}</strong>${['Delivery activity','Project overview','Your apps'][i]}${[87,64,93,53].map((n,j)=>`<span>${[['Sent','Delivered','Opened','Bounced'],['Build','Release','Deploy','Verify'],['Account','EmailPad','VPS Launchpad','Settings']][i][j]}<i style="width:${n}%"></i></span>`).join('')}</div>`).join('')}</div></section>`;
const banner=`<div class="banner"><div>Software　✳　Electronics　✳　Dimarak　✳　Software　✳　Electronics</div></div>`;
const faq=`<section class="wrap split block faq" id="help"><div>${heading('Common questions','Before you start')}</div><div>${[
 ['Do I need separate accounts?','Use the same Dimarak account for both tools. Open the console, choose your workspace and select the app you need.'],
 ['Can I send to any email address?','While Amazon SES is in sandbox mode, use verified recipients or the SES mailbox simulator. Sending to unverified recipients requires production access in the sending region.'],
 ['Will adding a sending domain change my inbox?','Sending authentication and incoming mail have separate settings. Keep your existing inbox provider’s MX records unless you intend to move incoming mail.'],
 ['Does Dimarak provide a VPS?','You supply the server and manage the hosting bill. Launchpad helps you connect that server and deploy your projects.'],
 ['Can Launchpad edit GitHub Actions?','The read-only GitHub connection can fetch code from selected repositories. It cannot write a workflow file. Start a deployment from Launchpad.'],
 ['What should I include in a support request?','Include the product, approximate time, error message and steps to reproduce it. Remove passwords, tokens, API keys and customer data.']
 ].map(([q,a])=>`<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></section>`;
function contactPanel(){
 return `<section class="wrap split block" id="topics"><div>${heading('Contact us','How can we help?')}<p>Choose a topic to open a draft in your email app, or write to <a href="mailto:${esc(contact)}">${esc(contact)}</a>.</p>${photo('team','A team gathered around a desk')}</div><div>${[
 ['Product support','Describe the issue and include a redacted error message.'],
 ['Software project','Tell us who will use the app and what they need to do.'],
 ['Electronics project','Share the device requirements, operating conditions and prototype stage.'],
 ['Partnerships','Introduce your organisation and the collaboration you have in mind.']
 ].map(([t,p])=>`<a class="topic" href="mailto:${esc(contact)}?subject=${encodeURIComponent(t)}"><h3>${t} ↗</h3><p>${p}</p></a>`).join('')}</div></section>`;
}
const intros={
 '/products':['Our products','Tools for<br>developers','Send email from your domain and deploy apps to your own server with one Dimarak account.','desk',[['EmailPad','#emailpad'],['VPS Launchpad','#vpspad'],['Custom projects','#plan']]],
 '/services':['For businesses','Engineering<br>for your business','We build custom software, design electronics and connect the two. Bring us an early idea or a system your team already uses.','studio',[['Our services','#expertise'],['How we work','#process'],['Start a project','/contact#brief']]],
 '/developers':['Developer guides','Build with<br>Dimarak','Set up transactional email, connect a server and troubleshoot your first deployment.','infrastructure',[['Email setup','#guide-emailpad'],['VPS setup','#guide-vpspad'],['Troubleshooting','#help']]],
 '/about':['About Dimarak','From circuits<br>to software','We are a software and electronics company. We create our own products and work with companies to build technology for their teams and customers.','engineering',[['Our work','#work'],['How we build','#process'],['Talk to us','/contact']]],
 '/contact':['Contact Dimarak','Let’s talk','Tell us what you want to build, ask about a product or get help with an existing setup.','team',[['Write a brief','#brief'],['Other enquiries','#topics'],['Product help','#help']]]
};
function intro(path){
 if(path==='/')return `<div class="hero">${doodles}<div class="hero-copy"><h1>${pages[path][1]}</h1>
 <p>Take bookings online, automate paperwork or monitor equipment from your phone.</p>
 <div class="hero-links">${button('#plan','Plan my project →')}<a href="#use-cases">See project examples ↓</a></div></div></div>`;
 const [label,title,text,image,links]=intros[path];
 return `<section class="cover ${path.slice(1)}"><img src="/assets/${image}.jpg" alt=""><div class="wrap"><small>${label}</small><h1>${title}</h1><p>${text}</p>
 <svg viewBox="0 0 400 155" fill="none" stroke="currentColor" aria-hidden="true">${[0,1,2,3].map(i=>`<g transform="translate(${i*34} ${i*12})"><path d="M10 111h74l95-95h130"/><circle cx="6" cy="111" r="4"/></g>`).join('')}</svg></div></section>
 <div class="jump"><div class="wrap">${links.map(([t,url])=>`<a href="${url}">${t} <span>${url.startsWith('#')?'↓':'↗'}</span></a>`).join('')}</div></div>`;
}
const areas=[
 ['Software development','engineering','We build websites, customer portals and dashboards. We can add AI document processing, connect business tools and tune applications for higher traffic.',['Web applications','Business automation','APIs','Reporting']],
 ['Electronics design','electronics','Start with what a device needs to sense or control. We work through component choices, circuit design, firmware and prototype testing.',['Circuit design','Embedded software','Sensor integration','Prototyping']],
 ['Connected systems','infrastructure','Automate irrigation, lighting or equipment alerts. Connect local controllers to dashboards and plan for outages, manual overrides and missing data.',['Device connectivity','Data collection','Monitoring','Notifications']]
];
function expertise(full=false){
 return `<section class="wrap block" id="expertise">${heading('Services for companies','What we can build for you')}
 <div class="areas">${areas.map(([title,image,text,list],i)=>`<article><a href="${full?'/contact#brief':'/services#area-'+i}" id="area-${i}">${photo(image)}<h3>${title} <span>↗</span></h3></a><p>${text}</p>${full?checks(list):''}</article>`).join('')}</div></section>`;
}
const processSection=`<section class="block mist" id="process"><div class="wrap split"><div>${heading('How we work','From a first conversation to handover')}<p>You might have a sketch, a working prototype or a process that takes too much time. We start by looking at what happens today and what a better result would look like.</p>${button('/contact#brief','Start a project')}</div>
 <div class="timeline">${[
 ['Define the problem','Identify the people using the product, the environment it operates in and the constraints on cost and time.'],
 ['Test the idea','Try the most uncertain part first. That could be a sensor on a workbench, an interactive screen or a connection to an existing API.'],
 ['Build and verify','Test the software and hardware together against agreed requirements. Check what happens when a device loses power or the network goes down.'],
 ['Plan the handover','Agree on documentation, training, deployment and who will maintain each part after launch.']
 ].map(([t,p],i)=>`<div><b>0${i+1}</b><h3>${t}</h3><p>${p}</p></div>`).join('')}</div></div></section>`;
const goals=[
 ['software','Take bookings online','I want customers to see available times, book online and receive a confirmation.'],
 ['ai','Cut repetitive admin','I want to extract details from invoices and flag errors for my team to review.'],
 ['scale','Track sales and stock','I want to see sales and stock across locations in one dashboard.'],
 ['automation','Monitor equipment','I want my team to get an alert when equipment needs attention.'],
 ['electronics','Build a prototype','I want to turn a device idea into a working prototype.']
];
const planner=`<section class="lab block" id="plan"><div class="wrap split">
 <div>${heading('Plan your project','What would you like to do?')}
 <p>Pick a goal to start with a sample request. You can edit it before opening your email app.</p>
 <a class="own-idea" href="/contact?project=Other%20project#brief">Describe my own idea →</a></div>
 <div class="goal-card">
 <div class="goal-list">${goals.map(([,label],i)=>`<button type="button" aria-pressed="${i===0}" data-goal="${i}">${label}</button>`).join('')}</div>
 <small>Your request</small><p aria-live="polite">${goals[0][2]}</p>
 ${button('/contact?project=software&amp;goal=0#brief','Customize my request →')}</div></div></section>
 <script>{
 const card=document.querySelector('.goal-card'), goals=${JSON.stringify(goals)};
 const buttons=card.querySelectorAll('button');
 buttons.forEach((btn,i)=>btn.onclick=()=>{
   buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
   card.querySelector('p').textContent=goals[i][2];
   card.querySelector('a').href='/contact?project='+goals[i][0]+'&goal='+i+'#brief';
 });
 }</script>`;
const story=`<section class="wrap block split" id="work"><div>${heading('Our work','Two ways to work with Dimarak')}<p>Use our own software when you need to deploy an app or send customer email. EmailPad and VPS Launchpad share a Dimarak account so developers can move between them.</p>${button('/products','Our products')}</div><div>${heading('For organisations','A project shaped around your team')}<p>When your equipment, processes or customers need something specific, we work with you on a custom product. A project can start with a single circuit, a web application or both.</p>${button('/services','Our services')}</div></section>`;
function benefits(){
 const cards=[
 ['mail','Your sender address','Use a verified domain for customer messages.'],
 ['server','Your own VPS','Connect an existing server and keep your hosting provider.'],
 ['code','One Dimarak account','Sign in once to switch between EmailPad and VPS Launchpad.'],
 ['chip','Software and electronics','Discuss connected devices, firmware and the apps that support them.'],
 ['user','Developer support','Ask about a DNS record, a deployment or your account.']];
 return `<section class="wrap center block benefits">${heading('The Dimarak platform','Customer Benefits')}<div class="tiles">${cards.map(([id,t,p],i)=>`<article>${icon(id)}<h3>${t}</h3><p>${p}</p>${i===2?button(login(),'Open Console'):''}</article>`).join('')}</div></section>`;
}
const scenarios=[
 ['Retail','Stop selling out-of-stock items','Connect your shop checkout and online store. When someone buys the last item in person, the website stops taking orders for it and EmailPad sends the receipt.','Last unit sold',['Payment confirmed','Online stock set to zero','Receipt sent'],'software','/products#emailpad','Explore EmailPad','support','I want to sync stock across my shop and website.'],
 ['Customer support','Answer returns requests faster','An AI assistant finds the order and checks your return policy. A support agent reviews the proposed reply and refund amount before anything goes to the customer.','Return request',['Order matched','Policy checked','Draft ready for review'],'ai','/services#area-0','Explore AI services','agent','I want to help my team review and answer returns requests.'],
 ['Multi-site sales','Spot a slow branch before closing','Bring each location’s sales into one dashboard. Compare today’s takings with the same day last week, then open the order list for any branch that falls behind.','Daily sales report',['Three branches synced','Sales compared','Branch flagged for review'],'scale','/services#area-0','Explore dashboards','data','I want a live sales dashboard for all our locations.'],
 ['Agriculture','Water only the beds that need it','Soil sensors tell a local controller which irrigation valves to open. Set a time limit for each zone and pause watering from your phone when rain is on the way.','Irrigation control',['Zone 2 below target','Valve opened','Stop timer set'],'automation','/services#area-2','Explore connected systems','farm','I want to control irrigation using soil sensors and a phone.'],
 ['Facilities','Catch a leak before it spreads','Place water sensors under sinks and beside pumps. A local alarm sounds when water appears, and the maintenance team gets the room number and a link to acknowledge the call.','Leak alert',['Water detected in B12','Maintenance notified','Technician assigned'],'electronics','/services#area-2','Explore connected systems','sensor','I want leak alerts that tell our maintenance team exactly where to go.'],
 ['Bookings','Fill cancelled appointments','When a customer cancels, offer the slot to the next person on your waiting list. Once they book, update the calendar and send a confirmation automatically.','Tuesday at 10:30',['Slot reopened','Waitlist offer accepted','Booking confirmed'],'software','/products#emailpad','Explore EmailPad','team','I want a booking system that offers cancelled slots to my waiting list.'],
 ['Cold storage','Know when a freezer warms up','Track freezer temperatures even when Wi-Fi drops. If a reading stays above your chosen limit, sound an alarm on site and notify the duty manager when connected.','Freezer 03',['Limit exceeded','Local alarm sounded','Manager alerted'],'electronics','/services#area-2','Explore connected systems','electronics','I want to monitor freezer temperatures and get alerts when limits are exceeded.'],
 ['Finance','Cut invoice data entry','Extract suppliers, totals and due dates from incoming invoices. Flag duplicate invoice numbers and send exceptions to your team before exporting approved records.','Invoice review',['Invoice details extracted','Duplicate flagged','Review requested'],'ai','/services#area-0','Explore AI services','desk','I want to extract invoice details and flag duplicates for review.'],
 ['Software teams','Release updates from GitHub','Connect your repository to your own VPS. Give the team a repeatable way to deploy a new release and see which build step needs attention if it fails.','Production release',['Commit selected','Build completed','App deployed'],'scale','/products#vpspad','Explore VPS Launchpad','infrastructure','I want a reliable way to deploy from GitHub to our VPS.'],
 ['Manufacturing','Find the cause of lost production time','Record when a machine stops and let the operator select a reason. At shift change, see which faults cost the most time and where to focus maintenance.','Line 2 downtime',['Stop detected','Cause recorded','Shift report updated'],'automation','/services#area-2','Explore connected systems','machine','I want to track equipment downtime and report the causes by shift.']
];
function phone([name,title,,screen,steps,,,,image],i){
 return `<button type="button" class="sample-phone" data-case="${i}" tabindex="-1">${photo(image)}
 <span class="phone-body"><small>${name}</small><b>${title}</b>
 <strong>${screen}</strong>${steps.map(step=>`<span>${step}</span>`).join('')}<em>See how it works ↗</em></span></button>`;
}
const brief=`<section class="wrap block split"><div>${heading('Project enquiries','What are you working on?')}<p>A short description is enough to start. Include who will use the product, what needs to change and any existing equipment or software.</p><p>This opens a draft in your email app for you to review and send to <a href="mailto:${esc(contact)}">${esc(contact)}</a>. Leave out passwords, private keys and confidential data.</p></div>
 <form id="brief" class="brief" action="mailto:${esc(contact)}" method="post" enctype="text/plain"><label>Project type<select name="topic"><option value="software">Custom software</option><option value="ai">AI and workflow automation</option><option value="scale">Scaling business systems</option><option value="electronics">Electronics</option><option value="automation">Equipment automation</option><option>Connected system</option><option>Other project</option></select></label>
 <label>Company (optional)<input name="company" maxlength="100"></label><label>Project description<textarea required name="description" rows="5" maxlength="900" placeholder="We want to…"></textarea></label><button class="pill">Create email draft ↗</button></form></section>
 <script>
 const topic=document.querySelector('.brief select');
 const project=new URLSearchParams(location.search).get('project');
 if(Array.from(topic.options).some(option=>option.value===project))topic.value=project;
 const goal=new URLSearchParams(location.search).get('goal');
 const requests=${JSON.stringify(goals.map(item=>item[2]))};
 const descriptions=${JSON.stringify(scenarios.map(item=>item[9]))};
 const index=new URLSearchParams(location.search).get('example');
 const description=document.querySelector('.brief textarea');
 if(goal!==null && typeof requests[goal]==='string' && !description.value)description.value=requests[goal];
 if(index!==null && typeof descriptions[index]==='string' && !description.value)description.value=descriptions[index];
 document.querySelector('.brief').onsubmit=function(event){
 event.preventDefault();
 const data=new FormData(this);
 location.href=this.action+'?subject='+encodeURIComponent(topic.selectedOptions[0].text+' enquiry')+'&body='+encodeURIComponent([data.get('company'),data.get('description')].filter(Boolean).join('\\n\\n'));
 }</script>`;

const examples=`<section class="project-wall" id="use-cases">
 <div class="wall-copy wrap"><div>${heading('Example projects','How we can help')}</div>
 <p>From filling a cancelled appointment to catching a freezer fault, pick a project to see how it works.</p>
 <div class="wall-actions"><button class="pill" id="show-projects">View all projects</button>
 <button class="wall-motion" aria-label="Pause previews">Ⅱ</button></div></div>
 <div class="phone-wall" aria-hidden="true">${scenarios.map(phone).join('')}</div>
 <dialog class="examples" aria-label="Example projects"><button class="close-projects" aria-label="Close examples">×</button><div class="case-layout">
 <div class="case-index">${heading('Example projects','How we can help')}
 <div class="choices" aria-label="Choose an example" role="group">${scenarios.map(([name],i)=>`<button type="button" aria-controls="example-${i}" aria-pressed="${!i}"><span>${String(i+1).padStart(2,'0')}</span>${name}<i aria-hidden="true">↗</i></button>`).join('')}</div></div>
 <div class="case-stage">
 <div class="case-nav"><button aria-label="Previous example">←</button><button aria-label="Next example">→</button></div>
 ${scenarios.map(([name,title,solution,screen,steps,project,href,link],i)=>`<div class="example" id="example-${i}" ${i?'hidden':''}>
 ${photo(scenarios[i][8])}
 <div class="case-content"><small>${name}</small><h3>${title}</h3><p>${solution}</p>
 <div class="case-links">${button('/contact?project='+project+'&example='+i+'#brief','Discuss a similar project')}<a href="${href}">${link} →</a></div></div>
 <button class="workflow" aria-expanded="false" aria-controls="steps-${i}">View workflow</button>
 <div class="workflow-panel" id="steps-${i}" hidden><small>Sample activity</small><h3>${screen}</h3><ol>${steps.map(step=>`<li>${step}</li>`).join('')}</ol></div>
 </div>`).join('')}
 </div></div></dialog></section>
 <script>{
 const wall=document.querySelector('.project-wall');
 const dialog=wall.querySelector('dialog');
 const motion=wall.querySelector('.wall-motion');
 function pause(value){
   wall.classList.toggle('paused',value);
   motion.textContent=value?'▶':'Ⅱ';
   motion.setAttribute('aria-label',value?'Play previews':'Pause previews');
 }
 const preference=matchMedia('(prefers-reduced-motion: reduce)');
 pause(preference.matches);
 preference.onchange=()=>pause(preference.matches);
 motion.onclick=()=>pause(!wall.classList.contains('paused'));
 const previews=wall.querySelector('.phone-wall');
 const cards=Array.from(previews.children);
 let columns=0;
 function arrange(){
   const count=Number(getComputedStyle(previews).getPropertyValue('--columns'));
   if(!count || count===columns)return;
   columns=count;
   const tracks=Array.from({length:columns},(_,i)=>{
     const track=document.createElement('div');
     track.className='phone-track';
     const group=cards.filter((card,n)=>n%columns===i);
     // The second copy meets the first at the halfway point of the loop.
     track.append(...group,...group.map(card=>card.cloneNode(true)));
     track.style.animationDuration=(group.length*19)+'s';
     return track;
   });
   previews.replaceChildren(...tracks);
 }
 arrange();
 new ResizeObserver(arrange).observe(previews);
 function openProject(i){
   dialog.showModal();
   select(i);
   dialog.scrollTop=0;
 }
 previews.onclick=e=>{
   const card=e.target.closest('[data-case]');
   if(card)openProject(Number(card.dataset.case));
 };
 wall.querySelector('#show-projects').onclick=()=>openProject(0);


 dialog.querySelector('.close-projects').onclick=()=>dialog.close();
 const choices=[...document.querySelectorAll('.choices button')];
 const stage=document.querySelector('.case-stage');
 let active=0;
 function workflow(button,open){
   button.setAttribute('aria-expanded',open);
   button.textContent=open?'Close workflow':'View workflow';
   document.getElementById(button.getAttribute('aria-controls')).hidden=!open;
   button.closest('.example').querySelector('.case-content').inert=open;
 }
 function select(index){
   active=(index+choices.length)%choices.length;
   choices.forEach((item,i)=>{
     const panel=document.getElementById(item.getAttribute('aria-controls'));
     item.setAttribute('aria-pressed',i===active);
     panel.hidden=i!==active;
     workflow(panel.querySelector('.workflow'),false);
   });
   const item=choices[active];
   const row=item.parentElement;
   if(row.scrollHeight>row.clientHeight)row.scrollTop+=item.getBoundingClientRect().top-row.getBoundingClientRect().top-(row.clientHeight-item.offsetHeight)/2;
   if(row.scrollWidth>row.clientWidth)row.scrollLeft+=item.getBoundingClientRect().left-row.getBoundingClientRect().left-(row.clientWidth-item.offsetWidth)/2;
 }
 choices.forEach((item,i)=>item.onclick=()=>select(i));
 stage.querySelectorAll('.case-nav button').forEach((b,i)=>b.onclick=()=>select(active+(i?1:-1)));
 stage.querySelectorAll('.workflow').forEach(b=>b.onclick=()=>workflow(b,b.getAttribute('aria-expanded')!=='true'));
 stage.onkeydown=e=>{
   if(e.key==='Escape')workflow(stage.querySelector('.example:not([hidden]) .workflow'),false);
 };
 let start;
 stage.addEventListener('touchstart',e=>start=e.touches[0],{passive:true});
 stage.addEventListener('touchend',e=>{
   const end=e.changedTouches[0],dx=end.clientX-start.clientX;
   if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(end.clientY-start.clientY))select(active+(dx<0?1:-1));
 });
 }</script>`;
const businessHome=showcase+gallery+benefits()+examples+planner;
function content(path){
 switch(path){
 case '/':return businessHome;
 case '/products':return product(0)+`<div class="mist">${product(1)}</div>`+planner+mobile+faq;
 case '/services':return expertise(true)+planner+processSection;
 case '/developers':return guide(0)+`<div class="mist">${guide(1)}</div>`+faq+gallery;
 case '/about':return story+banner+processSection+planner;
 case '/contact':return brief+`<div class="mist">${contactPanel()}</div>`+faq;
 }
}
function footer(path){
 const groups=[
 ['Products',[['EmailPad','/products#emailpad'],['VPS Launchpad','/products#vpspad'],['Open console ↗',login()]]],
 ['Services',[['Software development','/services#area-0'],['Electronics design','/services#area-1'],['Connected systems','/services#area-2']]],
 ['Dimarak',[['About us','/about'],['Developer guides','/developers'],['Contact us','/contact']]]
 ];
 return `<footer id="footer">
 <div class="foot-inner">
 <div class="foot-invite">
 <svg viewBox="0 0 640 240" preserveAspectRatio="none" aria-hidden="true">${Array.from({length:30},(_,i)=>`<path d="M0 ${203+i*2} C185 ${230-i*7} 195 ${-110+i*11} 360 ${96+i*3} S580 ${260-i*6} 690 ${12+i*4}"/>`).join('')}</svg>
 <div>${heading('Work with Dimarak',path==='/contact'?'Tell us about your idea':'Have a project in mind?')}</div>
 <a class="project-link" href="/contact#brief">Start a project <span>↗</span></a></div>
 <div class="foot-grid"><div class="foot-brand">${brand}<p>Software &amp; electronics</p><a href="mailto:${esc(contact)}">${esc(contact)}</a></div>
 ${groups.map(([group,links])=>`<div class="foot-group"><h3>${group}</h3>${links.map(([label,url])=>`<a href="${url}">${label}</a>`).join('')}</div>`).join('')}</div>
 <div class="foot-base"><span>© ${new Date().getFullYear()} Dimarak</span><a href="#top">Back to top ↑</a></div>
 </div></footer>`;
}
export function render(path){
 const [title,,description]=pages[path];
 const nav=Object.entries(pages).slice(1).map(([url,[label]])=>`<a href="${url}" ${url===path?'aria-current="page"':''}>${label}</a>`).join('');
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | Dimarak</title><meta name="description" content="${description}"><link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"><link rel="preload" href="/assets/quicksand.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/site.css"></head>
 <body data-page="${path}" class="${path==='/'?'home':'inner'}" id="top"><header>${brand}<nav>${nav}</nav>${button(login(),'Open Console')}</header>
 <main>${intro(path)}${content(path)}</main>
 ${footer(path)}
 <aside><a href="${path==='/contact'?'mailto:'+esc(contact):'/contact'}" aria-label="Contact Dimarak"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 17C-1 10 5 3 12 3s10 4 10 9-6 10-13 8l-5 2z"/></svg></a><a href="#top" aria-label="Back to top" hidden>↑</a></aside>
 <script>new IntersectionObserver(([entry])=>entry.target.classList.toggle('in-view',entry.isIntersecting),{rootMargin:'0px 0px -90px'}).observe(document.querySelector('#footer'));const up=document.querySelector('aside a:last-child');function update(){up.hidden=scrollY<500}addEventListener('scroll',update,{passive:true});update()</script></body></html>`;
}






