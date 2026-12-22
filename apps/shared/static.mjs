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
const files = new Map();
for (const name of readdirSync(new URL(".", import.meta.url), { recursive: true })) {
  const file = name.replaceAll("\\", "/");
  const type = types[extname(file)];
  if (!type) continue;
  const route = file === "index.html" ? "/" : "/" + file.replace(/\.html$/, "");
  files.set(route, { url: new URL(file, import.meta.url), type });
}
export function serve(req, res, path) {
  if (!["GET", "HEAD"].includes(req.method) || !files.has(path)) return false;
  const { url, type } = files.get(path);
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
