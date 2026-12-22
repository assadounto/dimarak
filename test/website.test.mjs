import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";

const pages = ["index", "products", "services", "about", "developers", "contact"];
for (const app of ["website", "emailpad", "launchpad"]) {
  for (const page of app === "website" ? pages : ["index"]) {
    test(app + " exports " + page + " with local assets", () => {
      const dir = new URL("../apps/" + app + "/web-dist/", import.meta.url);
      const html = readFileSync(new URL(page + ".html", dir), "utf8");
      assert.match(html, /<title[^>]*>[^<]+ \| Dimarak<\/title>/);
      assert.match(html, /self\.__next_f/);
      assert.match(html, /href="\/_next\/static\/[^"]+\.css"/);
      if (app === "website") assert.match(html, /<h1\b/);
      for (const [, file] of html.matchAll(
        /(?:src|href)="\/((?:assets\/|_next\/)[^"?#]+|[^"/]+\.css)"/g,
      )) {
        assert.ok(existsSync(new URL(file, dir)), file);
      }
    });
  }
}
