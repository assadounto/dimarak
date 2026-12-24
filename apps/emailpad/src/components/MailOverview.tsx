import {
  Mail,
  Send,
  Globe2,
  Inbox,
  KeyRound,
  ShieldBan,
  MailCheck,
  TriangleAlert,
  ArrowUpRight,
} from "lucide-react";
import { Metric } from "../../../../packages/ui/Metric";
import { Distribution } from "../../../../packages/ui/Distribution";
import { Panel } from "../../../../packages/ui/Panel";
import { History, calendar } from "../../../../packages/ui/History";
import { ProductTools, SetupProgress } from "../../../../packages/ui/ProductTools";
import type { Dashboard, Open } from "./Mail";

const series = [
  { key: "delivered", label: "Delivered", color: "mint" },
  { key: "pending", label: "Other", color: "azure" },
  { key: "issues", label: "Issues", color: "gold" },
] as const;

export function MailOverview({ data, open }: { data: Dashboard; open: Open }) {
  const verified = data.domains.filter((d) => d.verified).length;
  const counts = data.counts;
  const delivered = counts.delivered ?? 0;
  const issues = (counts.bounced ?? 0) + (counts.complained ?? 0) + (counts.failed ?? 0);
  const total = Object.values(counts).reduce((n, v) => n + v, 0);
  const days = new Map(data.days.map((d) => [d.day, d]));
  const emails = () => {
    location.hash = "emails";
  };
  return (
    <>
      <div className="overview-head">
        <div>
          <h1>Email overview</h1>
          <p>
            {data.mode === "demo"
              ? "Demo mode · Messages are simulated and never leave this app."
              : "Monitor email activity and delivery health."}
          </p>
        </div>
        <div className="metrics">
          <Metric
            icon={Send}
            label="Submitted"
            count={total}
            action="View emails"
            onClick={emails}
          />
          <Metric
            icon={MailCheck}
            label="Delivered"
            count={delivered}
            tone="blue"
            action="View emails"
            onClick={emails}
          />
          <Metric
            icon={TriangleAlert}
            label="Issues"
            count={issues}
            tone="purple"
            action="View emails"
            onClick={emails}
          />
        </div>
      </div>
      {data.mode!=="demo"&&<SetupProgress title="Start sending email" steps={[
        {label:verified?"Domain verified":"Verify a domain",done:!!verified,href:"#domains"},
        {label:"Create an API key",done:data.keys.some(key=>!key.revoked_at),href:"#keys"},
        {label:"Review your first email",done:!!data.messages.length,href:"#emails"}
      ]}/>}
      <div className="overview-grid">
        <Distribution
          title="Delivery breakdown"
          caption="Emails"
          groups={[
            { label: "Delivered", count: delivered, color: "mint" },
            { label: "Other", count: total - delivered - issues, color: "azure" },
            { label: "Issues", count: issues, color: "gold" },
          ]}
        />
        <Panel
          title="Recent emails"
          className="recent"
          meta={
            <a className="detail" href="#emails">
              View all
            </a>
          }
        >
          {data.messages.slice(0, 4).map((row) => (
            <button key={row.id} className="feed-row" onClick={() => open("message", row.id)}>
              <span className="activity-dot">
                <Mail size={17} />
              </span>
              <span>
                <strong>{row.subject || "(No subject)"}</strong>
                <small>{row.recipient}</small>
              </span>
              <span className={"badge " + row.status}>{row.status}</span>
            </button>
          ))}
          {!data.messages.length && (
            <div className="first-use">
              <Mail size={26} />
              <strong>No emails yet</strong>
              <button className="detail" onClick={() => open("send")}>
                Send your first email →
              </button>
            </div>
          )}
        </Panel>
        <History
          title="Sending activity"
          unit="email"
          series={series}
          rows={(range) =>
            calendar(range, new Date()).map((d) => {
              const { count = 0, delivered = 0, issues = 0 } = days.get(d.day) ?? {};
              return { ...d, total: count, delivered, issues, pending: count - delivered - issues };
            })
          }
        />
        <ProductTools
          title="Delivery details"
          link="#emails"
          guide="#docs"
          actions={[
            { label: "Send email", icon: Send, run: () => open("send") },
            { label: "Inboxes", icon: Inbox, href: "#inboxes" },
          ]}
          shortcuts={[
            { label: "Domains", icon: Globe2, href: "#domains" },
            { label: "API keys", icon: KeyRound, href: "#keys" },
            { label: "Blocked", icon: ShieldBan, href: "#suppressions" },
          ]}
        >
          {["accepted", "delayed", "bounced", "complained", "failed", "submitting", "unknown"].map(
            (status) => (
              <div key={status} className="stat-line">
                <span>{status}</span>
                <strong>{counts[status] ?? 0}</strong>
              </div>
            ),
          )}
          <a className="resource" href="#domains">
            <Globe2 size={17} />
            {verified} verified {verified === 1 ? "domain" : "domains"}
            <ArrowUpRight size={15} />
          </a>
        </ProductTools>
      </div>
    </>
  );
}
