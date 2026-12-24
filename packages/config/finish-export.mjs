import { brotliCompressSync, gzipSync, constants } from "node:zlib";
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const app = process.argv[2];
if (!["website", "emailpad", "launchpad"].includes(app)) throw new Error("Unknown frontend");
const output = "apps/" + app + "/web-dist/";
copyFileSync("packages/config/static.mjs", output + "static.mjs");
copyFileSync("packages/ui/favicon.ico", output + "favicon.ico");

if (app !== "website") {
  const { productPage } = await import("./product-pages.mjs");
  await productPage(app, output);
  if (app === "emailpad") copyFileSync("packages/ui/brand/emailpad-hero.svg", output+"emailpad-hero.svg");
  for (const file of ["body.woff2", "rocket.svg", "quicksand.woff2", "mark.svg"]) {
    copyFileSync("packages/ui/brand/" + file, output + file);
  }
}

if (app === "website") {
  for (const name of ["emailpad-hero.svg", "launchpad-hero.svg"]) {
    copyFileSync("packages/ui/brand/" + name, output + "assets/" + name);
  }
  const { lightPages } = await import("./light-pages.mjs");
  await lightPages(output);
}

{
  // Precompress static responses once. Keep originals for clients requesting identity.
  for (const file of readdirSync(output, { recursive: true })) {
    if (app !== "website" && !file.endsWith(".html") && !file.startsWith("product-")) continue;
    if (!/\.(html|js|css|svg)$/.test(file)) continue;
    const content = readFileSync(output + file);
    if (content.length < 512) continue;
    writeFileSync(output + file + ".gz", gzipSync(content, { level: 9 }));
    writeFileSync(output + file + ".br", brotliCompressSync(content, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 7 },
    }));
  }
}
