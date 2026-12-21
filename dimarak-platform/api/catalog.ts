export const products = [
  {
    slug: "emailpad",
    name: "EmailPad",
    category: "Communication",
    description:
      "Transactional email APIs, domain authentication, delivery insights and business inboxes.",
    icon: "mail",
    color: "amber",
    stage: "Developer preview",
    available: true,
    url: process.env.EMAILPAD_URL || "http://127.0.0.1:3042",
    connected: (process.env.EMAILPAD_SERVICE_SECRET || "").length >= 32,
  },
  {
    slug: "vpspad",
    name: "VPS Launchpad",
    category: "Compute",
    description:
      "Deploy and manage virtual private servers, applications and infrastructure from a single console.",
    icon: "server",
    color: "blue",
    stage: "Developer preview",
    available: true,
    url: process.env.VPSPAD_URL || "http://127.0.0.1:3044",
    connected: (process.env.VPSPAD_SERVICE_SECRET || "").length >= 32,
  },
  {
    slug: "storage",
    name: "Cloud Storage",
    category: "Storage",
    description:
      "Secure object storage, file management and access control for your applications.",
    icon: "database",
    color: "violet",
    stage: "Planned",
    available: false,
    url: "",
    connected: false,
  },
  {
    slug: "iot",
    name: "IoT Cloud",
    category: "Electronics & IoT",
    description:
      "Connect devices, manage telemetry, automate workflows and monitor your hardware.",
    icon: "cpu",
    color: "teal",
    stage: "Planned",
    available: false,
    url: "",
    connected: false,
  },
] as const;
