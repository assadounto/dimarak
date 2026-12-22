import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { pages, render } from "../apps/website/landing.mjs";

test("the public site has a home page", () => {
  assert.ok(Object.hasOwn(pages, "/"));
});

for (const path of Object.keys(pages)) {
  test("public page " + path, () => {
    const html = render(path);
    assert.match(html, /<title>[^<]+<\/title>/);
    assert.match(html, /<h1\b/);
    for (const [, asset] of html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)/g)) {
      assert.ok(existsSync(new URL("../apps/website" + asset, import.meta.url)), asset);
    }
  });
}
