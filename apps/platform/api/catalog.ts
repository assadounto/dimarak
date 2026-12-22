const catalog = [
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
    secretKey: "EMAILPAD_SERVICE_SECRET",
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
    secretKey: "VPSPAD_SERVICE_SECRET",
  },
  {
    slug: "storage",
    name: "Cloud Storage",
    category: "Storage",
    description: "Secure object storage, file management and access control for your applications.",
    icon: "database",
    color: "violet",
    stage: "Planned",
    available: false,
    url: "",
    secretKey: null,
  },
  {
    slug: "iot",
    name: "IoT Cloud",
    category: "Electronics & IoT",
    description: "Connect devices, manage telemetry, automate workflows and monitor your hardware.",
    icon: "cpu",
    color: "teal",
    stage: "Planned",
    available: false,
    url: "",
    secretKey: null,
  },
] as const;

// Only the server reads service credentials. Public catalog entries contain no keys or secrets.
export function serviceSecret(slug: string) {
  const key = catalog.find((item) => item.slug === slug)?.secretKey;
  return key ? (process.env[key] ?? "") : "";
}

export const products = catalog.map(({ secretKey, ...product }) => ({
  ...product,
  connected: secretKey !== null && (process.env[secretKey] ?? "").length >= 32,
}));
