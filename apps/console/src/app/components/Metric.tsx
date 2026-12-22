import { ArrowUpRight, type LucideIcon } from "lucide-react";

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
    <article className="metric">
      <span className={tone ? "metric-icon " + tone : "metric-icon"}>
        <Icon size={19} />
      </span>
      <div>
        <small>{label}</small>
        <strong>{count}</strong>
      </div>
      <button onClick={onClick} aria-label={action}>
        <ArrowUpRight size={17} />
      </button>
    </article>
  );
}
