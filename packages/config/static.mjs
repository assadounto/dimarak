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
  ".xml": "application/xml; charset=utf-8",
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
const entries = new Set(readdirSync(new URL(".", import.meta.url), { recursive: true })
  .map(name => name.replaceAll("\\", "/")));
for (const file of entries) {
  const type = types[extname(file)];
  if (!type) continue;
  const route = file === "index.html" ? "/" : "/" + file.replace(/\.html$/, "");
  const url = new URL(file, import.meta.url);
  const hashes = file.endsWith(".html") ? scriptHashes(readFileSync(url, "utf8")) : "";
  const compressed = entries.has(file + ".br") && entries.has(file + ".gz");
  files.set(route, { url, type, hashes, compressed });
}
function preferredEncoding(header = "") {
  const weights = new Map();
  for (const entry of header.toLowerCase().split(",")) {
    const [name, q] = entry.trim().split(/\s*;\s*q\s*=\s*/);
    weights.set(name, q === undefined ? 1 : Number(q));
  }
  const quality = name => weights.get(name) ?? weights.get("*") ?? 0;
  return ["br", "gzip", "identity"]
    .filter(name => quality(name) > 0)
    .sort((a,b) => quality(b) - quality(a))[0];
}

// Only the public website opts in. Its exported files are immutable for the
// lifetime of the container. Keep other services on their existing policy.
const representations = new Map();
export function warmPublicFiles() {
  for (const {url, compressed} of files.values()) {
    for (const suffix of compressed ? ["", ".br", ".gz"] : [""]) {
      const key = url.href + suffix;
      const content = readFileSync(new URL(key));
      const etag = '"' + createHash("sha256").update(content).digest("base64url") + '"';
      representations.set(key, { content, etag });
    }
  }
}

// Public marketing routes share the product server with private APIs.
export function serveProduct(req, res, path) {
  if (path === "/dashboard" || path === "/dashboard/") {
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    return serve(req, res, "/dashboard", "no-store");
  }
  const asset = /^\/product-[a-f0-9]{12}\.(css|js)$/.test(path);
  if (path.endsWith("/") && files.get(path.slice(0,-1))?.type.startsWith("text/html")) path=path.slice(0,-1);
  const page = ["/", "/robots.txt", "/sitemap.xml"].includes(path) ||
    (path !== "/dashboard" && path !== "/404" && files.get(path)?.type.startsWith("text/html"));
  const cache = asset ? "public, max-age=31536000, immutable" :
    ["/body.woff2","/quicksand.woff2","/mark.svg","/work-cover.webp","/desk-cover.webp"].includes(path) ? "public, max-age=86400" :
    page && !req.url.includes("?") ? "public, max-age=60" : undefined;
  return serve(req, res, path, cache);
}

export function serve(req, res, path, cacheControl) {
  if (!["GET", "HEAD"].includes(req.method) || !files.has(path)) return false;
  const { url, type, hashes, compressed } = files.get(path);
  const policy = res.getHeader("Content-Security-Policy");
  if (hashes && typeof policy === "string") {
    res.setHeader("Content-Security-Policy", policy.replace("script-src 'self'", "script-src 'self' " + hashes));
  }
  const encoding = compressed && preferredEncoding(req.headers["accept-encoding"]);
  const suffix = encoding === "br" ? ".br" : encoding === "gzip" ? ".gz" : "";
  const cached = representations.get(url.href + suffix);
  const content = cached?.content ?? readFileSync(suffix ? new URL(url.href + suffix) : url);
  const cache = cacheControl ?? (path.startsWith("/_next/static/")
    ? "public, max-age=31536000, immutable" : "no-store");
  if (cached && cache !== "no-store") {
    res.setHeader("ETag", cached.etag);
    const tags = req.headers["if-none-match"]?.split(",") ?? [];
    if (tags.some(tag => tag.trim() === "*" || tag.trim().replace(/^W\//, "") === cached.etag)) {
      res.writeHead(304, { "Cache-Control": cache, ...(compressed && { Vary: "Accept-Encoding" }) });
      res.end();
      return true;
    }
  }
  res.writeHead(200, {
    "Content-Type": type,
    ...(compressed && { Vary: "Accept-Encoding" }),
    ...(suffix && { "Content-Encoding": encoding }),
    "Content-Length": content.length,
    "Cache-Control": cache,
  });
  res.end(req.method === "HEAD" ? undefined : content);
  return true;
}
