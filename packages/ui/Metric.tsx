import React from "react";
import { type LucideIcon } from "lucide-react";

type Props = {
  icon: LucideIcon;
  tone?: "blue" | "purple";
  label: string;
  count: number;
  action: string;
  onClick: () => void;
};

export function Metric({ icon: Icon, tone, label, count, action, onClick }: Props) {
  return (
    <button className="metric" onClick={onClick} aria-label={action + ", " + count}>
      <span className={tone ? "metric-icon " + tone : "metric-icon"}>
        <Icon size={19} />
      </span>
      <div>
        <small>{label}</small>
        <strong>{count}</strong>
      </div>
    </button>
  );
}
