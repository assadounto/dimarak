import { useState, type ReactNode } from "react";
import { Heading, Table, type Workspace } from "../../../../packages/ui/Dashboard";
import { Guide } from "./Guide";
export type Mail = {
  id: string;
  recipient: string;
  subject: string;
  status: string;
  sender: string;
  created_at: string;
  ses_id: string;
};
export type Incoming = {
  id: string;
  subject: string;
  sender: string;
  address: string;
  received_at: string;
  read_at: string;
  body: string;
};
export type Dashboard = {
  mode: string;
  region: string;
  portal: string;
  integrated: boolean;
  workspace?: Workspace;
  inboundEnabled: boolean;
  messages: Mail[];
  incoming: Incoming[];
  inboxes: { id: string; address: string }[];
  counts: Record<string, number>;
  days: { day: string; count: number }[];
  domains: {
    domain: string;
    dkim: string;
    verified: boolean;
    records: { name: string; value: string; type: string }[];
  }[];
  keys: { id: string; name: string; prefix: string; revoked_at: string; last_used: string }[];
  suppressions: { email: string; reason: string; created_at: string }[];
};
export type Action = "send" | "reply" | "message" | "inbox" | "incoming" | "key" | "domain" | "revoke";
export type Open = (action: Action, id?: string) => void;
export const date = (s: string) =>
  s ? new Date(s).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
export const Badge = ({ status }: { status: string }) => (
  <span className={"badge " + status}>{status}</span>
);
function Panel({
  title,
  note,
  action,
  children,
}: {
  title: string;
  note: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <article className="panel">
      <div className="panel-title">
        <div>
          <h2>{title}</h2>
          <p>{note}</p>
        </div>
        {action}
      </div>
      {children}
    </article>
  );
}
function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children}
    </div>
  );
}
function MailTable({ rows, open }: { rows: Mail[]; open: Open }) {
  if (!rows.length)
    return (
      <Empty title="No emails to show">
        <p>Send an email to see its delivery status here.</p>
        <button className="primary" onClick={() => open("send")}>
          Send an email
        </button>
      </Empty>
    );
  return (
    <Table columns={["Recipient", "Subject", "Status", "Submitted", ""]}>
      {rows.map((row) => (
        <tr key={row.id}>
          <td>{row.recipient}</td>
          <td>{row.subject}</td>
          <td>
            <Badge status={row.status} />
          </td>
          <td>{date(row.created_at)}</td>
          <td>
            <button className="link" onClick={() => open("message", row.id)}>
              Details
            </button>
          </td>
        </tr>
      ))}
    </Table>
  );
}
function Activity({ rows }: { rows: Dashboard["days"] }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86400000);
    return {
      label: d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
      count: rows.find((row) => row.day === d.toISOString().slice(0, 10))?.count || 0,
    };
  });
  const max = Math.max(4, ...days.map((d) => d.count));
  return (
    <svg
      viewBox="0 0 620 190"
      role="img"
      aria-label="Messages submitted over the last seven days"
      width="100%"
      height="190"
    >
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <line x1="38" y1={15 + i * 35} x2="610" y2={15 + i * 35} stroke="#edf1ed" />
          <text x="30" y={19 + i * 35} fill="#879388" fontSize="10" textAnchor="end">
            {Math.round((max * (4 - i)) / 4)}
          </text>
        </g>
      ))}
      {days.map(({ count, label }, i) => {
        const x = 58 + i * 80,
          h = count ? (140 * count) / max : 2;
        return (
          <g key={label}>
            <rect x={x} y={155 - h} width="40" height={h} rx="4" fill="#71a981">
              <title>{count} messages</title>
            </rect>
            <text x={x + 20} y="177" textAnchor="middle" fontSize="11" fill="#748078">
              {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
function Overview({ data, open }: { data: Dashboard; open: Open }) {
  const count = (status: string) => data.counts[status] || 0;
  const metrics = [
    ["Emails submitted", Object.values(data.counts).reduce((a, b) => a + b, 0), "↗", "All time"],
    ["Delivered", count("delivered"), "✓", "Confirmed delivery"],
    ["Bounced", count("bounced"), "↶", "Delivery failures"],
    ["Complaints", count("complained"), "!", "Spam feedback"],
  ] as const;
  return (
    <>
      {data.mode === "demo" && (
        <div className="banner">
          <div>
            <strong>You’re in a demo workspace</strong>
            <p>Emails and delivery events are simulated locally. No messages leave this application.</p>
          </div>
          <a href="#docs" className="link">
            Integration guide ↗
          </a>
        </div>
      )}
      <div className="stats">
        {metrics.map(([title, value, icon, caption]) => (
          <article key={title} className="stat">
            <div className="stat-label">
              {title}
              <span className="stat-icon">{icon}</span>
            </div>
            <div className="stat-number">{value.toLocaleString()}</div>
            <small>{caption}</small>
          </article>
        ))}
      </div>
      <div className="overview-grid">
        <Panel title="Sending activity" note="Messages submitted in the last 7 days">
          <Activity rows={data.days} />
        </Panel>
        <Panel title="Delivery breakdown" note="Current message status">
          {[
            ["Delivered", "delivered"],
            ["Accepted", "accepted"],
            ["Delayed", "delayed"],
            ["Bounced", "bounced"],
            ["Complaints", "complained"],
            ["Other", "other"],
          ].map(([label, status]) => (
            <div className="status-row" key={status}>
              <span>
                <i className={status} />
                {label}
              </span>
              <strong>
                {status === "other"
                  ? count("unknown") + count("failed") + count("submitting")
                  : count(status)}
              </strong>
            </div>
          ))}
        </Panel>
      </div>
      <Panel
        title="Recent emails"
        note="Track the latest messages sent through EmailPad."
        action={
          <a href="#emails" className="link">
            View all →
          </a>
        }
      >
        <MailTable rows={data.messages.slice(0, 5)} open={open} />
      </Panel>
    </>
  );
}
export const pages = {
  overview: ["Overview", "Monitor email activity and delivery health.", "send", "Send email"],
  emails: ["Emails", "Inspect transactional emails and their delivery events.", "send", "Send email"],
  inboxes: [
    "Inboxes",
    "Receive, read and reply to messages in your business mailboxes.",
    "inbox",
    "Create inbox",
  ],
  domains: ["Domains", "Verify sending identities and configure DKIM.", "domain", "Add domain"],
  keys: [
    "API keys",
    "Authenticate applications that send email through EmailPad.",
    "key",
    "Create API key",
  ],
  suppressions: ["Suppressions", "Recipients blocked after a permanent bounce or complaint."],
  docs: ["API reference", "Send transactional emails from your application."],
} as const;
export function MailView({
  page,
  data,
  open,
  run,
}: {
  page: keyof typeof pages;
  data: Dashboard;
  open: Open;
  run: (action: "verify" | "simulate" | "refresh" | "copy", id?: string) => void;
}) {
  const [filter, search] = useState("");
  const [title, description, action, label] = pages[page];
  const owner = !data.integrated || data.workspace?.role === "owner";
  const refresh = <button onClick={() => run("refresh")}>Refresh</button>;
  return (
    <>
      <Heading title={title} description={description}>
        {action && (action !== "inbox" || owner) && (
          <button className="primary" onClick={() => open(action)}>
            ＋ {label}
          </button>
        )}
      </Heading>
      {page === "overview" && <Overview data={data} open={open} />}
      {page === "emails" && (
        <article className="panel">
          <div className="filter">
            <input
              id="email-filter"
              type="search"
              placeholder="Search recipient, subject or status"
              value={filter}
              onChange={(e) => search(e.target.value)}
              aria-label="Search emails"
            />
            {refresh}
          </div>
          <MailTable
            rows={data.messages.filter((row) =>
              [row.recipient, row.subject, row.status]
                .join(" ")
                .toLowerCase()
                .includes(filter.toLowerCase()),
            )}
            open={open}
          />
        </article>
      )}
      {page === "inboxes" && (
        <>
          <div className="banner">
            <div>
              <strong>{data.inboundEnabled ? "Inbound email" : "Inbound setup required"}</strong>
              <p>
                {data.mode === "demo"
                  ? "Simulated incoming mail is available in the development workspace."
                  : "Configure your inbound MX record and SES receipt routing to receive email."}
              </p>
            </div>
          </div>
          <Panel title="Mailboxes" note="Addresses belonging to this workspace.">
            {data.inboxes.length ? (
              data.inboxes.map((row) => (
                <div className="status-row" key={row.id}>
                  <strong>{row.address}</strong>
                  {data.mode === "demo" && (
                    <button className="link" onClick={() => run("simulate", row.id)}>
                      Simulate incoming email
                    </button>
                  )}
                </div>
              ))
            ) : (
              <Empty title="No inboxes yet">
                <p>Create a mailbox using a verified sending domain.</p>
              </Empty>
            )}
          </Panel>
          <Panel
            title="Incoming messages"
            note={data.incoming.filter((row) => !row.read_at).length + " unread"}
            action={refresh}
          >
            {data.incoming.length ? (
              <Table columns={["From", "Subject", "Mailbox", "Received", ""]}>
                {data.incoming.map((row) => (
                  <tr key={row.id}>
                    <td>{row.sender}</td>
                    <td>
                      {!row.read_at && <span className="badge active">New</span>} {row.subject}
                    </td>
                    <td>{row.address}</td>
                    <td>{date(row.received_at)}</td>
                    <td>
                      <button className="link" onClick={() => open("incoming", row.id)}>
                        Read
                      </button>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty title="No incoming messages" />
            )}
          </Panel>
        </>
      )}
      {page === "domains" &&
        (data.domains.length ? (
          data.domains.map((row) => (
            <article className="panel" key={row.domain}>
              <div className="domain-card">
                <div className="domain-info">
                  <span className="domain-symbol">◎</span>
                  <div>
                    <h3>{row.domain}</h3>
                    <small>DKIM {row.dkim}</small>
                  </div>
                  <Badge status={row.verified ? "verified" : "pending"} />
                </div>
                <button onClick={() => run("verify", row.domain)}>Refresh verification</button>
              </div>
              {!!row.records.length && (
                <div className="records">
                  <Table columns={["Type", "Name", "Value"]}>
                    {row.records.map((record) => (
                      <tr key={record.name + record.value}>
                        <td>{record.type}</td>
                        <td title={record.name}>{record.name}</td>
                        <td title={record.value}>
                          {record.value}{" "}
                          <button
                            className="link"
                            onClick={() => run("copy", record.name + " " + record.value)}
                          >
                            Copy
                          </button>
                        </td>
                      </tr>
                    ))}
                  </Table>
                </div>
              )}
            </article>
          ))
        ) : (
          <Empty title="Add your first domain">
            <p>Add an identity in SES and publish the DNS records.</p>
          </Empty>
        ))}
      {page === "keys" && (
        <article className="panel">
          {data.keys.length ? (
            <Table columns={["Name", "Key prefix", "Status", "Last used", "Action"]}>
              {data.keys.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td>
                    <code>{row.prefix}…</code>
                  </td>
                  <td>
                    <Badge status={row.revoked_at ? "revoked" : "active"} />
                  </td>
                  <td>{date(row.last_used)}</td>
                  <td>
                    {row.revoked_at ? (
                      "—"
                    ) : (
                      <button className="danger" onClick={() => open("revoke", row.id)}>
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty title="No API keys yet" />
          )}
        </article>
      )}
      {page === "suppressions" && (
        <article className="panel">
          {data.suppressions.length ? (
            <Table columns={["Email address", "Reason", "Added"]}>
              {data.suppressions.map((row) => (
                <tr key={row.email}>
                  <td>{row.email}</td>
                  <td>{row.reason}</td>
                  <td>{date(row.created_at)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty title="No suppressed recipients" />
          )}
        </article>
      )}
      {page === "docs" && <Guide />}
    </>
  );
}
