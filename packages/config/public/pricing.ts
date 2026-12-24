export const offers = {
  email:{name:"EmailPad",topic:"EmailPad pricing",summary:"Send receipts, account alerts and verification emails from your domain.",
    factors:["Typical monthly email volume","Peak sending periods","Domains and integration needs"],
    brief:"I’d like to discuss EmailPad pricing. Our expected monthly volume, sending domains and busiest periods are…",link:"/products/emailpad"},
  vps:{name:"VPS Launchpad",topic:"VPS Launchpad pricing",summary:"Deploy from GitHub and manage projects on servers you rent from your hosting provider.",
    factors:["Number of servers and projects","Team members and environments","Migration and setup support"],
    brief:"I’d like to discuss VPS Launchpad pricing. Our server count, projects and migration needs are…",link:"/products/vpspad"},
  custom:{name:"Custom software",topic:"Software quote",summary:"Plan a storefront, an internal dashboard or a workflow your existing tools can’t handle.",
    factors:["Core features and user roles","Existing systems and data transfers","Target launch and support needs"],
    brief:"I’d like a software quote. The people using it, the main task and our target launch are…",link:"/services/software"},
  hardware:{name:"Electronics projects",topic:"Electronics quote",summary:"Take a circuit or connected device from early requirements to a working prototype.",
    factors:["Power and operating conditions","Components and firmware","Prototype quantity and testing"],
    brief:"I’d like an electronics quote. The device should do the following, in these conditions, at this quantity…",link:"/services/electronics"},
  enterprise:{name:"Enterprise requirements",topic:"Enterprise requirements",summary:"Bring technical, procurement and operations teams into one scope discussion.",
    factors:["Teams, sites and expected usage","Security and procurement requirements","Rollout, training and support expectations"],
    brief:"I’d like to discuss enterprise requirements. Our sites, integration needs, security review and rollout timeline are…",link:"/contact#topics"},
} as const;
export type Offer = keyof typeof offers;
