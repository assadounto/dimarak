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

## Local VPS Pad upgrades

### Releases

Owners can enable branch tracking in Project → Deployments. Enabling captures the current head as a baseline. Every 90 seconds the web process checks GitHub for newer branch heads. It coalesces pushes, checks DNS and pins the queued job to that revision. It never sends a GitHub token to the browser. A failed deployment is not automatically retried. Changing a project plan turns tracking off. Re-enabling skips any pushes that happened while tracking was off.

Pull request previews are manually approved public projects on the shared Dimarak VPS. Only build reviewed code. The preview gets a unique hostname, host port, project directory and commit. It does not copy production secrets. It shares the VPS and Docker daemon. Preview retirement is manual. Removing a plan alone leaves its container and routes in place.

Rollback rebuilds a known successful commit with current settings. It does not restore database contents or dependencies fetched outside the repository. Take a backup before schema changes. Rolling updates require two or more healthy replicas with unchanged domain and ports. Database migrations and infrastructure changes may still interrupt service. Build feedback includes filtered BuildKit events and phases. Full build output stays in root-only job logs. The app log follower requests a snapshot every 15 seconds while visible.

### Domains

Alias redirection is optional and uses HTTP 307 to preserve the path and method. Custom rules accept up to 20 distinct exact local paths. No arbitrary Caddy syntax or chained redirects are accepted. Managed Dimarak hosting uses the existing wildcard record. For custom names, connecting the root or www counterpart still requires DNS verification for each hostname.

Cloudflare creation is opt-in. Set VPS_DNS_WORKSPACE to the authorized workspace ID, VPS_DNS_ZONE to the exact zone, VPS_DNS_ZONE_ID to its identifier and VPS_DNS_TOKEN to a token scoped to that zone. The owner reviews records and requests creation. Existing conflicting records are left alone. Provider calls can partially succeed. Recheck before retrying. No credentials are included in this release.

### Servers, project controls and monitoring

Update both the Python agent and its assembled deployment script together before enabling new features. Restart the polling service only when no job is running. Existing helper installations do not acquire these capabilities solely from a dashboard update. Agent polls report bounded measurements. Charts retain up to 60 recent samples at 15-second intervals. Long jobs can leave gaps. Services, volumes, backup names, UFW status and reboot flags refresh with the service scan.

The second environment remains the development slot and can be used for staging. Owners can restrict a project's visibility to owners. Resource limits apply per replica on the next deployment. Use one fixed hourly or daily UTC operation per environment. The service skips busy or offline slots without backfilling. Cleanup is daily only and only considers this project's unused generated image tags beyond the newest three. Encrypted backups use a public age recipient. Restore locally with vps-launchpad restore and the matching private identity.

Monitoring checks the primary HTTPS endpoint on a verified public IPv4 VPS every five minutes. A failed DNS check, TLS problem, HTTP error, latest failed deployment, stale telemetry or resource usage at 90% or higher can raise an alert. Docker's unless-stopped policy handles exited app containers. Monitoring does not force-restart unhealthy or manually stopped services. For optional email delivery set VPS_RESEND_KEY and VPS_ALERT_FROM to a Resend credential and verified sender. Notifications go to the enabling owner's account email on status changes. Check provider readiness before enabling.

### Marketplace

The fixed WordPress, MySQL, MongoDB, PostgreSQL, Redis and n8n templates bind to loopback. Use an SSH tunnel and finish initial setup privately. Installation requires the agent, Docker Compose and free disk space. Definitions and generated credentials remain under /opt/dimarak-vps-agent/marketplace/<instance> on the VPS. Redis uses a separate redis.conf. The PostgreSQL and Redis data browsers are read-only. Owners can start, stop, restart and back up managed services. Review storage and Compose state before retrying a failed installation. Next.js opens the existing repository flow.

### Managed services

Under **VPS servers → Databases**, create a managed instance and save the one-time URL in your password manager. The local port listens on the VPS loopback interface. Use **Manage service** for the private address, resource usage, attached app containers and access controls.

For each trusted project on the same VPS, open **Settings → Runtime and access**. Select one database and optionally one Redis instance. Save and deploy to join the two service networks and supply `DATABASE_URL` and `REDIS_URL`. Remove any conflicting file assignments first. Attached projects share network access and the service credential. To isolate development data, create separate development instances.

For a remote client, use SSH forwarding or explicitly enable an external TLS gateway. The latter starts a separate Python 3.12 Alpine container, publishes a TCP port on all IPv4 interfaces and accepts requests for the database from the listed public IPv4 addresses only. It requires OpenSSL, Docker image access and a free high port. The provider firewall and DNS are managed separately. Restrict inbound traffic at the provider too. [Docker firewall guidance](https://docs.docker.com/engine/network/packet-filtering-firewalls/)

Load the certificate from the service detail page. Use certificate and hostname verification. The gateway accepts TLS from the first byte, including [PostgreSQL direct negotiation](https://www.postgresql.org/docs/17/libpq-connect.html#LIBPQ-CONNECT-SSLNEGOTIATION). For MySQL or clients without direct TLS, save the certificate and downloaded [stunnel configuration](https://www.stunnel.org/static/stunnel.html) together, start stunnel in that directory and connect to its loopback port. Adjust the local listening port if occupied. The final hop on the VPS uses the service’s Docker network.

Disable the gateway to revoke external access. Enabling it again generates a new certificate. Update clients before the displayed expiry. After a password rotation, update remote clients and redeploy attached apps. An old session can stay connected. Recovery from a database backup still uses the encrypted download and local restore workflow.

### Connection strings

An owner can load connection strings in a managed service or under **Project databases → Connection URLs and external access**. The CLI integration uses the verified project's generated PostgreSQL or Redis credential file. Secrets are masked until revealed and the panel clears after a minute or when the tab is hidden. Copies remain in the system clipboard. Keep connection strings out of source control.

**Test connection** checks database access inside the service container without returning its password. DNS, the external network and client TLS configuration need separate verification. External URLs appear only with a running, unexpired gateway. Use the matching service.pem for the connection panel, or use the named certificate alongside the downloaded stunnel configuration. MySQL uses the local tunnel URL. Disable a project gateway before removing the CLI project or its Docker network.

### Local checks

From apps/launchpad run node --test, node --import tsx test/dashboard.tsx and python -B test/test-agent-local.py. Run npm run build:launchpad from the repository root. The tests use simulated GitHub, Cloudflare, email and agent data. They are not live VPS integration tests.
