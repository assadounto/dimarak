import { createServer } from "node:http";
import { serve } from "./web-dist/static.mjs";
const port = Number(process.env.PORT || 3050);
createServer((req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!["GET", "HEAD"].includes(req.method)) {
    res.writeHead(405);
    return res.end();
  }
  try {
    if (serve(req, res, new URL(req.url, "http://localhost").pathname)) return;
    res.writeHead(404);
    res.end("Page not found");
  } catch {
    res.writeHead(400);
    res.end();
  }
}).listen(port, process.env.HOST || "127.0.0.1", () =>
  console.log("Dimarak public site listening on port " + port),
);
