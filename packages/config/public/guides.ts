export const results = [
  ["202", "Accepted", "EmailPad submitted the message. Save its ID and check Activity for delivery events. Acceptance doesn’t confirm inbox placement."],
  ["400", "Provide text or HTML content", "Include a non-empty text or html string. Check that from and to each contain one address and subject is a single line."],
  ["401", "Valid API key required", "Check that the backend loaded EMAILPAD_API_KEY and sent it as a Bearer token. Never paste it into a support request."],
  ["403", "Sender email address or domain must be verified", "Verify the address or its domain in the same workspace as the API key. If the error mentions workspace access, check that EmailPad is enabled."],
  ["409", "Idempotency key already used for a different message", "Only reuse the same key for the same message. If the error mentions suppression, investigate the bounce or complaint before sending again."],
  ["429", "Hourly sending limit reached", "Pause the queue. Check whether the hourly, workspace daily or account daily limit was reached before resuming."],
  ["502", "Email submission unknown. Check the message history before retrying.", "Look up the message first. A timeout can leave the outcome unknown. Avoid sending a duplicate with a fresh key."],
];
export const paths = [
  ["New GitHub project", [
    ["Connect your VPS", "Add your server in VPS Launchpad. Review the agent installation and wait for the server to appear online."],
    ["Choose the source", "Give the GitHub App access to the repository. Create a project, select that server and choose the repository and branch."],
    ["Match the app settings", "For a monorepo, set the app’s root directory. Check the build settings, environment variables and internal port against your start command."],
    ["Deploy and verify", "Review the commit, start the deployment and follow the build logs. Check the health result and open the app to test a real user flow."],
  ]],
  ["Imported CLI stack", [
    ["Find the running stack", "Open the connected server, refresh its services and import the supported Launchpad stack. Check the service names against the running project."],
    ["Check eligibility", "Select a healthy app service with a supported local build and no mounted data. Keep databases and persistent volumes separate. Verify your backups first."],
    ["Link the repository", "Confirm the original repository and branch. For private code, request project or workspace authorization from someone with GitHub access."],
    ["Compare before releasing", "Use Check commits to compare the running revision with the latest one. Review any migrations before deploying the selected service, then verify its logs and health."],
  ]],
] as const;
export const help = [
  ["EmailPad", "My DNS records are still pending", "Compare each record name, type and value with the entries in EmailPad. Some providers add the domain automatically. Check for a repeated suffix, then retry verification after DNS updates."],
  ["EmailPad", "The API returned 202 but the email hasn’t arrived", "Search Activity for the message ID. Check the recipient address, bounce events and suppressions. If delivered, ask the recipient to check their spam folder."],
  ["EmailPad", "Can I send to an unverified recipient?", "In the SES sandbox, use a verified recipient or the mailbox simulator. Sending to other addresses requires production access in the sending region."],
  ["EmailPad", "Can I keep my existing inbox?", "Keep the existing MX records for incoming mail. Add the sending records shown for your domain without replacing your inbox routing."],
  ["Launchpad", "A GitHub repository is missing", "Check the account filter, GitHub App installation and selected repositories. An organization may require approval. Refresh the repository list after access changes."],
  ["Launchpad", "My build fails in a monorepo", "Find the first failing command in the logs. Check the root directory, package manager, lockfile and build script. Confirm required build variables are present."],
  ["Launchpad", "The health check failed", "Compare the internal port with the app’s listening port. Check that the app listens on the container network and that the health path responds without signing in."],
  ["Launchpad", "A custom domain is pending", "Compare the DNS targets with the project’s domain settings. Check for conflicting address records and confirm the app responds internally before retrying verification."],
  ["Launchpad", "An imported service cannot deploy", "Refresh server services and check eligibility. Confirm the project has repository access and the selected application has a supported build and no mounted data."],
];
