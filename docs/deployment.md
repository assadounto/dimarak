# Deployment with VPS Launchpad

## First release

Keep compose.yaml and launchpad.stack.json at the repository root. With the updated VPS Launchpad CLI, run `vps-launchpad setup`, select **Multi-service project → GitHub repository → Monorepo**, then choose this repository and its deployment branch. Confirm all nine services and the expected hostnames. Select the VPS, save the project, check the proxy and configure the server environment.

Run `vps-launchpad deploy --all --project=dimarak --dry-run` to fetch and preview the saved GitHub stack. For an interactive release use `vps-launchpad deploy` and review the commit before confirming. The CLI uses the GitHub CLI login and normal SSH access. No automated release runs when you push.

Keep production values on the VPS in ~/.vps-launchpad/stacks/dimarak/.env. Configure DNS, verified account mail, AWS email delivery and authentication providers separately. Use the CLI to stage and deploy. Direct Compose invocation bypasses shared-proxy detection. The deployment sources do not include production data, migrations from the local demo, or offsite backups.

## Upgrade an existing installation

The website, EmailPad and Launchpad use the `website`, `emailpad` and `launchpad` targets of `apps/Frontend.Dockerfile`. Compose builds all three from the `apps/` context. The account console, API, Keycloak and proxy keep their own builds. The frontend builder uses BuildKit for its npm cache. Public links default to `https://apps.dimarak.com/` and `hello@dimarak.com` in Docker. To customize them set the public build arguments `NEXT_PUBLIC_CONSOLE_URL` and `NEXT_PUBLIC_CONTACT_EMAIL` on the website build. Keep all secrets in server settings.

The changed Compose and Dockerfile paths require a one-time approval. Use the updated Launchpad CLI and run `vps-launchpad deploy`. Select the saved GitHub project. Review the deployment files and select **Set up or refresh Server Owner access** once to approve the updated Compose and Dockerfiles. Keep the existing owner, host and SSH port. Then choose **Deploy everything**. Launchpad detects an existing shared proxy automatically. Preserve the server environment and the PostgreSQL volumes. Back up settings and persistent data before rolling out a release.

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
