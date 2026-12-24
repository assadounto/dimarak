export const services = {
  software: {
    name: "Software development", topic: "software", art: "web", anchor: 0,
    headline: "Software built around your", accent: "team.",
    description: "Give customers a place to book, order or track progress. Bring the work behind each request into one view for your team.",
    tags: ["Customer portals", "Business dashboards", "API integrations"],
    examples: [
      ["Bookings", "Fill a slot without a phone call", "art-booking.svg", "Choose a time", "Reserve the slot", "Send confirmation", "Customers see available times. Staff can move a booking without updating a second calendar.", "I want customers to book online and my team to manage the schedule in one place."],
      ["Stock", "Find stock across branches", "art-stock.svg", "Record a sale", "Update stock", "Flag low supply", "A store manager can check another branch before turning a customer away or ordering more stock.", "I want a dashboard that shows stock across branches and flags items to reorder."],
      ["Repairs", "Keep customers up to date", "repair.jpg", "Log a repair", "Assign a technician", "Share progress", "A customer can follow a repair from drop-off to collection. Private technician notes stay with the team.", "I want a repair portal with customer updates and private notes for technicians."],
    ],
    steps: [
      ["Map the work", "Walk through one real request. Identify where people copy data, wait for approval or lose track of changes."],
      ["Try the screens", "Test an interactive prototype with the people who use it. Agree on permissions and connections to existing tools."],
      ["Launch in stages", "Check the data transfer and test key tasks with a small group before rolling out to the rest of the team."],
    ],
    question: "Can we keep our existing software?",
    answer: "Often, yes. We’ll check which interfaces and exports are available and where changes need to flow in both directions.",
    prompt: "Which tools do you use today, and which task takes the most time?",
  },
  electronics: {
    name: "Electronics design", topic: "electronics", art: "circuit", anchor: 1,
    headline: "From a sketch to a working", accent: "device.",
    description: "Turn a device idea into a prototype you can put on a workbench. We design the circuit, write the firmware and test how the two work together.",
    tags: ["Circuit boards", "Embedded software", "Prototype testing"],
    examples: [
      ["Sensor", "Measure between site visits", "logger.jpg", "Wake the board", "Read the sensor", "Store a sample", "A battery-powered logger records temperature locally between visits, even where there’s no network.", "I want to prototype a battery-powered sensor that stores readings offline."],
      ["Controls", "Make a device easier to use", "controls.jpg", "Press a button", "Read the input", "Show the mode", "A physical control panel gives operators a clear indication of the selected mode without needing a phone.", "I need a control board with physical buttons and clear status indicators."],
      ["Prototype", "Test a board revision", "bench.jpg", "Power up", "Run test firmware", "Compare readings", "A test fixture checks the same signals on each prototype so engineers can compare board revisions.", "I want a repeatable bench test for our next circuit board revision."],
    ],
    steps: [
      ["Define the constraints", "Agree on size, power source, operating conditions and the signals the device needs to read or control."],
      ["Build the prototype", "Choose components, lay out the board and write firmware for the key functions."],
      ["Review the measurements", "Compare bench results against the requirements. Identify changes for the next revision and agree which design files to hand over."],
    ],
    question: "Do I need a finished schematic?",
    answer: "A sketch and a description of the intended behaviour are enough for a first conversation. If you already have a board, tell us what works and what you want to change.",
    prompt: "What should the device sense or control, and where will it be used?",
  },
  ai: {
    name: "AI for business", topic: "ai", art: "ai", anchor: 3,
    headline: "Less typing. More time for", accent: "review.",
    description: "Turn invoices, messages and documents into drafts your team can check. Decide which steps to automate and which decisions stay with people.",
    tags: ["Document extraction", "Draft replies", "Human review"],
    examples: [
      ["Invoices", "Catch a mismatch before approval", "art-invoice.svg", "Read the invoice", "Compare totals", "Flag a mismatch", "The invoice lists 24 units. The order lists 20. A reviewer sees both figures before anything is posted.", "I want to extract invoice details and flag differences against purchase orders for review."],
      ["Support", "Draft a reply from your policies", "art-advisor.svg", "Read the request", "Find the policy", "Draft a reply", "An agent compares a suggested answer with the returns policy, edits it and decides whether to send it.", "I want support staff to review draft replies based on our current policies."],
      ["Requests", "Route incoming enquiries", "art-routing.svg", "Read the message", "Suggest a team", "Confirm routing", "A message mentioning both billing and repairs goes to a person for review instead of being assigned automatically.", "I want to sort incoming requests by team and send ambiguous cases to a reviewer."],
    ],
    steps: [
      ["Choose one task", "Define a useful result and the mistakes that matter most. Start with anonymised examples and agree on data handling."],
      ["Test difficult cases", "Compare outputs with human-reviewed answers, including incomplete documents and conflicting information."],
      ["Keep people in control", "Add a review queue, decide who approves an action and use corrections to check performance over time."],
    ],
    question: "What happens when the AI gets it wrong?",
    answer: "We design a review step where staff can inspect the source, correct a result or reject it. We agree on the actions that always require approval.",
    prompt: "Which documents or messages take the most time, and who checks the result?",
  },
  connected: {
    name: "Connected systems", topic: "Connected system", art: "monitor", anchor: 2,
    headline: "See what’s happening", accent: "on site.",
    description: "Connect sensors and equipment to a dashboard. Give your team a clear view of changing conditions, missed readings and alerts across locations.",
    tags: ["Remote monitoring", "Equipment automation", "Alerts"],
    examples: [
      ["Water", "Spot a falling tank level", "tank.jpg", "Read the level", "Compare the limit", "Notify the team", "A site manager can see the last reading and decide whether someone needs to visit the tank.", "I want to monitor water levels remotely and alert our site team when levels fall."],
      ["Equipment", "Notice a silent machine", "pump.jpg", "Check the signal", "Detect a gap", "Request a check", "When a device stops reporting, its dashboard shows the last contact time instead of treating an old reading as current.", "I want to see which machines stopped reporting and when they last connected."],
      ["Lighting", "Check lighting across sites", "lighting.jpg", "Set a schedule", "Check the state", "Report exceptions", "The facilities team sees where lights remain on after closing and can check whether a local override is active.", "I want scheduled lighting with local overrides and a dashboard for exceptions."],
    ],
    steps: [
      ["Survey the site", "Identify equipment, available power, network coverage and the people who should respond to alerts."],
      ["Connect one location", "Test a sensor and dashboard together. Check how the system handles missing data and network outages."],
      ["Expand with confidence", "Review alerts with operators, document local overrides and agree on a maintenance plan before adding sites."],
    ],
    question: "What if the site loses internet access?",
    answer: "We can design local storage for readings and mark gaps on the dashboard. Remote notifications depend on connectivity, so we plan local behaviour separately.",
    prompt: "Which readings matter, how many sites are involved and who needs an alert?",
  },
} as const;

export type Service = keyof typeof services;
export const serviceKeys = Object.keys(services) as Service[];
