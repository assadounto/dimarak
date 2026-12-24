// Only these public, statically exported pages have no Next router dependencies.
// Keep Next's metadata, preloads and CSS. Build both sides of hydration from the same components.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

export async function lightPages(output) {
  for (const [name, entry] of [["index","page"],["about","about/page"]]) {
    const file = output + name + ".html";
    const source = readFileSync(file, "utf8");
    const schema = source.match(/<script type="application\/ld\+json">.*?<\/script>/s)?.[0];
    const head = source.split("</head>")[0]
      .replace(/<script\b[^>]*>.*?<\/script>/gs, "")
      .replace(/<link\b[^>]*as="script"[^>]*>/g, "");
    if (!schema || !head.includes('rel="canonical"') || !head.includes("<style") || !head.includes("#page-ready"))
      throw Error("Unexpected static page format: " + name);

    const shared = `
      import { h, hydrate } from "preact";
      import Page from "./app/${entry}.tsx";
      import { NavigationProgress } from "./components/NavigationProgress";
      const tree = [h(NavigationProgress, {}), h(Page, {})];
    `;
    async function bundle(code) {
      const result = await build({
        stdin: { contents: shared + code, resolveDir: process.cwd() + "/apps/website/src", loader: "tsx" },
        format: "esm", bundle: true, write: false, minify: true, target: "es2020",
        alias: { react: "preact/compat", "react-dom": "preact/compat" },
        jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
        define: {
          "process.env.NODE_ENV": '"production"',
          "process.env.NEXT_PUBLIC_CONSOLE_URL": JSON.stringify(process.env.NEXT_PUBLIC_CONSOLE_URL || ""),
          "process.env.NEXT_PUBLIC_CONTACT_EMAIL": JSON.stringify(process.env.NEXT_PUBLIC_CONTACT_EMAIL || ""),
        },
      });
      return result.outputFiles[0].contents;
    }
    const server = await bundle('import render from "preact-render-to-string"; export default render(tree);');
    const { default: markup } = await import("data:text/javascript;base64," + Buffer.from(server).toString("base64"));
    const client = await bundle('hydrate(tree, document.getElementById("public-page"));');
    const id = createHash("sha256").update(client).digest("hex").slice(0,16);
    const script = "_next/static/" + name + "-" + id + ".js";
    writeFileSync(output + script, client);
    writeFileSync(file, head + '</head><body id="top">' + schema +
      '<!--email_off--><div id="public-page">' + markup + '</div><!--/email_off-->' +
      '<span hidden id="page-ready"></span><script type="module" src="/' + script + '"></script></body></html>');
  }
}
