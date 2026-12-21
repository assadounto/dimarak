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
