type Repository = { fullName: string };

export function repositoryList<T extends Repository>(repos: T[], account: string, query = "") {
  const owner = (repo: T) => repo.fullName.split("/")[0];
  const counts = new Map<string, number>();
  for (const repo of repos) counts.set(owner(repo), (counts.get(owner(repo)) ?? 0) + 1);
  const accounts = Array.from(counts).sort(([a], [b]) => a.localeCompare(b));
  const active = counts.has(account) ? account : "";
  const term = query.trim().toLowerCase();
  const matches = repos.filter(r => (!active || owner(r) === active) && r.fullName.toLowerCase().includes(term));
  return { accounts, active, matches };
}

export function appName(repository: string) {
  return (repository.split("/")[1] ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "").slice(0, 40).replace(/-$/, "");
}

export function suggestedPorts(used: number[]) {
  const taken = new Set(used);
  const ports: number[] = [];
  for (let port = 13000; ports.length < 2 && port <= 65535; port++) {
    if (!taken.has(port)) ports.push(port);
  }
  return ports;
}
