"use client";
import { ArrowRight, LockKeyhole, ArrowUpRight } from "lucide-react";
import { ProductShell } from "../../../../packages/ui/ProductShell";

import { useState } from "react";
import { Gate, usePage, useDashboard, request } from "../../../../packages/ui/Dashboard";
import { MailView, pages, type Action, type Dashboard } from "./Mail";
import { MailDialog } from "./Dialog";

const items = {
  overview: "Overview",
  emails: "Emails",
  inboxes: "Inboxes",
  domains: "Domains",
  keys: "API keys",
  suppressions: "Suppressions",
  docs: "API reference",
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
  if (!data && session?.integrated && !session.authenticated && session.portal) {
    const portal = new URL(session.portal, location.href);
    portal.searchParams.set("open", "emailpad");
    return (
      <main className="mail-entry">
        <header>
          <a href="/" className="mail-wordmark"><img src="/mark.svg" alt="" width="19" height="36"/>EmailPad</a>
          <a href="/support">Get help <ArrowUpRight size={17} aria-hidden="true"/></a>
        </header>
        <div className="mail-connect">
          <img alt="" width="600" height="460" src="/emailpad-hero.svg"/>
          <div>
            <span className="mail-kicker"><LockKeyhole size={16} aria-hidden="true"/> Workspace sign-in</span>
            <h1>Connect your<br/>workspace</h1>
            <p>Sign in with your Dimarak account to manage your team’s domains, inboxes and email delivery.</p>
            <a className="mail-continue" href={portal.href}>Continue with Dimarak Accounts <ArrowRight size={20} aria-hidden="true"/></a>
            {error && <p role="alert">{error} <button onClick={()=>void refresh()}>Try again</button></p>}
          </div>
        </div>
        <footer><a href="/">← Back to EmailPad</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></footer>
      </main>
    );
  }
  return (
    <>
      {!data ? (
        <Gate product="emailpad" session={session} error={error} refresh={refresh} />
      ) : (
        <>
          <ProductShell
            product="emailpad"
            page={page}
            items={items}
            workspace={data.workspace}
            integrated={data.integrated}
            mode={data.mode === "demo" ? "Demo mode" : data.region}
            portal={data.integrated ? data.portal : undefined}
            refresh={refresh}
          >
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
          </ProductShell>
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
    </>
  );
}
