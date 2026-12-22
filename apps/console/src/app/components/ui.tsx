import { type ReactNode } from "react";
import {
  Bell,
  Users,
  LayoutGrid,
  Building2,
  Cloud,
  Cpu,
  Database,
  Mail,
  Server,
  X,
  type LucideIcon,
} from "lucide-react";
import type { Product, Activity } from "../types";

export const iconMap: Record<string, LucideIcon> = {
  mail: Mail,
  server: Server,
  database: Database,
  cpu: Cpu,
};
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "D";
export const date = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={`brand ${small ? "brand-small" : ""}`}>
      <span className="brand-mark" aria-hidden="true" />
      <span className="wordmark">Dimarak</span>
    </span>
  );
}
export function ProductIcon({ product }: { product: Product }) {
  const Icon = iconMap[product.icon] || Cloud;
  return (
    <span className={`product-icon ${product.color}`}>
      <Icon size={23} strokeWidth={1.7} />
    </span>
  );
}
export function Status({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "green" | "blue" | "amber";
}) {
  return (
    <span className={`status ${tone}`}>
      <i />
      {children}
    </span>
  );
}
export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-symbol">
        <Icon size={24} />
      </span>
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}
export function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="modal-shade" onClick={onClose}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <h2>{title}</h2>
          <button className="icon-button light" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function ActivityIcon({ label }: { label: string }) {
  const team = label.startsWith("Invitation") || label.endsWith("joined the workspace");
  const Icon = team ? Users : label.endsWith("preview enabled") ? LayoutGrid : Building2;
  return (
    <span className="activity-dot">
      <Icon size={17} />
    </span>
  );
}

export function ActivityList({ items, limit }: { items: Activity[]; limit: number }) {
  return items.length ? (
    <div className="activity-list">
      {items.slice(0, limit).map((item) => (
        <div className="activity-row" key={item.id}>
          <ActivityIcon label={item.label} />
          <div>
            <strong>{item.label}</strong>
            <small>
              {date(item.created_at)} ·{" "}
              {new Date(item.created_at).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </small>
          </div>
        </div>
      ))}
    </div>
  ) : (
    <Empty icon={Bell} title="No activity yet">
      Workspace activity will appear here.
    </Empty>
  );
}
