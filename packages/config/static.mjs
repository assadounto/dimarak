import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { extname } from "node:path";

// Only publish the generated pages, framework assets and explicit public files.
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
};
// App Router embeds hydration data in inline scripts. Only trust the exact
// scripts from the exported HTML, keeping the product servers’ CSP intact.
function scriptHashes(html) {
  return Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi), ([, code]) => code)
    .filter(Boolean)
    .map(code => "'sha256-" + createHash("sha256").update(code.replace(/\r\n?/g, "\n")).digest("base64") + "'")
    .join(" ");
}
const files = new Map();
for (const name of readdirSync(new URL(".", import.meta.url), { recursive: true })) {
  const file = name.replaceAll("\\", "/");
  const type = types[extname(file)];
  if (!type) continue;
  const route = file === "index.html" ? "/" : "/" + file.replace(/\.html$/, "");
  const url = new URL(file, import.meta.url);
  const hashes = file.endsWith(".html") ? scriptHashes(readFileSync(url, "utf8")) : "";
  files.set(route, { url, type, hashes });
}
export function serve(req, res, path) {
  if (!["GET", "HEAD"].includes(req.method) || !files.has(path)) return false;
  const { url, type, hashes } = files.get(path);
  const policy = res.getHeader("Content-Security-Policy");
  if (hashes && typeof policy === "string") {
    res.setHeader("Content-Security-Policy", policy.replace("script-src 'self'", "script-src 'self' " + hashes));
  }
  const content = readFileSync(url);
  res.writeHead(200, {
    "Content-Type": type,
    "Content-Length": content.length,
    "Cache-Control": path.startsWith("/_next/static/")
      ? "public, max-age=31536000, immutable"
      : "no-store",
  });
  res.end(req.method === "HEAD" ? undefined : content);
  return true;
}
