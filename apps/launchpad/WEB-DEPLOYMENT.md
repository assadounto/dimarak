# Dimarak VPS Launchpad web deployment

## GitHub App integration

For a workspace without a shared app, open **GitHub → Connect GitHub** as
the workspace owner. Create the private app on GitHub and authorize it in
the same browser. Select **Install GitHub App**, choose only the required
repositories and refresh the repository list. Choose **Create project**
beside a repository to select a branch and VPS. This workflow deploys
single-app projects. Existing multi-service stacks use the CLI for new code.

The registration flow saves encrypted app credentials in the existing
Launchpad database. Preserve its data volume and service secret. Disconnect
removes authorization from the workspace. Manage installation permissions
on GitHub. The following manual configuration is optional for shared apps.

Register a GitHub App owned by the Dimarak organization or account. Set its user authorization callback URL to the console origin followed by `/github/callback`. Give it repository Contents read-only and Metadata read-only permissions. Enable installation on other accounts if customers will use it. A webhook is unnecessary for this manual deployment integration.

Copy `github-app.example.json` to `data/github-app.local.json` and replace the placeholders with the app ID, client ID, client secret, app slug and generated PEM private key. JSON-escape newlines in the private key. Keep this file private and restart the console. The data directory is excluded from source archives and Git.

Workspace owners can then open GitHub, connect their account, and install the app for selected repositories. Return to Launchpad and refresh the page after installation. Create a project to select its repository and branch. Deployment uses a short-lived installation token restricted to the selected repository and Contents read access. The token is sent to the enrolled VPS agent over HTTPS. Previously installed agents need the current agent version to use this flow.

Disconnecting a workspace removes its stored user token. To remove GitHub's installation permissions too, use GitHub's installed-app settings.

The web console supports customer-owned Ubuntu/Debian VPS servers. Sign in through Dimarak Accounts, create a project and connect the VPS from its project details.

## Requirements

- Node.js 22+ for the console, with a configured Dimarak Accounts integration and a distinct `DIMARAK_SERVICE_SECRET` of at least 32 characters.
- A publicly reachable HTTPS console origin for remote agents. Set `PUBLIC_ORIGIN` to that origin and enable `COOKIE_SECURE=true`. The Dimarak portal and API also need reachable production URLs.
- A dedicated VPS with systemd, Python 3, curl, sudo, SSH and outbound HTTPS. Deployment can install Docker, Compose and proxy packages on supported systems. Point the app hostname's DNS at the VPS.
- For private repositories, install GitHub CLI and provide a repository-scoped token at agent installation. Public repositories require no token.

## Connect and deploy

1. Create a project and enter the VPS address, GitHub repository, app port, domain and environment settings.
2. Open project details and select Connect VPS. Run the displayed installer on the VPS and enter the one-time enrollment token. The agent runs as root to administer Docker and the reverse proxy. Install it only on a server you control.
3. Run checks, then deploy. The agent polls the console over HTTPS. Inspect operation history, container logs and resource information in project details.
4. Set environment variables and redeploy to apply them. Scale up to eight replicas after the first successful deployment.
5. For an encrypted local backup, install `age` on the VPS and enter a public age recipient. Keep its matching private recovery key off the VPS. Backups include managed database snapshots and deployment configuration. Recover using the original Launchpad CLI tools and recovery key.

## Security and limitations

Workspace owners can enqueue operations. Enrollment credentials are single-use and expire after 30 minutes. Agent credentials are stored privately on the VPS and hashed in the console database. Environment values in queued jobs are encrypted using a key derived from the service secret and removed when the job finishes. Protect and back up the service secret. Rotate agent credentials by revoking and reinstalling the agent.

This is a development implementation. The agent has root privileges, and deployment builds code from the selected repository. Use a dedicated server and trusted repositories. Review the security model, TLS, audit retention, rate limiting and recovery procedures before public rollout. The console currently does not provision cloud servers, bill customers, configure automatic GitHub deployments, schedule remote backups or restore backups from the browser. Those operations remain future work or CLI workflows.

An interrupted running job is not automatically retried. Inspect the VPS before submitting another deployment. Deployment output is stored in `/opt/dimarak-vps-agent/job-<id>.log` on the VPS. Agent installation is versioned at enrollment; updates require an explicit reinstall.
# Import existing server projects

Workspace owners can choose **Projects → Import from server**, select an online
VPS agent, and scan. The read-only scan recognizes Launchpad-managed deployments
with `.launchpad-owner` and `compose.yml` under `/opt/apps/<app>/production`
and optionally `development`. Review the detected settings and enter the
deployed Git branches before importing. Import creates a workspace plan only.
It does not deploy, migrate, or change the server. Unmanaged applications cannot
be identified reliably and must be configured manually.

Agents installed before server discovery was added need an update. On the VPS,
download `/agent.py` from your trusted Launchpad HTTPS origin, verify it, then
install it as `/opt/dimarak-vps-agent/agent.py` with root ownership and restart
`dimarak-vps-agent` using systemctl. Keep the existing config and scripts.
# Restricted agent installation

New installations create separate `dimarak-agent` and `dimarak-build` system
accounts. The agent receives jobs over HTTPS and can invoke only the root-owned
helper through sudo. The helper verifies the server's Ed25519 signature, agent
identity, expiry and single-use job ID before executing an operation. The
signing key is derived from the Launchpad service secret. Rotating that secret
requires securely updating the pinned public key on each installed helper.

The installer requires sudo, visudo, OpenSSL with Ed25519 support, Python 3 and
systemd. It refuses to overwrite an existing installation or matching accounts.
Existing root agents are not automatically migrated. Review and back up their
configuration, arrange a maintenance window, revoke the old registration and
install the new agent on a dedicated test VPS first. Preserve application data
and review any existing CLI account before changing the installation.

The helper still performs privileged Docker and host operations. The design
requires a security review and Linux integration testing before public use.


## Existing multi-service CLI stacks

For an existing root-owned CLI stack, append `--stack NAME` to the agent
installation command. This is a separate, explicit grant for that stack.
In **VPS servers**, select **Check stacks** to refresh the active release and
container status. A server with no approved stacks can still manage single-app
plans. **Redeploy current release** rebuilds only the approved release already
on disk using the existing server settings. It can restart services. The helper
checks the release identifier and acquires the same lock as the CLI. Use the CLI
to deploy new source revisions or change proxy routes. A self-hosted console
may briefly disconnect when its own container is replaced.
