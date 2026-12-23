import React from "react";
import type { ReactNode } from "react";
import { Panel } from "./Panel";
export type DistributionGroup = { label: string; color: "azure" | "mint" | "gold"; count: number };

export function Distribution({
  groups,
  title,
  caption,
  meta,
}: {
  groups: DistributionGroup[];
  title: string;
  caption: string;
  meta?: ReactNode;
}) {
  const total = groups.reduce((n, group) => n + group.count, 0);
  const distribution = groups.map((group, i) => ({
    ...group,
    size: total ? (group.count * 100) / total : 0,
    start: (groups.slice(0, i).reduce((sum, g) => sum + g.count, 0) * 100) / (total || 1),
  }));

  return (
    <Panel className="breakdown" title={title} meta={meta}>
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
            <strong>{total}</strong> {caption}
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
