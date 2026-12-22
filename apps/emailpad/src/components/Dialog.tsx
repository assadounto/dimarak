import { useEffect, useRef, useState } from "react";
import { request } from "../../../../packages/ui/Dashboard";
import { Badge, date, type Action, type Dashboard, type Incoming } from "./Mail";

const forms = {
  send: ["Send an email", "Send email", "/api/send"],
  reply: ["Reply to email", "Send reply", "/api/send"],
  inbox: ["Create inbox", "Create inbox", "/api/inboxes"],
  domain: ["Add a sending identity", "Add identity", "/api/domains"],
  key: ["Create API key", "Create key", "/api/keys"],
  revoke: ["Revoke API key", "Revoke key", "/api/keys/revoke"],
} as const;

export function MailDialog({
  action,
  id,
  data,
  close,
  refresh,
  notify,
}: {
  action: Action;
  id?: string;
  data: Dashboard;
  close: () => void;
  refresh: () => Promise<void>;
  notify: (msg: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [item, setItem] = useState<Incoming>(),
    [events, setEvents] = useState<{ kind: string; occurred_at: string }[]>();
  const [secret, setSecret] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [reply, setReply] = useState(false);
  const message = data.messages.find((row) => row.id === id);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    let alive = true;
    async function load() {
      if (action === "message") {
        const result = await request<NonNullable<typeof events>>("/api/messages/" + id);
        if (alive) setEvents(result);
      }
      if (action === "incoming") {
        const mail = await request<Incoming>("/api/incoming/" + id);
        if (!alive) return;
        setItem(mail);
        await request("/api/incoming/" + id, {});
        await refresh();
      }
    }
    load().catch((e) => alive && fail(e.message));
    return () => {
      alive = false;
      el.close();
    };
  }, [action, id, refresh]);
  const mode = reply ? "reply" : action;
  const form = mode === "message" || mode === "incoming" ? null : forms[mode];
  const domain = data.domains.find(
    (row) => row.verified && (mode !== "inbox" || !row.domain.includes("@")),
  )?.domain;
  const sender = domain ? (domain.includes("@") ? domain : "hello@" + domain) : "";
  return (
    <dialog ref={ref} id="modal" onCancel={close} aria-label={form?.[0] || "Message details"}>
      <div className="modal-body" id="modal-content">
        {secret ? (
          <>
            <h2>Your API key</h2>
            <p>Copy this key now. It cannot be retrieved later.</p>
            <div className="secret">{secret}</div>
            <div className="form-actions">
              <button
                onClick={() =>
                  navigator.clipboard
                    .writeText(secret)
                    .then(() => notify("Copied to clipboard."))
                    .catch(() => fail("Select and copy the key manually."))
                }
              >
                Copy key
              </button>
              <button className="primary" onClick={close}>
                Done
              </button>
            </div>
          </>
        ) : form ? (
          <>
            <h2>{form[0]}</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                wait(true);
                fail("");
                const input = Object.fromEntries(new FormData(e.currentTarget));
                try {
                  const result = await request<{ key?: string }>(
                    form[2],
                    mode === "revoke" ? { id } : input,
                  );
                  if (result.key) setSecret(result.key);
                  else {
                    close();
                    notify(
                      mode === "send" || mode === "reply"
                        ? "Email submitted."
                        : mode === "domain"
                          ? "Identity added. Review its verification status."
                          : mode === "revoke"
                            ? "API key revoked."
                            : "Inbox created.",
                    );
                  }
                  if (mode === "send") location.hash = "emails";
                  await refresh();
                } catch (e) {
                  fail((e as Error).message);
                } finally {
                  wait(false);
                }
              }}
            >
              {(mode === "send" || mode === "reply") && (
                <>
                  <p>
                    {data.mode === "demo"
                      ? "Try success@example.com, bounce@example.com or complaint@example.com."
                      : "Use an authorized sender and recipient allowed by your SES account."}
                  </p>
                  <label>
                    From
                    <input type="email" name="from" required defaultValue={item?.address || sender} />
                  </label>
                  <label>
                    To
                    <input type="email" name="to" required defaultValue={item?.sender} />
                  </label>
                  <label>
                    Subject
                    <input
                      name="subject"
                      required
                      defaultValue={
                        item
                          ? item.subject.startsWith("Re:")
                            ? item.subject
                            : "Re: " + item.subject
                          : ""
                      }
                    />
                  </label>
                  <label>
                    Message
                    <textarea name="text" required />
                  </label>
                </>
              )}
              {mode === "inbox" && (
                <label>
                  Mailbox address
                  <input
                    name="address"
                    type="email"
                    required
                    defaultValue={domain ? "support@" + domain : ""}
                  />
                </label>
              )}
              {mode === "domain" && (
                <label>
                  Domain or email address
                  <input name="domain" required placeholder="example.com or hello@example.com" />
                </label>
              )}
              {mode === "key" && (
                <>
                  <p>The full key will be shown once. Save it securely.</p>
                  <label>
                    Name
                    <input name="name" required maxLength={80} />
                  </label>
                </>
              )}
              {mode === "revoke" && <p>Applications using this key will lose access immediately.</p>}
              <div className="form-actions">
                <button type="button" onClick={close}>
                  Cancel
                </button>
                <button disabled={busy} className="primary">
                  {form[1]}
                </button>
              </div>
            </form>
          </>
        ) : (
          <>
            {mode === "incoming" &&
              (item ? (
                <>
                  <h2>{item.subject}</h2>
                  <p>
                    From {item.sender} · To {item.address}
                  </p>
                  <div className="incoming-body">{item.body}</div>
                </>
              ) : (
                <p>Loading email…</p>
              ))}
            {mode === "message" && message && (
              <>
                <h2>Message details</h2>
                <p>{message.subject}</p>
                <p>Recipient · {message.recipient}</p>
                <Badge status={message.status} />
                <p>Sender · {message.sender}</p>
                <p>SES ID · {message.ses_id || "Pending"}</p>
                <h3>Delivery events</h3>
                {events?.length ? (
                  events.map((event, i) => (
                    <div className="status-row" key={i}>
                      <strong>{event.kind}</strong>
                      <span>{date(event.occurred_at)}</span>
                    </div>
                  ))
                ) : (
                  <p>Waiting for provider events.</p>
                )}
              </>
            )}
            <div className="form-actions">
              <button onClick={close}>Close</button>
              {item && (
                <button className="primary" onClick={() => setReply(true)}>
                  Reply
                </button>
              )}
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
    </dialog>
  );
}
