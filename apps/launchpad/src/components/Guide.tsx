export function Guide() {
  return (
    <section className="panel guide">
      <h2>1. Prepare your VPS</h2>
      <p>
        Use a dedicated Ubuntu or Debian server with root or sudo access, systemd, Python 3, curl, SSH
        and outbound HTTPS. Point your app domain’s DNS record to the VPS. The Launchpad console must
        have a public HTTPS address for remote agents.
      </p>
      <h2>2. Connect the agent</h2>
      <p>
        Create a project with the VPS address. Open the project and select Connect VPS. Run the displayed
        installer on your VPS and paste the one-time token when prompted. The installer sets up a
        dedicated agent account and a privileged helper for signed jobs.
      </p>
      <h2>3. Deploy</h2>
      <p>
        Choose an environment, run checks and deploy. Enter an HTTPS certificate contact email if your
        proxy setup requires one. Public GitHub repositories work without a token. Private repositories
        require GitHub CLI and a repository-scoped token entered during installation.
      </p>
      <h2>4. Operate</h2>
      <p>
        Open project details to view status and logs, scale replicas, set environment variables and
        create encrypted local backups. Redeploy to apply variable changes. Operations appear in the
        history.
      </p>
      <h2>CLI fallback</h2>
      <p>
        The original CLI remains available for advanced operations, including backups and team SSH
        access.
      </p>
      <a className="button secondary" href="/api/cli/download" download="vps-launchpad-0.21.0.tgz">
        Download CLI
      </a>
      <pre>npm install -g ./vps-launchpad-0.21.0.tgz</pre>
    </section>
  );
}
