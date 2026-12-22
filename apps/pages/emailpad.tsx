import { useState } from "react";
import { AppBar, Gate, ProductPage, Sidebar, usePage, useDashboard, request } from "../shared/Dashboard";
import { MailView, pages, type Action, type Dashboard } from "../emailpad/ui/Mail";
import { MailDialog } from "../emailpad/ui/Dialog";

const items = {
  overview: "◫ Overview",
  emails: "✉ Emails",
  inboxes: "▣ Inboxes",
  domains: "◎ Domains",
  keys: "⌘ API keys",
  suppressions: "⊘ Suppressions",
  docs: "⌁ API reference",
};
export default function EmailPad() {
  const { data, session, error, refresh } = useDashboard<Dashboard>("/api/dashboard", 4000);
  const page = usePage(items) as keyof typeof pages;
  const [dialog, show] = useState<{ action: Action; id?: string }>();
  const [notice, notify] = useState("");
  async function run(action: "refresh" | "simulate" | "verify" | "copy", id?: string) {
    try {
      if (action === "copy" && id) {
        await navigator.clipboard.writeText(id);
        notify("Copied to clipboard.");
        return;
      }
      if (action === "simulate") {
        await request("/api/inboxes/simulate", { id });
        notify("Simulated incoming email received.");
      }
      if (action === "verify") {
        await request("/api/domains/refresh", { domain: id });
        notify("Domain verification refreshed.");
      }
      await refresh();
    } catch (e) {
      notify((e as Error).message);
    }
  }
  return (
    <ProductPage product="emailpad">
      {!data ? (
        <Gate product="emailpad" session={session} error={error} refresh={refresh} />
      ) : (
        <>
          <div id="shell" className="shell">
            {data.integrated && <AppBar product="emailpad" />}
            <aside className="sidebar">
              <a className="brand" href="#overview">
                <span className="logo">✳</span>EmailPad
              </a>
              <div className="workspace">
                <div className="avatar">E</div>
                <div>
                  <strong>{data.workspace?.workspaceName || "EmailPad Workspace"}</strong>
                  <small>{data.mode === "demo" ? "Development workspace" : data.region}</small>
                </div>
              </div>
              {data.integrated && (
                <a className="link back-link" href={data.portal}>
                  ← Dimarak Console
                </a>
              )}
              <Sidebar items={items} label="WORKSPACE" page={page} />
              <div className="sidebar-bottom">
                <span className="green-dot" />
                <div>
                  <strong>Sending infrastructure</strong>
                  <small>Amazon SES · SNS</small>
                </div>
              </div>
            </aside>
            <main>
              <header className="topbar">
                <span>
                  Workspace <span className="muted">/</span> <strong>{pages[page][0]}</strong>
                </span>
                <span className="environment">
                  {data.mode === "demo" ? "◉ Demo mode" : "◉ AWS mode"}
                </span>
              </header>
              <div className="main-content">
                {(error || notice) && (
                  <div className="notice flex items-center justify-between gap-2" role="status">
                    {error || notice}
                    <button className="link" aria-label="Dismiss" onClick={() => notify("")}>
                      ×
                    </button>
                  </div>
                )}
                <section id="content" aria-live="polite">
                  <MailView
                    key={page}
                    data={data}
                    page={page}
                    open={(action, id) => show({ action, id })}
                    run={run}
                  />
                </section>
              </div>
            </main>
          </div>
          {dialog && (
            <MailDialog
              {...dialog}
              data={data}
              close={() => show(undefined)}
              refresh={refresh}
              notify={notify}
            />
          )}
        </>
      )}
    </ProductPage>
  );
}
