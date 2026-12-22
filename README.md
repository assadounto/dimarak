# Dimarak deployment sources

This repository contains the deployment sources for Dimarak's website, console, accounts, API, EmailPad, VPS Launchpad, proxy and two databases. It excludes live data, server credentials, Git history and local build products.

## First release

Keep compose.yaml and launchpad.stack.json at the repository root. With the updated VPS Launchpad CLI, run `vps-launchpad setup`, select **Multi-service project → GitHub repository → Monorepo**, then choose this repository and its deployment branch. Confirm all nine services and the expected hostnames. Select the VPS, save the project, check the proxy and configure the server environment.

Run `vps-launchpad deploy --all --project=dimarak --dry-run` to fetch and preview the saved GitHub stack. For an interactive release use `vps-launchpad deploy` and review the commit before confirming. The CLI uses the GitHub CLI login and normal SSH access. No automated release runs when you push.

## Layout

- dimarak-public serves the public site.
- dimarak-platform contains the Next.js console, NestJS API, Keycloak realm, theme and proxy routes.
- emailpad contains the email service.
- vps-launchpad contains the connected web app and CLI.

Keep production values on the VPS in ~/.vps-launchpad/stacks/dimarak/.env. Configure DNS, verified account mail, AWS email delivery and authentication providers separately. Use the CLI to stage and deploy. Direct Compose invocation bypasses shared-proxy detection. The deployment sources do not include production data, migrations from the local demo, or offsite backups.

## Upgrade an existing installation to 0.21.0

Use the updated Launchpad CLI and run `vps-launchpad deploy`. Select the saved GitHub project. Review the deployment files and select **Set up or refresh Server Owner access** once to approve the updated Compose and Dockerfiles. Keep the existing owner, host and SSH port. Then choose **Deploy everything**. Launchpad detects an existing shared proxy automatically. Preserve the server environment and the PostgreSQL volumes. Back up settings and persistent data before rolling out a release.

After approval, preview with `vps-launchpad deploy --all --project=dimarak --dry-run`. Deploy the approved source with `vps-launchpad deploy --all --project=dimarak`. Future changes to pinned Dockerfiles, Compose, Caddy or HTTPS checks require fresh approval.

## Accounts and first-time setup

Use the root `.env.example` as a private input template. Copy it outside the repository and import it with **Check or fill server settings (.env)**. For a fresh stack the CLI generates four internal secrets. Supply a strong Keycloak administrator password, SMTP credentials, and the EmailPad AWS settings. The sender must be verified in the SMTP service. Keep SMTP credentials separate from AWS API keys.

For a new Keycloak database, configure the desired providers before first boot. Use the following callback URLs in the provider consoles.

| Provider | Settings | Authorized callback |
| --- | --- | --- |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `https://accounts.dimarak.com/realms/dimarak/broker/google/endpoint` |
| GitHub | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `https://accounts.dimarak.com/realms/dimarak/broker/github/endpoint` |

Set `OIDC_SOCIAL_PROVIDERS=google,github` to display both buttons. For one provider, enter only that alias and its credential pair. For email-only login leave all five settings blank. Incomplete pairs stop startup. Keycloak imports the realm once. After onboarding, protect and back up the identity database and manage provider rotations through the Keycloak administration console.

On an existing VPS, keep the current provider list and existing Keycloak database. No new client secrets are required for already configured providers. Adding credentials to the import template will not modify an existing realm. The accounts health check requests the actual login form and checks for the advertised providers. This does not verify OAuth consent, email delivery or AWS permissions.
