import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "tsx/esm";

const { Auth } = await import("../app/Auth.tsx");
const { ConsoleDialog } = await import("../app/ConsoleDialog.tsx");

const account = { name: "Alex Smith", email: "alex@example.com", created_at: "2026-01-01" };
const workspace = { id: "demo", name: "Demo", role: "owner", created_at: "2026-01-01" };
const data = { account, workspace, workspaces: [workspace], products: [], members: [], invites: [], recent: [] };
const props = { data, account, workspace, owner: true, enabled: [], filtered: [], search: "", mode: "oidc" };

for (const [name, heading] of Object.entries({
  Overview: "Welcome, Alex",
  Catalog: "Application catalog",
  Team: "Team &amp; access",
  Settings: "Account settings",
  Workspaces: "Your workspaces",
  Help: "Using the console",
})) {
  test("renders " + name, async () => {
    const view = await import("../app/" + name + ".tsx");
    const html = renderToStaticMarkup(createElement(view[name], props));
    assert.ok(html.includes(heading), heading);
  });
}

test("login only offers configured social providers", () => {
  for (const provider of ["google", "github"]) {
    const html = renderToStaticMarkup(createElement(Auth, { mode: "oidc", socialProviders: [provider] }));
    assert.equal(html.includes("Google"), provider === "google");
    assert.equal(html.includes("GitHub"), provider === "github");
    assert.ok(html.includes("provider=" + provider));
    assert.match(html, /Continue with email/);
  }
});

test("search dialog lists matching navigation links", () => {
  const html = renderToStaticMarkup(createElement(ConsoleDialog, {
    ...props, dialog: { type: "search" }, search: "catalog",
  }));
  assert.match(html, /Application catalog/);
  assert.doesNotMatch(html, /Account settings/);
});
