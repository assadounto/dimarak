import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";

const pages = ["index", "products", "services", "about", "developers", "contact"];
for (const app of ["website", "emailpad", "launchpad"]) {
  for (const page of app === "website" ? pages : ["index", "dashboard"]) {
    test(app + " exports " + page + " with local assets", () => {
      const dir = new URL("../apps/" + app + "/web-dist/", import.meta.url);
      const html = readFileSync(new URL(page + ".html", dir), "utf8");
      if (app === "website" && page === "index") {
        assert.doesNotMatch(html, /<[^>]+\sstyle\s*=/i);
        assert.equal(html.match(/class="service-art art-/g)?.length, 9);
      }
      assert.match(html, /<title[^>]*>[^<]+ \| Dimarak<\/title>/);
      if (app !== "website" && page === "index") {
        const host = app === "emailpad" ? app : "vps";
        const url = "https://" + host + ".dimarak.com/";
        assert.ok(html.includes('rel="canonical" href="' + url + '"'));
        assert.ok(readFileSync(new URL("sitemap.xml", dir), "utf8").includes("<loc>" + url + "</loc>"));
        assert.match(html, /href="\/dashboard"/);
        assert.match(html, /<h1\b/);
        assert.ok(html.includes("<style>"));
        assert.ok(html.includes('class="illustration"><svg'));
        assert.ok(!html.includes("-cover.webp"));
        const preview = html.match(/property="og:image" content="([^"]+)"/)[1];
        assert.ok(preview.startsWith(url));
        assert.ok(existsSync(new URL(preview.slice(url.length), dir)));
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

for (const [app, host] of [["emailpad","emailpad"],["launchpad","vps"]]) {
  test(app + " keeps public resources on its own domain", () => {
    const dir = new URL("../apps/" + app + "/web-dist/", import.meta.url);
    const read = file => readFileSync(new URL(file, dir), "utf8");
    const sitemap = read("sitemap.xml");
    const home = read("index.html");
    const titles = new Set();
    for (const path of ["docs","walkthrough","pricing","faq","support","privacy","terms"]) {
      const html = read(path + ".html");
      const url = "https://" + host + ".dimarak.com/" + path;
      assert.ok(home.includes('href="/' + path + '"'), path);
      assert.ok(html.includes('rel="canonical" href="' + url + '"'), path);
      assert.ok(sitemap.includes("<loc>" + url + "</loc>"), path);
      assert.doesNotMatch(html, /href="https:\/\/dimarak\.com\/[^"]/);
      assert.match(html, /href="\/dashboard"/);
      assert.equal(html.match(/<h1\b/g)?.length, 1);
      titles.add(html.match(/<title>(.+?)<\/title>/)[1]);
    }
    assert.equal(titles.size, 7);
    assert.doesNotMatch(sitemap, /dashboard/);
    assert.match(read("pricing.html"), /mailto:hello@dimarak\.com/);
  });
}

test("project planner has a public route and keeps private drafts out of the export", () => {
  const root = new URL("../apps/website/web-dist/", import.meta.url);
  const page = name => readFileSync(new URL(name + ".html", root), "utf8");
  for (const name of ["index", "services", "products", "about"]) {
    assert.ok(page(name).includes('href="/plan"'), name);
  }
  assert.ok(page("plan").includes('rel="canonical" href="https://dimarak.com/plan"'));
  assert.ok(page("plan").includes("Plan your project"));
  assert.ok(page("cookies").includes('id="planner"'));
  assert.ok(!page("plan").includes('name="email"'));
});
