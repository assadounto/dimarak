"use client";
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
