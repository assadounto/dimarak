export const consoleUrl=process.env.NEXT_PUBLIC_CONSOLE_URL || "http://127.0.0.1:3040/";
export const contact=process.env.NEXT_PUBLIC_CONTACT_EMAIL || "hello@dimarak.com";
export const pages = {
  "/": {
    "title": "Home",
    "description": "Dimarak builds websites, AI tools, business software, electronics and automation systems. Explore projects, EmailPad and VPS Launchpad."
  },
  "/products": {
    "title": "Products",
    "description": "Send customer emails with EmailPad and deploy apps with VPS Launchpad."
  },
  "/services": {
    "title": "Services",
    "description": "Custom software development, electronics design and connected systems for companies."
  },
  "/developers": {
    "title": "Developers",
    "description": "Connect your domain, server and GitHub repository to Dimarak."
  },
  "/about": {
    "title": "About",
    "description": "Learn how Dimarak develops software and electronics products and works with businesses."
  },
  "/contact": {
    "title": "Contact",
    "description": "Get help with an app or discuss a software or electronics project."
  }
} as const;
export const intros = {
  "/products": [
    "Our products",
    "Tools for<br>developers",
    "Send email from your domain and deploy apps to your own server with one Dimarak account.",
    "desk",
    [
      [
        "EmailPad",
        "#emailpad"
      ],
      [
        "VPS Launchpad",
        "#vpspad"
      ],
      [
        "Custom projects",
        "#plan"
      ]
    ]
  ],
  "/services": [
    "For businesses",
    "Engineering<br>for your business",
    "We build custom software, design electronics and connect the two. Bring us an early idea or a system your team already uses.",
    "studio",
    [
      [
        "Our services",
        "#expertise"
      ],
      [
        "How we work",
        "#process"
      ],
      [
        "Start a project",
        "/contact#brief"
      ]
    ]
  ],
  "/developers": [
    "Developer guides",
    "Build with<br>Dimarak",
    "Set up transactional email, connect a server and troubleshoot your first deployment.",
    "infrastructure",
    [
      [
        "Email setup",
        "#guide-emailpad"
      ],
      [
        "VPS setup",
        "#guide-vpspad"
      ],
      [
        "Troubleshooting",
        "#help"
      ]
    ]
  ],
  "/about": [
    "About Dimarak",
    "From circuits<br>to software",
    "We are a software and electronics company. We create our own products and work with companies to build technology for their teams and customers.",
    "engineering",
    [
      [
        "Our work",
        "#work"
      ],
      [
        "How we build",
        "#process"
      ],
      [
        "Talk to us",
        "/contact"
      ]
    ]
  ],
  "/contact": [
    "Contact Dimarak",
    "Let’s talk",
    "Tell us what you want to build, ask about a product or get help with an existing setup.",
    "team",
    [
      [
        "Write a brief",
        "#brief"
      ],
      [
        "Other enquiries",
        "#topics"
      ],
      [
        "Product help",
        "#help"
      ]
    ]
  ]
} as const;
export const goals = [
  [
    "software",
    "Take bookings online",
    "I want customers to see available times, book online and receive a confirmation."
  ],
  [
    "ai",
    "Cut repetitive admin",
    "I want to extract details from invoices and flag errors for my team to review."
  ],
  [
    "scale",
    "Track sales and stock",
    "I want to see sales and stock across locations in one dashboard."
  ],
  [
    "automation",
    "Monitor equipment",
    "I want my team to get an alert when equipment needs attention."
  ],
  [
    "electronics",
    "Build a prototype",
    "I want to turn a device idea into a working prototype."
  ]
] as const;
export const scenarios = [
  [
    "Retail",
    "Stop selling out-of-stock items",
    "Connect your shop checkout and online store. When someone buys the last item in person, the website stops taking orders for it and EmailPad sends the receipt.",
    "Last unit sold",
    [
      "Payment confirmed",
      "Online stock set to zero",
      "Receipt sent"
    ],
    "software",
    "/products#emailpad",
    "Explore EmailPad",
    "support",
    "I want to sync stock across my shop and website."
  ],
  [
    "Customer support",
    "Answer returns requests faster",
    "An AI assistant finds the order and checks your return policy. A support agent reviews the proposed reply and refund amount before anything goes to the customer.",
    "Return request",
    [
      "Order matched",
      "Policy checked",
      "Draft ready for review"
    ],
    "ai",
    "/services#area-0",
    "Explore AI services",
    "agent",
    "I want to help my team review and answer returns requests."
  ],
  [
    "Multi-site sales",
    "Spot a slow branch before closing",
    "Bring each location’s sales into one dashboard. Compare today’s takings with the same day last week, then open the order list for any branch that falls behind.",
    "Daily sales report",
    [
      "Three branches synced",
      "Sales compared",
      "Branch flagged for review"
    ],
    "scale",
    "/services#area-0",
    "Explore dashboards",
    "data",
    "I want a live sales dashboard for all our locations."
  ],
  [
    "Agriculture",
    "Water only the beds that need it",
    "Soil sensors tell a local controller which irrigation valves to open. Set a time limit for each zone and pause watering from your phone when rain is on the way.",
    "Irrigation control",
    [
      "Zone 2 below target",
      "Valve opened",
      "Stop timer set"
    ],
    "automation",
    "/services#area-2",
    "Explore connected systems",
    "farm",
    "I want to control irrigation using soil sensors and a phone."
  ],
  [
    "Facilities",
    "Catch a leak before it spreads",
    "Place water sensors under sinks and beside pumps. A local alarm sounds when water appears, and the maintenance team gets the room number and a link to acknowledge the call.",
    "Leak alert",
    [
      "Water detected in B12",
      "Maintenance notified",
      "Technician assigned"
    ],
    "electronics",
    "/services#area-2",
    "Explore connected systems",
    "sensor",
    "I want leak alerts that tell our maintenance team exactly where to go."
  ],
  [
    "Bookings",
    "Fill cancelled appointments",
    "When a customer cancels, offer the slot to the next person on your waiting list. Once they book, update the calendar and send a confirmation automatically.",
    "Tuesday at 10:30",
    [
      "Slot reopened",
      "Waitlist offer accepted",
      "Booking confirmed"
    ],
    "software",
    "/products#emailpad",
    "Explore EmailPad",
    "team",
    "I want a booking system that offers cancelled slots to my waiting list."
  ],
  [
    "Cold storage",
    "Know when a freezer warms up",
    "Track freezer temperatures even when Wi-Fi drops. If a reading stays above your chosen limit, sound an alarm on site and notify the duty manager when connected.",
    "Freezer 03",
    [
      "Limit exceeded",
      "Local alarm sounded",
      "Manager alerted"
    ],
    "electronics",
    "/services#area-2",
    "Explore connected systems",
    "electronics",
    "I want to monitor freezer temperatures and get alerts when limits are exceeded."
  ],
  [
    "Finance",
    "Cut invoice data entry",
    "Extract suppliers, totals and due dates from incoming invoices. Flag duplicate invoice numbers and send exceptions to your team before exporting approved records.",
    "Invoice review",
    [
      "Invoice details extracted",
      "Duplicate flagged",
      "Review requested"
    ],
    "ai",
    "/services#area-0",
    "Explore AI services",
    "desk",
    "I want to extract invoice details and flag duplicates for review."
  ],
  [
    "Software teams",
    "Release updates from GitHub",
    "Connect your repository to your own VPS. Give the team a repeatable way to deploy a new release and see which build step needs attention if it fails.",
    "Production release",
    [
      "Commit selected",
      "Build completed",
      "App deployed"
    ],
    "scale",
    "/products#vpspad",
    "Explore VPS Launchpad",
    "infrastructure",
    "I want a reliable way to deploy from GitHub to our VPS."
  ],
  [
    "Manufacturing",
    "Find the cause of lost production time",
    "Record when a machine stops and let the operator select a reason. At shift change, see which faults cost the most time and where to focus maintenance.",
    "Line 2 downtime",
    [
      "Stop detected",
      "Cause recorded",
      "Shift report updated"
    ],
    "automation",
    "/services#area-2",
    "Explore connected systems",
    "machine",
    "I want to track equipment downtime and report the causes by shift."
  ]
] as const;
