import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";

const pages = ["index", "products", "services", "about", "developers", "contact"];
for (const app of ["website", "emailpad", "launchpad"]) {
  for (const page of app === "website" ? pages : ["index", "dashboard"]) {
    test(app + " exports " + page + " with local assets", () => {
      const dir = new URL("../apps/" + app + "/web-dist/", import.meta.url);
      const html = readFileSync(new URL(page + ".html", dir), "utf8");
      assert.match(html, /<title[^>]*>[^<]+ \| Dimarak<\/title>/);
      if (app !== "website" && page === "index") {
        const host = app === "emailpad" ? app : "vps";
        const url = "https://" + host + ".dimarak.com/";
        assert.ok(html.includes('rel="canonical" href="' + url + '"'));
        assert.ok(readFileSync(new URL("sitemap.xml", dir), "utf8").includes("<loc>" + url + "</loc>"));
        assert.match(html, /href="\/dashboard"/);
        assert.match(html, /<h1\b/);
        assert.match(html, /href="\/product-[\da-f]+\.css"/);
        assert.doesNotMatch(html, /self\.__next_f/);
      } else if (app === "website" && ["index", "about"].includes(page)) {
        assert.match(html, /<h1\b/);
        assert.match(html, /<style data-precedence="next"/);
        assert.match(html, /type="module" src="\/_next\/static\//);
        assert.doesNotMatch(html, /self\.__next_f/);
      } else {
        assert.match(html, /self\.__next_f/);
        assert.match(html, /(?:data-precedence="next"|\/_next\/static\/[^"]+\.css)/);
        if (app === "website") assert.match(html, /<h1\b/);
        else assert.match(html, /noindex/);
      }
      for (const [, file] of html.matchAll(
        /\s(?:src|href)="\/((?:assets\/|_next\/)[^"?#]+|[^"/]+\.(?:css|js|woff2))"/g,
      )) {
        assert.ok(existsSync(new URL(file, dir)), file);
      }
    });
  }
}
