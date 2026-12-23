import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "tsx/esm";

const { Auth } = await import("../src/app/views/Auth.tsx");
const { ConsoleDialog } = await import("../src/app/components/ConsoleDialog.tsx");

const account = { name: "Alex Smith", email: "alex@example.com", created_at: "2026-01-01" };
const workspace = { id: "demo", name: "Demo", role: "owner", created_at: "2026-01-01" };
const data = {
  account,
  workspace,
  workspaces: [workspace],
  products: [],
  members: [],
  invites: [],
  recent: [],
};
const props = {
  data,
  account,
  workspace,
  owner: true,
  enabled: [],
  filtered: [],
  search: "",
  mode: "oidc",
};

for (const [name, heading] of Object.entries({
  Overview: "Welcome, Alex",
  Catalog: "Application catalog",
  Team: "Team &amp; access",
  Settings: "Account settings",
  Workspaces: "Your workspaces",
  Help: "Using the console",
})) {
  test("renders " + name, async () => {
    const view = await import("../src/app/views/" + name + ".tsx");
    const html = renderToStaticMarkup(createElement(view[name], props));
    assert.ok(html.includes(heading), heading);
  });
}

test("login only offers configured social providers", () => {
  for (const provider of ["google", "github"]) {
    const html = renderToStaticMarkup(
      createElement(Auth, { mode: "oidc", socialProviders: [provider] }),
    );
    assert.equal(html.includes("Google"), provider === "google");
    assert.equal(html.includes("GitHub"), provider === "github");
    assert.ok(html.includes("provider=" + provider));
    assert.match(html, /Continue with email/);
  }
});

test("search dialog lists matching navigation links", () => {
  const html = renderToStaticMarkup(
    createElement(ConsoleDialog, {
      ...props,
      dialog: { type: "search" },
      search: "catalog",
    }),
  );
  assert.match(html, /Application catalog/);
  assert.doesNotMatch(html, /Account settings/);
});

test("navigation shows only the requested menu", async () => {
  const { ConsoleNavigation } = await import("../src/app/components/ConsoleNavigation.tsx");
  for (const [menu, heading] of [
    ["apps", "app-switch-menu"],
    ["activity", "activity-popover"],
    ["workspace", "workspace-popover"],
    ["account", "account-popover"],
  ]) {
    const html = renderToStaticMarkup(createElement(ConsoleNavigation, { ...props, menu }));
    assert.ok(html.includes(heading));
    assert.equal(html.match(/aria-expanded="true"/g)?.length, 1);
  }
});

test("only platform admins and the owner see the admin route", async () => {
  const { ConsoleNavigation } = await import("../src/app/components/ConsoleNavigation.tsx");
  for (const platformRole of ["user", "admin", "owner"]) {
    const html = renderToStaticMarkup(createElement(ConsoleNavigation, {
      ...props, owner: true, account: { ...account, platformRole }, view: "admin"
    }));
    assert.equal(html.includes('href="/admin"'), platformRole !== "user");
  }
});

test("platform dashboard links to each admin section and fills empty registration dates", async () => {
  const { Dashboard } = await import("../src/app/views/Admin.tsx");
  const data = {
    totals: { accounts: 18, admins: 2, active: 4, workspaces: 21 },
    apps: [{ slug: "emailpad", name: "EmailPad", available: true, icon: "mail", count: 8 }],
    recent: [{ ...account, id: "a" }], events: [], growth: []
  };
  const html = renderToStaticMarkup(createElement(Dashboard, { data }));
  for (const section of ["accounts","admins","workspaces","applications","sessions","audit"])
    assert.ok(html.includes('href="#' + section + '"'));
  assert.equal(html.match(/new users"/g)?.length, 28);
  assert.match(html, /EmailPad/);
  assert.match(html, /No admin activity yet/);
});

test("workspace members cannot edit the workspace name", async () => {
  const { Settings } = await import("../src/app/views/Settings.tsx");
  const html = renderToStaticMarkup(
    createElement(Settings, {
      ...props,
      owner: false,
      workspace: { ...workspace, role: "member" },
    }),
  );
  assert.match(html, /Save profile/);
  assert.doesNotMatch(html, /Save workspace/);
});

test("overview and catalog use the same product card", async () => {
  const product = {
    slug: "sample",
    name: "Sample product",
    category: "Tools",
    enabled: true,
    connected: true,
    icon: "mail",
  };
  for (const name of ["Overview", "Catalog"]) {
    const view = await import("../src/app/views/" + name + ".tsx");
    const html = renderToStaticMarkup(
      createElement(view[name], { ...props, enabled: [product], filtered: [product] }),
    );
    assert.match(html, /Sample product/);
    assert.match(html, /Open application/);
  }
});

test("activity periods include empty UTC dates and ignore older events", async () => {
  const { activityDays } = await import("../src/app/components/ActivityChart.tsx");
  const dates = activityDays(
    [
      { day: "2025-12-25", apps: 1, team: 0, total: 1 },
      { day: "2026-01-01", apps: 2, team: 3, total: 6 },
    ],
    7,
    new Date("2026-01-01T23:59:00Z"),
  );
  assert.equal(dates.length, 7);
  assert.equal(dates[0].day, "2025-12-26");
  assert.equal(dates[0].total, 0);
  assert.equal(dates[6].workspace, 1);
  assert.equal(dates[6].total, 6);
});

test("member dashboard hides team invitations and shows the empty chart", async () => {
  const { Overview } = await import("../src/app/views/Overview.tsx");
  const html = renderToStaticMarkup(
    createElement(Overview, {
      ...props,
      workspace: { ...workspace, role: "member" },
    }),
  );
  assert.doesNotMatch(html, />Invite</);
  assert.match(html, /No activity in this period/);
});
