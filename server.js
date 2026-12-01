// Tiny local server for Comparo: serves the app and saves files into ./files
// No dependencies. Listens on 127.0.0.1 only. Exits by itself when the app has been closed for a while.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const PORT = Number(process.env.PORT) || 5179;
const ROOT = __dirname;
// where compares are saved; COMPARO_FILES can point somewhere else (e.g. a demo folder)
const FILES = process.env.COMPARO_FILES ? path.resolve(process.env.COMPARO_FILES) : path.join(ROOT, "files");
const TRASH = path.join(FILES, ".trash");
const IDLE_MS = 6 * 60 * 1000;
fs.mkdirSync(TRASH, { recursive: true });

const STATIC = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/logo.svg": ["docs/logo.svg", "image/svg+xml"],
};

// only plain file names ending in .md, never paths
function safeName(n) {
  if (typeof n !== "string") return null;
  n = n.trim();
  if (!n || n.length > 150 || /[\\/:*?"<>|\x00-\x1f]/.test(n) || n.startsWith(".")) return null;
  if (!/\.md$/i.test(n)) return null;
  return n;
}

function meta(name) {
  const p = path.join(FILES, name);
  const st = fs.statSync(p);
  const text = fs.readFileSync(p, "utf8");
  const versions = (text.match(/^<!-- version: .+? -->/gm) || []).length;
  const fm = (text.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || "";
  const field = (k) => ((fm.match(new RegExp("^" + k + ":[ \\t]*(.*)$", "m")) || [])[1] || "").trim() || null;
  return { name, mtime: st.mtimeMs, size: st.size, versions: versions || 1, final: field("final"), created: field("created") };
}

function send(res, code, body, type = "application/json; charset=utf-8") {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > 20 * 1024 * 1024) { reject(new Error("too large")); req.destroy(); }
      else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function writeAtomic(p, text) {
  const tmp = p + ".tmp";
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, p);
}

let lastSeen = Date.now();

const server = http.createServer(async (req, res) => {
  lastSeen = Date.now();
  const url = new URL(req.url, "http://x");
  const route = url.pathname;
  try {
    // only accept requests made from this app's own page
    const host = req.headers.host || "";
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return send(res, 403, "forbidden", "text/plain");
    if (req.method !== "GET" && req.headers.origin && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(req.headers.origin)) {
      return send(res, 403, "forbidden", "text/plain");
    }

    if (req.method === "GET" && STATIC[route]) {
      const [file, type] = STATIC[route];
      return send(res, 200, fs.readFileSync(path.join(ROOT, file)), type);
    }
    if (route === "/api/ping") return send(res, 200, { ok: true });

    if (route === "/api/files" && req.method === "GET") {
      const list = fs.readdirSync(FILES).filter((n) => /\.md$/i.test(n) && !n.startsWith("."))
        .map(meta).sort((a, b) => b.mtime - a.mtime);
      return send(res, 200, list);
    }

    if (route === "/api/file") {
      const name = safeName(url.searchParams.get("name"));
      if (!name) return send(res, 400, "bad file name", "text/plain");
      const p = path.join(FILES, name);
      if (req.method === "GET") {
        if (!fs.existsSync(p)) return send(res, 404, "not found", "text/plain");
        return send(res, 200, fs.readFileSync(p, "utf8"), "text/markdown; charset=utf-8");
      }
      if (req.method === "PUT" || req.method === "POST") {
        const text = await readBody(req);
        if (url.searchParams.get("create") === "1" && fs.existsSync(p)) return send(res, 409, "exists", "text/plain");
        writeAtomic(p, text);
        return send(res, 200, meta(name));
      }
      if (req.method === "DELETE") {
        if (!fs.existsSync(p)) return send(res, 404, "not found", "text/plain");
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        fs.renameSync(p, path.join(TRASH, name.replace(/\.md$/i, "") + " (" + stamp + ").md"));
        return send(res, 200, { ok: true });
      }
    }

    if (route === "/api/rename" && req.method === "POST") {
      const { from, to } = JSON.parse(await readBody(req));
      const a = safeName(from), b = safeName(to);
      if (!a || !b) return send(res, 400, "bad file name", "text/plain");
      const pa = path.join(FILES, a), pb = path.join(FILES, b);
      if (!fs.existsSync(pa)) return send(res, 404, "not found", "text/plain");
      if (a.toLowerCase() !== b.toLowerCase() && fs.existsSync(pb)) return send(res, 409, "A file with that name already exists", "text/plain");
      fs.renameSync(pa, pb);
      return send(res, 200, meta(b));
    }

    if (route === "/api/reveal" && req.method === "POST") {
      const name = safeName(url.searchParams.get("name") || "");
      const target = name && fs.existsSync(path.join(FILES, name)) ? ["/select,", path.join(FILES, name)] : [FILES];
      spawn("explorer.exe", target, { detached: true, stdio: "ignore" }).unref();
      return send(res, 200, { ok: true });
    }

    send(res, 404, "not found", "text/plain");
  } catch (e) {
    send(res, 500, String(e.message || e), "text/plain");
  }
});

server.on("error", (e) => {
  // already running (second launch) -> just exit quietly
  if (e.code === "EADDRINUSE") process.exit(0);
  throw e;
});
server.listen(PORT, "127.0.0.1", () => console.log("Comparo on http://127.0.0.1:" + PORT));

// stop when the app window has been closed for a while
setInterval(() => { if (Date.now() - lastSeen > IDLE_MS) process.exit(0); }, 30 * 1000);
