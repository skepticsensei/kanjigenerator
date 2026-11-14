// Local preview that mimics GitHub Pages under a subpath:
//   node tests/serve.mjs [port]  ->  http://localhost:8080/kanjigenerator/
// - serves ./site at /kanjigenerator/
// - /kanjigenerator (no slash) -> 301 to /kanjigenerator/
// - unknown paths -> site/404.html with status 404 (like Pages)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, normalize } from "node:path";

const ROOT = new URL("../site/", import.meta.url).pathname;
const BASE = "/kanjigenerator";
const port = +process.argv[2] || 8080;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  let p = decodeURIComponent(url.pathname);
  if (p === BASE) { res.writeHead(301, { Location: BASE + "/" + url.search }); return res.end(); }
  if (p.startsWith(BASE + "/")) {
    let file = normalize(join(ROOT, p.slice(BASE.length)));
    if (file.startsWith(ROOT)) {
      try {
        if ((await stat(file)).isDirectory()) file = join(file, "index.html");
        const body = await readFile(file);
        res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
        return res.end(body);
      } catch {}
    }
  }
  res.writeHead(404, { "Content-Type": TYPES[".html"] });
  res.end(await readFile(join(ROOT, "404.html")));
}).listen(port, () => console.log(`http://localhost:${port}${BASE}/`));
