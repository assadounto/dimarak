import { copyFileSync } from "node:fs";

const app = process.argv[2];
if (!["website", "emailpad", "launchpad"].includes(app)) throw new Error("Unknown frontend");
const output = "apps/" + app + "/web-dist/";
copyFileSync("packages/config/static.mjs", output + "static.mjs");
copyFileSync("packages/ui/favicon.ico", output + "favicon.ico");

if (app !== "website") {
  for (const file of ["body.woff2", "rocket.svg"]) {
    copyFileSync("packages/ui/brand/" + file, output + file);
  }
}
