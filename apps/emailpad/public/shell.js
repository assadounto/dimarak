(() => {
  const bar = document.getElementById('dimarak-shell');
  if (!bar) return;
  const current = bar.dataset.app;
  const productName = bar.dataset.name || 'Application';
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const portalUrl = (portal, hash) => {
    const url = new URL(portal, location.href);
    url.hash = hash; url.search = '';
    return url.href;
  };
  const icons = { emailpad: '✉', vpspad: '▤' };
  async function start() {
    const response = await fetch('/api/navigation');
    if (!response.ok) return;
    const data = await response.json();
    const brand = element('a', 'ds-brand');
    brand.href = portalUrl(data.portal, 'overview');
    brand.append(element('span', 'ds-mark', 'D'), element('span', 'ds-word', 'dimarak.'));
    const divider = element('span', 'ds-divider');
    const switcher = element('div', 'ds-switcher');
    const trigger = element('button', 'ds-trigger');
    trigger.type = 'button'; trigger.setAttribute('aria-expanded', 'false');
    trigger.append(element('span', 'ds-grid', '▦'), element('span', '', productName), element('span', 'ds-chevron', '⌄'));
    const menu = element('div', 'ds-menu'); menu.hidden = true;
    menu.append(element('strong', 'ds-menu-title', 'Switch application'), element('small', 'ds-menu-sub', data.workspace.workspaceName));
    const consoleLink = element('a', 'ds-item');
    consoleLink.href = portalUrl(data.portal, 'overview');
    consoleLink.append(element('span', 'ds-item-icon', '⌂'), element('span', 'ds-item-name', 'Dimarak Console'));
    menu.append(consoleLink);
    const feedback = element('p', 'ds-feedback'); feedback.setAttribute('role', 'status'); feedback.hidden = true;
    for (const app of data.apps) {
      const item = element('button', 'ds-item'); item.type = 'button';
      const label = element('span', 'ds-item-name', app.name);
      item.append(element('span', 'ds-item-icon', icons[app.slug] || '◫'), label);
      if (app.slug === current) {
        item.disabled = true; item.append(element('small', 'ds-current', 'Current'));
      } else if (!app.connected) item.disabled = true;
      else item.addEventListener('click', async () => {
        item.disabled = true; feedback.hidden = false; feedback.textContent = 'Opening application…';
        try {
          const result = await fetch('/api/switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target: app.slug }) });
          if (!result.ok) throw new Error();
          location.assign((await result.json()).url);
        } catch {
          feedback.textContent = 'Unable to switch. Open Dimarak Console to sign in again.';
          item.disabled = false;
        }
      });
      menu.append(item);
    }
    menu.append(feedback); switcher.append(trigger, menu);
    const spacer = element('span', 'ds-spacer');
    const workspace = element('span', 'ds-workspace', data.workspace.workspaceName);
    const account = element('div', 'ds-account');
    const accountButton = element('button', 'ds-avatar', (data.workspace.name || 'D').split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase());
    accountButton.type = 'button'; accountButton.setAttribute('aria-label', 'Account menu'); accountButton.setAttribute('aria-expanded', 'false');
    const accountMenu = element('div', 'ds-menu ds-account-menu'); accountMenu.hidden = true;
    accountMenu.append(element('strong', 'ds-menu-title', data.workspace.name), element('small', 'ds-menu-sub', data.workspace.email));
    const settings = element('a', 'ds-item', 'Account settings'); settings.href = portalUrl(data.portal, 'settings');
    const workspaces = element('a', 'ds-item', 'Switch workspace'); workspaces.href = portalUrl(data.portal, 'workspaces');
    accountMenu.append(settings, workspaces); account.append(accountButton, accountMenu);
    function close() {
      menu.hidden = true; accountMenu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false'); accountButton.setAttribute('aria-expanded', 'false');
    }
    trigger.addEventListener('click', () => { const open = menu.hidden; close(); menu.hidden = !open; trigger.setAttribute('aria-expanded', String(open)); });
    accountButton.addEventListener('click', () => { const open = accountMenu.hidden; close(); accountMenu.hidden = !open; accountButton.setAttribute('aria-expanded', String(open)); });
    document.addEventListener('click', event => { if (!switcher.contains(event.target) && !account.contains(event.target)) close(); });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        const focus = !menu.hidden ? trigger : !accountMenu.hidden ? accountButton : null;
        close(); focus?.focus();
      }
    });
    bar.replaceChildren(brand, divider, switcher, spacer, workspace, account); bar.hidden = false;
  }
  start().catch(() => {});
})();
