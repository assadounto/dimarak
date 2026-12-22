import { cpSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

// Keep each service independent. Only copy the assets referenced by its own pages.
const routes = {
  website: ["index", "products", "services", "developers", "about", "contact"],
  emailpad: ["emailpad"],
  launchpad: ["launchpad"],
};
for (const [app, pages] of Object.entries(routes)) {
  const dir = app + "/web-dist";
  mkdirSync(dir, { recursive: true });
  copyFileSync("shared/static.mjs", dir + "/static.mjs");
  for (const page of pages) {
    const html = readFileSync("out/" + page + ".html", "utf8");
    writeFileSync(dir + "/" + (app === "website" ? page : "index") + ".html", html);
    for (const [, file] of html.matchAll(/(?:src|href)="\/(_next\/static\/[\w./-]+)"/g)) {
      cpSync("out/" + file, dir + "/" + file);
    }
  }
  copyFileSync("website/favicon.ico", dir + "/favicon.ico");
  if (app === "website") {
    cpSync("website/assets", dir + "/assets", { recursive: true });
    copyFileSync("website/site.css", dir + "/site.css");
  } else {
    copyFileSync(app + "/ui/style.css", dir + "/style.css");
    copyFileSync("shared/shell.css", dir + "/shell.css");
  }
}
