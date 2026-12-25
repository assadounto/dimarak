import { useState, type ReactNode } from "react";
import { Heading, Table, type Workspace } from "../../../../packages/ui/Dashboard";
import { Inbox, KeyRound, Globe2, CircleOff, Mail, Plus, type LucideIcon } from "lucide-react";
import { MailOverview } from "./MailOverview";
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
  days: { day: string; count: number; delivered: number; issues: number }[];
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
function Empty({ title, children, icon:Icon=Mail }: { title: string; children?: ReactNode; icon?:LucideIcon }) {
  return (
    <div className="empty mail-empty">
      <Icon size={24}/>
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
  if (page === "overview") return <MailOverview data={data} open={open} />;
  return (
    <>
      <Heading title={title} description={description}>
        {action && (action !== "inbox" || owner) && (
          <button className="primary" onClick={() => open(action)}>
            <Plus size={16}/> {label}
          </button>
        )}
      </Heading>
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
              <Empty icon={Inbox} title="No inboxes yet">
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
                  <span className="domain-symbol"><Globe2 size={21}/></span>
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
          <Empty icon={Globe2} title="Add your first domain">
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
            <Empty icon={KeyRound} title="No API keys yet"><p>Create a key to connect your application to EmailPad.</p></Empty>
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
            <Empty icon={CircleOff} title="No suppressed recipients"><p>Addresses blocked after a permanent bounce or complaint will appear here.</p></Empty>
          )}
        </article>
      )}
      {page === "docs" && <Guide />}
    </>
  );
}
