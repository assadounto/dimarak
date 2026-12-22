import { Panel } from "./Panel";
import type { Product } from "../types";

export function AppBreakdown({ products, onView }: { products: Product[]; onView: () => void }) {
  const groups = [
    { label: "Enabled", color: "azure", count: products.filter((p) => p.enabled).length },
    {
      label: "Available",
      color: "mint",
      count: products.filter((p) => p.available && !p.enabled).length,
    },
    {
      label: "Planned",
      color: "gold",
      count: products.filter((p) => !p.available && !p.enabled).length,
    },
  ];
  const total = products.length;
  const distribution = groups.map((group, i) => ({
    ...group,
    size: total ? (group.count * 100) / total : 0,
    start: (groups.slice(0, i).reduce((sum, g) => sum + g.count, 0) * 100) / (total || 1),
  }));

  return (
    <Panel
      className="breakdown"
      title="App distribution"
      meta={
        <button className="detail" onClick={onView}>
          View catalog
        </button>
      }
    >
      <div className="distribution">
        <div className="app-ring">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <defs>
              {distribution.map((g) => (
                <linearGradient key={g.color} id={g.color} className={g.color} x2="1" y2="1">
                  <stop stopColor="var(--bright)" />
                  <stop offset="1" stopColor="var(--deep)" />
                </linearGradient>
              ))}
            </defs>
            <circle cx="60" cy="60" r="48" stroke="var(--soft)" />
            {distribution
              .filter((g) => g.size)
              .map((g) => (
                <circle
                  key={g.color}
                  cx="60"
                  cy="60"
                  r="48"
                  pathLength="100"
                  stroke={"url(#" + g.color + ")"}
                  strokeDasharray={Math.max(0.2, g.size - 1.1) + " 100"}
                  strokeDashoffset={-g.start}
                  transform="rotate(-110 60 60)"
                />
              ))}
          </svg>
          <div>
            <strong>{total}</strong> Total apps
          </div>
        </div>
        <ul>
          {distribution.map((g) => (
            <li key={g.color} className={g.color}>
              <span className="series">{g.label}</span>
              <strong>{g.count}</strong> <small>{Math.round(g.size)}%</small>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
