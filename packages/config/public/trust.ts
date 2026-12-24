export const business = {
  name:"Dimarak Limited Company",
  address:"Achimota Mile 7, Accra, Ghana",
  phone:"+233507362381",
  displayPhone:"+233 50 736 2381",
  updated:"2026-12-24",
};

type Policy = {
  title:string;
  intro:string;
  subject:string;
  action:string;
  sections:[string,string,string,string?][];
};

export const policies = {
  privacy:{
    title:"Privacy policy",
    intro:"What Dimarak collects when you visit, contact us or use our products, and how to access or correct your information.",
    subject:"Privacy request",action:"Make a privacy request",
    sections:[
      ["responsibility","Who handles your information?",
        "Dimarak Limited Company, Achimota Mile 7, Accra, Ghana, decides how we use personal information for our website, accounts, enquiries and business operations. Contact us using the details below.",
        "When a customer decides how to use recipient or application data, we may instead process that data under their instructions. If you received an email through EmailPad, the sender can explain why they contacted you."],
      ["contact","Visits and enquiries",
        "Your browser sends network information, including your IP address, to load the site. Our hosting systems may use technical logs to deliver pages, diagnose errors and limit abuse. We count page requests by route without creating a visitor profile.",
        "When you contact us, we need your name, reply email, enquiry type and message to receive and answer the request. Company is optional. We store the submission with a reference and its status for follow-up. Enquiries sent with a connected planner account are linked to it for status tracking. Project messages, shared files, decisions, invoices and payment references are stored for you and Dimarak staff to manage the work and verify payments. When you choose Paystack, we share your account email, invoice amount, currency and a transaction reference with Paystack to process and confirm payment. Enter card or mobile money credentials only on the payment provider’s checkout. Saving an account copy stores your brief and project answers until you delete the copy. Without the required fields the form cannot send. Please leave out passwords, card numbers, PINs and sensitive records."],
      ["products","Accounts and product data",
        "We use account details, sign-in records, invitations, workspace roles and project permissions to authenticate users and control access. A workspace administrator may supply your email address to invite you.",
        "EmailPad handles sender and recipient details, email content, delivery events, bounces and suppression records. VPS Launchpad handles server and repository details, configurations, credentials needed for authorised actions, build logs and deployment history. The data depends on the tools you connect."],
      ["purpose","Why we use it",
        "We use this information to answer requests, prepare quotes, perform agreements, provide support and meet legal obligations. We also have a legitimate interest in securing our systems, preventing abuse and understanding aggregate demand, subject to your rights. Where consent is required, you can withdraw it for future use."],
      ["sharing","Recipients and processing locations",
        "Authorised staff and service providers may access information for hosting, email delivery, support and security. Depending on your setup, these include Amazon SES for email delivery, GitHub for connected repositories and the sign-in provider you select. Workspace permissions affect what your team can see.",
        "Providers and servers selected by customers may process information outside Ghana. Ask us about locations and safeguards for your configuration before sending regulated data. We may disclose information when required by law."],
      ["retention","Keeping and removing information",
        "Retention depends on the purpose. An enquiry may be needed for follow-up, an account record for ongoing service, and a suppression record to prevent further mail to an address. We consider legal recordkeeping, security and unresolved disputes when reviewing deletion requests.",
        "Closing an account does not remove copies held by a workspace owner, an independent provider or on a customer’s VPS. Agree a return or deletion process for project data before ending a service."],
      ["rights","Your choices and rights",
        "Ask us to confirm what we hold, provide access, correct inaccuracies or review a request for deletion or an objection to processing. Include the relevant email or reference, without attaching identity documents. We may need to verify your identity or authority first.",
        "If the request involves a customer’s records, we may need to refer it to that customer. You can also raise a concern with Ghana’s Data Protection Commission."]
    ]
  },
  terms:{
    title:"Terms of service",
    intro:"How accounts, project work, product access and written agreements fit together at Dimarak.",
    subject:"Terms and project agreements",action:"Ask about an agreement",
    sections:[
      ["scope","Who these terms cover",
        "These terms describe use of the Dimarak website, EmailPad and VPS Launchpad, provided by Dimarak Limited Company in Accra, Ghana. Use services only if you have authority to do so. If you act for an organisation, make sure you can commit it to the work you request.",
        "For paid work, review the written proposal, order or service agreement before accepting. Its specific terms govern the agreed work where they differ from this page. Mandatory legal protections continue to apply."],
      ["accounts","Accounts and team access",
        "Keep your contact information current and protect sign-in details, API keys and recovery credentials. Give each person the access they need and remove it when their role changes. Report suspected misuse promptly.",
        "A workspace invitation does not grant permission to use a third party’s repository, domain, mailing list or server. Confirm that authority separately before connecting it."],
      ["projects","Scope, fees and delivery",
        "A demo, enquiry or request for pricing does not place an order. For project work, agree the scope, price, currency, taxes, external costs, milestones, acceptance criteria and support arrangements in writing. Document changes to price or timing before extra work begins.",
        "For hardware, agree component specifications, installation requirements, safety testing and handover. A prototype or site illustration alone does not establish suitability for production use."],
      ["ownership","Materials and intellectual property",
        "You retain your rights in the information and materials you provide. You must have permission for us to use them to carry out the work. We use them as needed to provide and support the agreed service.",
        "Agree ownership and licences for custom code, design files, firmware and documentation in writing. Existing tools, third-party components and open-source software remain subject to their own rights and licences."],
      ["operations","Operating connected services",
        "Email delivery depends on sender configuration and receiving systems. An accepted message may still be filtered. Deployments can affect live data or availability. Review migrations, backups and recovery steps before authorising changes.",
        "Providers you connect may have separate terms, fees or service limits. Any uptime, maintenance, warranty or response commitments for your project belong in its agreement."],
      ["ending","Restrictions and termination",
        "We may restrict affected access to address misuse, a security risk or a legal requirement. Contact us to review a restriction. Before closing a workspace, arrange exports, transfer responsibilities and check which external services continue to run."],
      ["questions","Questions, disputes and changes",
        "If something goes wrong, send us the project reference, a description and the outcome you seek. Follow any dispute procedure in your written agreement. Nothing here removes remedies available under applicable law.",
        "Review the date on this page for updates. Changes to a signed project agreement follow its own amendment process."]
    ]
  },
  cookies:{
    title:"Cookie policy",
    intro:"Which settings your browser keeps, how long sign-in sessions last and what happens if you clear them.",
    action:"Ask about browser storage",subject:"Cookie and browser storage question",
    sections:[
      ["website","The public website",
        "Dimarak’s public pages do not set advertising cookies or use a visitor ID for analytics. The website server records aggregate page request counts by route. It excludes requests marked Do Not Track or Global Privacy Control from these counts.",
        "The counts omit query strings, IP addresses and form messages. Ordinary hosting and security logs are separate. Your browser may cache fonts, images and code to load pages faster."],
      ["planner","Project planner",
        "The project planner saves answers and progress in this browser on dimarak.com. Anyone using the same browser profile can reopen these drafts. Delete them in Saved projects or clear site data. Sending an enquiry shares the final form with Dimarak and removes the local draft. Connecting your account does not upload existing drafts. Saved account copies are separate and remain until deleted in the planner. Opening a copy saves a new draft in this browser."],
      ["console","Dimarak Apps",
        "The dimarak_session cookie keeps you signed in for up to 12 hours. The dimarak_oidc_state cookie helps match a sign-in redirect to the browser that started it. It lasts up to 10 minutes.",
        "Dashboard shortcuts, recent page names, sidebar size and the last activity marked as read are stored in this browser. Clear site data on the relevant subdomain to remove them. The console stores your selected workspace ID under dimarak-workspace in local storage. It can remain between visits until you sign out, change workspaces or clear site data."],
      ["products","EmailPad and VPS Launchpad",
        "EmailPad uses ep_platform_session or ep_session depending on the sign-in route. VPS Launchpad uses vps_launchpad_session. These browser cookies last up to 12 hours and help the products recognise an authenticated session. Access can end earlier."],
      ["choices","Your browser controls",
        "You can clear cookies and local storage in your browser’s site settings. Clear the relevant subdomain as well as the main website. Blocking session cookies may prevent sign-in. On a shared device, sign out before leaving.",
        "When you visit another site, including a connected identity provider or GitHub, that site controls its own cookies and storage."]
    ]
  },
  "acceptable-use":{
    title:"Acceptable use",
    intro:"Rules for sending email, managing servers and using shared workspaces responsibly.",
    action:"Report misuse",subject:"Report suspected misuse",
    sections:[
      ["permission","Work within your permissions",
        "Use accounts, domains, code, devices and data only with permission. Do not impersonate others, bypass access controls, evade service limits, interfere with other workspaces or share access credentials with unauthorised people."],
      ["email","Send mail responsibly",
        "Use a verified sender and an accurate identity. Send messages only where you have permission or another valid basis. Respect opt-outs, bounces, complaints and suppressions. Provide a working unsubscribe method for marketing messages.",
        "Do not send spam, phishing messages or malicious attachments. Do not use scraped or purchased lists, disguise where mail comes from or rotate accounts to bypass a block."],
      ["infrastructure","Protect connected infrastructure",
        "Deploy only software you are entitled to run. Do not host malware, collect credentials deceptively, disrupt networks, use resources without permission or attempt to access another customer’s data.",
        "Keep secrets out of public repositories, support messages and build logs. Review domain and firewall changes carefully before exposing a private service."],
      ["reports","Reports and restrictions",
        "Send the affected service, approximate time, relevant domain and a short description. For unwanted mail, include the message ID if available. Remove private content and do not forward unsafe attachments.",
        "We may investigate, stop affected jobs, restrict sending or suspend access to contain harm. If you believe a restriction was mistaken, contact us with the workspace reference and relevant context."]
    ]
  },
  refunds:{
    title:"Refunds and cancellations",
    intro:"How to change an order, stop project work or ask us to review a payment.",
    subject:"Cancellation or payment review",action:"Request a review",
    sections:[
      ["before","Before you commit",
        "An enquiry or quote request carries no purchase obligation. Check the payment milestones, renewal terms, cancellation arrangements and outside costs in the written agreement before authorising work. We do not apply one voluntary refund window to every project."],
      ["request","How to request a change",
        "Contact us promptly with the project or invoice reference, the date, the amount in question and what you want changed. Tell us if a scheduled build, installation or component order is time-sensitive. Never send a full card number, password or banking PIN."],
      ["review","What we review",
        "We consider the agreement, work delivered, remaining milestones and any authorised costs already incurred. For electronics this may include parts ordered or fabricated. For software it may include completed development or third-party infrastructure charges.",
        "For a duplicate charge, missing deliverable or fault, describe the issue separately. We can then check the payment and discuss correction, completion, replacement or a refund as appropriate."],
      ["services","Stopping an ongoing service",
        "Check the agreed notice and renewal terms. Confirm the end date, any outstanding balance and how you will retrieve data. Removing a connection in Dimarak may leave servers, domains or other subscriptions active with external providers."],
      ["rights","Refund decisions and legal rights",
        "We explain the outcome of the review and, where a refund is due, confirm the amount, payment route and expected timing. A payment provider may take additional time to display the credit.",
        "Applicable consumer rights, cancellation periods and legal refund deadlines take priority over any conflicting project term or voluntary policy. You can raise a concern even if you do not have an invoice number."]
    ]
  },
  "data-processing":{
    title:"Data processing agreements",
    intro:"Request a data processing agreement (DPA) for the specific information and services your organisation plans to use.",
    action:"Request a DPA",subject:"Request a data processing agreement",
    sections:[
      ["scope","When to request an agreement",
        "If Dimarak will handle personal data on your organisation’s instructions, request a DPA before sharing it. This page describes the review process. A binding DPA needs to be agreed separately by the parties."],
      ["map","Describe the data flow",
        "Name your organisation, the service, the purpose and duration of processing, the people affected and the categories of information involved. Include relevant countries, location requirements and who will administer the workspace.",
        "For EmailPad, consider recipients, message content and delivery events. For VPS Launchpad, consider deployment logs, backups, application data and what access is necessary for support. Send categories or fictitious examples only."],
      ["terms","What to cover in the DPA",
        "Identify the controller, processor and authorised contacts. Document instructions, confidentiality, access controls, technical safeguards, incident reporting and assistance with individual rights requests.",
        "Set out how additional providers are appointed, where processing takes place, which transfer safeguards apply and how each party can check compliance. Include audit arrangements and assistance with risk assessments."],
      ["exit","Return, deletion and handover",
        "Specify what happens when work ends, including export formats, deletion timing, backup copies and any legal retention duties. Identify who is responsible for customer-controlled systems and revoking access."],
      ["review","Start the review",
        "Use the request link to share a business contact and a short description of the service. Tell us if your organisation has its own template. Agree a secure way to exchange sensitive documents before sending them."]
    ]
  },
  security:{
    title:"Security and reporting",
    intro:"How to report a suspected vulnerability, protect a workspace and respond to unexpected account activity.",
    action:"Report a security issue",subject:"Private security report",
    sections:[
      ["report","Send a private report",
        "Email our company inbox with the subject “Private security report”. Name the affected product, the time and time zone, what you observed and the possible impact. A redacted screenshot can help.",
        "Keep the first message brief. Do not send passwords, API keys, customer records, private code or exploit files. Ask us to arrange a suitable channel if the details are sensitive."],
      ["incident","If an account may be compromised",
        "From a trusted device, notify the workspace owner, revoke affected credentials and check recent access or deployments. If a repository, email provider or VPS account is affected, contact that provider as well. Preserve relevant timestamps without copying other people’s data."],
      ["limits","Reporting boundaries",
        "This page does not authorise testing. Do not probe systems without written permission, access another person’s records, disrupt services or publish private information. If you encounter unexpected access, stop and report it."],
      ["controls","Protect your workspace",
        "Dimarak uses HTTPS for its public website and sign-in sessions for its apps. Workspace and project permissions help limit access. Give each person the narrowest role they need, review membership regularly and remove unused integrations.",
        "Before a production change, confirm who can approve it and how to recover. Keep independent backups and test restoration. Use the secure connection flow for server credentials, never a support message."]
    ]
  },
  company:{
    title:"Company information",
    intro:"Contact Dimarak Limited Company in Accra, Ghana for product support, project enquiries and business documentation.",
    action:"Email Dimarak",subject:"Company enquiry",
    sections:[
      ["about","What we do",
        "Dimarak Limited Company builds custom software, electronics and connected systems. Our developer products include EmailPad for transactional email and VPS Launchpad for deploying and managing applications."],
      ["enquiries","Projects and support",
        "Use our contact form to describe your goals, timeline and the service you need. For existing work, include your enquiry or project reference. Leave out account credentials, payment details and customer records."],
      ["documents","Business documentation",
        "For procurement, contracting or supplier checks, tell us which documents your organisation needs and who should receive them. Confirm the contracting party and billing details in your written agreement before making a payment."],
      ["verification","Verify a request",
        "If someone asks you to change bank details, disclose a secret or grant access, pause and contact us independently using the details on this page. Do not rely on a phone number or link in the unexpected message."]
    ]
  }
} satisfies Record<string,Policy>;

export type PolicyKey = keyof typeof policies;
export const keys = Object.keys(policies) as PolicyKey[];
