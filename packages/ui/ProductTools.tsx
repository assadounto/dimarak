import { ArrowRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import { Panel } from "./Panel";
import type { ReactNode } from "react";

type Action = { label: string; icon: LucideIcon; href?: string; action?: string; run?: () => void };
type Props = {
  actions: Action[];
  shortcuts: Action[];
  children: ReactNode;
  guide: string;
  title: string;
  link: string;
};

function Tool({ item, large, green }: { item: Action; large?: boolean; green?: boolean }) {
  const Icon = item.icon;
  const content = large ? (
    <>
      <span className="product-icon">
        <Icon size={18} />
      </span>
      <strong>{item.label}</strong>
      <ArrowUpRight size={17} />
    </>
  ) : (
    <>
      <span>
        <Icon size={17} />
      </span>
      {item.label}
    </>
  );
  const className = large ? "app-tile" + (green ? " blue" : "") : "";
  return item.href ? (
    <a className={className} href={item.href}>
      {content}
    </a>
  ) : (
    <button className={className} data-action={item.action} onClick={item.run}>
      {content}
    </button>
  );
}

export function ProductTools({ actions, shortcuts, children, guide, title, link }: Props) {
  return (
    <div className="tools">
      <Panel title="Quick actions">
        <div className="tool-buttons">
          <div className="product-grid">
            {actions.map((item, i) => (
              <Tool large green={i === 1} key={item.label} item={item} />
            ))}
          </div>
          <div className="shortcuts">
            {shortcuts.map((item) => (
              <Tool item={item} key={item.label} />
            ))}
          </div>
        </div>
        <div className="workspace-directory">
          <div className="panel-heading">
            <h2>{title}</h2>
            <a className="detail" href={link}>
              View all
            </a>
          </div>
          {children}
        </div>
      </Panel>
      <a className="guide" href={guide}>
        <strong>Getting started</strong>
        <span>
          Open guide <ArrowRight size={14} />
        </span>
      </a>
    </div>
  );
}

export function SetupProgress({title,steps}:{title:string;steps:{label:string;done:boolean;href:string}[]}){
  const complete=steps.filter(s=>s.done).length;
  if(complete===steps.length)return null;
  return <details className="setup-progress" open>
    <summary>{title} <span>{complete} of {steps.length} complete</span></summary>
    <ol>{steps.map(({label,done,href},i)=><li key={href}>
      <a href={href}><b aria-hidden="true">{done?"✓":i+1}</b>
        {done&&<span className="sr-only">Completed · </span>}{label}
        <ArrowUpRight size={15} aria-hidden="true"/>
      </a>
    </li>)}</ol>
  </details>
}
