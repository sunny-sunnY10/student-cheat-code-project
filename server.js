"use strict";
// Student Cheat Code – private file/text sharing by 6-character code, plus an AI helper.
// No npm packages needed. Requires Node 18 or newer.  Run:  node server.js
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Transform, pipeline } = require("stream");

const env = process.env;
const MB = 1024 * 1024, GB = 1024 * MB;

// ---------- Settings (change with environment variables) ----------
const PORT = +env.PORT || 3000;
const DATA_DIR = path.resolve(env.DATA_DIR || env.WEENY_DATA_DIR || path.join(__dirname, "private-data")); // never served to the web
const MAX_FILE = (+env.MAX_FILE_MB || (env.WEENY_DATA_DIR ? 512 : 5120)) * MB;      // per file; smaller on the free public host
const MAX_STORAGE = (+env.MAX_STORAGE_GB || (env.WEENY_DATA_DIR ? 4 : 50)) * GB;  // total on this server
const MAX_FILES = +env.MAX_FILES || 50;                // files per code
const MAX_TEXT = +env.MAX_TEXT || 100000;              // characters per message
const TTL = (+env.EXPIRE_HOURS || 24) * 3600 * 1000;   // how long a code lives
const AI_KEY = env.ANTHROPIC_API_KEY || "";
const AI_MODEL = env.AI_MODEL || "claude-sonnet-5-5";
const AI_SEARCH = env.AI_WEB_SEARCH !== "off";
const AI_URL = (env.AI_BASE_URL || "https://api.anthropic.com") + "/v1/messages";
const ADMIN_KEY = env.ADMIN_KEY || "";                 // owner password for admin.html
const AI_DAILY = +env.AI_DAILY_LIMIT || 500;           // total AI questions per day (protects your bill)
const TRUST_PROXY = env.TRUST_PROXY ? env.TRUST_PROXY === "1" : !!env.RENDER;

const STORE = path.join(DATA_DIR, "store");
const PUBLIC = path.join(__dirname, "public");
fs.mkdirSync(STORE, { recursive: true, mode: 0o700 });

// ---------- Encryption: everything on disk is encrypted ----------
function loadKey() {
  if (env.SECRET_KEY) return crypto.createHash("sha256").update(env.SECRET_KEY).digest();
  const kf = path.join(DATA_DIR, ".key");
  try { const k = Buffer.from(fs.readFileSync(kf, "utf8").trim(), "hex"); if (k.length === 32) return k; } catch {}
  const k = crypto.randomBytes(32);
  fs.writeFileSync(kf, k.toString("hex"), { mode: 0o600 });
  return k;
}
const KEY = loadKey();
const enc = (obj) => {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
};
const dec = (buf) => {
  const d = crypto.createDecipheriv("aes-256-gcm", KEY, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8"));
};
// Counter position for AES-CTR so videos can be streamed/seeked while stored encrypted.
function ctrAt(iv, offset) {
  const c = Buffer.from(iv);
  let carry = Math.floor(offset / 16);
  for (let i = 15; i >= 0 && carry > 0; i--) {
    const sum = c[i] + (carry % 256);
    c[i] = sum % 256;
    carry = Math.floor(carry / 256) + (sum > 255 ? 1 : 0);
  }
  return c;
}

// ---------- Storage helpers (folder names don't reveal codes) ----------
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const dirOf = (code) => path.join(STORE, crypto.createHmac("sha256", KEY).update(code).digest("hex").slice(0, 40));
const metaPath = (d) => path.join(d, "meta.bin");
const readDir = (d) => { try { return dec(fs.readFileSync(metaPath(d))); } catch { return null; } };
const fresh = (m) => !!m && Date.now() - m.created < TTL;
const readMeta = (code) => { const m = readDir(dirOf(code)); return fresh(m) ? m : null; };
const writeMeta = (code, m) => fs.writeFileSync(metaPath(dirOf(code)), enc(m), { mode: 0o600 });
const tokenOk = (meta, req) => {
  const a = Buffer.from(sha(String(req.headers["x-token"] || ""))), b = Buffer.from(meta.tokenHash || "");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const AL = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0 O 1 I L
function newCode() {
  for (let i = 0; i < 100; i++) {
    let c = "";
    for (let k = 0; k < 6; k++) c += AL[crypto.randomInt(0, AL.length)];
    if (!fs.existsSync(dirOf(c))) return c;
  }
  throw new Error("No free code");
}

let used = 0;
function scan() {
  let t = 0;
  for (const d of fs.readdirSync(STORE)) {
    const dir = path.join(STORE, d);
    try { for (const f of fs.readdirSync(dir)) t += fs.statSync(path.join(dir, f)).size; } catch {}
  }
  used = t;
}
function cleanup() {
  for (const d of fs.readdirSync(STORE)) {
    const dir = path.join(STORE, d), m = readDir(dir);
    let gone;
    if (!m) { try { gone = Date.now() - fs.statSync(dir).mtimeMs > 3600000; } catch { gone = false; } }
    else gone = !fresh(m) || (m.type === "files" && !m.files.length && Date.now() - m.created > 3600000);
    if (gone) fs.rmSync(dir, { recursive: true, force: true });
  }
  scan();
}
cleanup();
setInterval(cleanup, 10 * 60 * 1000);

// ---------- Rate limits ----------
const buckets = new Map();
function limit(key, max, ms) {
  const now = Date.now(), a = (buckets.get(key) || []).filter((t) => now - t < ms);
  a.push(now); buckets.set(key, a);
  return a.length > max;
}
setInterval(() => { const n = Date.now(); for (const [k, a] of buckets) if (!a.length || n - a[a.length - 1] > 3600000) buckets.delete(k); }, 600000);
const clientIp = (req) => TRUST_PROXY ? String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress : req.socket.remoteAddress;

// ---------- Utilities ----------
const json = (res, status, obj) => {
  if (res.headersSent || res.destroyed) return;
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
};
const readBody = (req, max) => new Promise((resolve, reject) => {
  let n = 0; const ch = [];
  req.on("data", (c) => { n += c.length; if (n > max) { reject(Object.assign(new Error("Too large"), { status: 413 })); req.destroy(); } else ch.push(c); });
  req.on("end", () => resolve(Buffer.concat(ch)));
  req.on("error", reject);
});
const safeName = (n) => String(n || "file").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/^\.+/, "").slice(0, 200) || "file";
const SAFE = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif",
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".pdf": "application/pdf" };
const mimeOf = (n) => SAFE[path.extname(n).toLowerCase()] || "";
const kindOf = (n) => { const t = mimeOf(n); return t.startsWith("image/") ? "image" : t.startsWith("video/") ? "video" : t.startsWith("audio/") ? "audio" : t ? "pdf" : "file"; };
const STATIC = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

// ---------- File streaming with Range support (decrypts on the fly) ----------
function sendFile(req, res, code, idx, inline) {
  const meta = readMeta(code), f = meta && meta.type === "files" && meta.files[idx];
  if (!f) return json(res, 404, { error: "Not found" });
  const total = f.size, safeType = mimeOf(f.name);
  const hdr = {
    "Content-Type": safeType || "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "Content-Disposition": (inline && safeType ? "inline" : "attachment") + "; filename*=UTF-8''" + encodeURIComponent(f.name),
  };
  let start = 0, end = total - 1, status = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  if (m && (m[1] || m[2]) && total > 0) {
    if (m[1] === "") start = Math.max(0, total - +m[2]);
    else { start = +m[1]; if (m[2] !== "") end = Math.min(+m[2], total - 1); }
    if (start > end || start >= total) { res.writeHead(416, { "Content-Range": "bytes */" + total }); return res.end(); }
    status = 206; hdr["Content-Range"] = `bytes ${start}-${end}/${total}`;
  }
  hdr["Content-Length"] = total === 0 ? 0 : end - start + 1;
  res.writeHead(status, hdr);
  if (total === 0) return res.end();
  const aligned = start - (start % 16);
  let skip = start % 16;
  const rs = fs.createReadStream(path.join(dirOf(code), "f" + f.idx), { start: aligned, end });
  const d = crypto.createDecipheriv("aes-256-ctr", KEY, ctrAt(Buffer.from(f.iv, "hex"), aligned));
  const skipper = new Transform({ transform(chunk, _, cb) { if (skip > 0) { const n = Math.min(skip, chunk.length); chunk = chunk.subarray(n); skip -= n; } cb(null, chunk); } });
  pipeline(rs, d, skipper, res, () => {});
}

// ---------- AI helper (key stays on the server) ----------
const AI_SYSTEM = "You are the AI helper inside the Student Cheat Code website. Help students and anyone else: explain topics clearly, solve problems step by step, read photos people send, and search the web when you need current information. Be friendly and concise. If you are unsure, say so.";
let aiDay = "", aiCount = 0;
async function aiRequest(msgs, tools) {
  const b = { model: AI_MODEL, max_tokens: 2048, system: AI_SYSTEM, messages: msgs };
  if (tools) b.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }];
  const r = await fetch(AI_URL, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": AI_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify(b),
  });
  return { ok: r.ok, status: r.status, d: await r.json().catch(() => ({})) };
}
async function askAI(messages) {
  let tools = AI_SEARCH, msgs = messages.slice();
  for (let i = 0; i < 4; i++) {
    let r = await aiRequest(msgs, tools);
    if (!r.ok && tools && r.status === 400) { tools = false; r = await aiRequest(msgs, false); }
    if (!r.ok) throw new Error((r.d.error && r.d.error.message) || "The AI service returned an error.");
    if (r.d.stop_reason === "pause_turn") { msgs = msgs.concat([{ role: "assistant", content: r.d.content }]); continue; }
    return (r.d.content || []).filter((x) => x.type === "text").map((x) => x.text).join("") || "(No answer)";
  }
  return "That search took too long. Please try again.";
}
function cleanMessages(arr) {
  if (!Array.isArray(arr) || !arr.length || arr.length > 30) return null;
  let images = 0;
  const out = [];
  for (const m of arr) {
    if (!m || (m.role !== "user" && m.role !== "assistant")) return null;
    let blocks = typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content;
    if (!Array.isArray(blocks)) return null;
    const clean = [];
    for (const b of blocks) {
      if (b && b.type === "text" && typeof b.text === "string" && b.text.trim()) clean.push({ type: "text", text: b.text.slice(0, 8000) });
      else if (b && b.type === "image" && b.source && b.source.type === "base64" &&
        ["image/jpeg", "image/png", "image/gif", "image/webp"].includes(b.source.media_type) &&
        typeof b.source.data === "string" && b.source.data.length < 8 * MB && ++images <= 4)
        clean.push({ type: "image", source: { type: "base64", media_type: b.source.media_type, data: b.source.data } });
    }
    if (!clean.length) return null;
    out.push({ role: m.role, content: clean });
  }
  return out[out.length - 1].role === "user" ? out : null;
}

// ---------- Server ----------
const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  const p = new URL(req.url, "http://x").pathname, ip = clientIp(req);
  let m;
  try {
    if (req.method === "GET" && p === "/api/config")
      return json(res, 200, { maxFileMB: Math.round(MAX_FILE / MB), maxFiles: MAX_FILES, maxText: MAX_TEXT, expireHours: TTL / 3600000, ai: !!AI_KEY });

    if (req.method === "POST" && p === "/api/new") {
      if (limit(ip + ":new", 60, 3600000)) return json(res, 429, { error: "Too many shares from this network. Try again later." });
      const body = JSON.parse((await readBody(req, MAX_TEXT * 4 + 1000)).toString() || "{}");
      if (used >= MAX_STORAGE) return json(res, 507, { error: "Server storage is full. Try again later." });
      const code = newCode(), token = crypto.randomBytes(16).toString("hex");
      fs.mkdirSync(dirOf(code), { mode: 0o700 });
      if (body.type === "text") {
        const text = String(body.text || "").slice(0, MAX_TEXT);
        if (!text.trim()) { fs.rmSync(dirOf(code), { recursive: true }); return json(res, 400, { error: "Message is empty" }); }
        writeMeta(code, { type: "text", text, created: Date.now(), tokenHash: sha(token) });
      } else writeMeta(code, { type: "files", files: [], created: Date.now(), tokenHash: sha(token) });
      return json(res, 200, { code, token });
    }

    if (req.method === "PUT" && (m = p.match(/^\/api\/upload\/([A-Z0-9]{6})$/))) {
      const code = m[1], meta = readMeta(code);
      if (!meta || meta.type !== "files") return json(res, 404, { error: "Unknown code" });
      if (!tokenOk(meta, req)) return json(res, 403, { error: "Not allowed" });
      if (meta.files.length >= MAX_FILES) return json(res, 400, { error: "Too many files for one code" });
      const len = +req.headers["content-length"] || 0;
      res.setHeader("Connection", "close");
      if (len > MAX_FILE) return json(res, 413, { error: "File is over " + Math.round(MAX_FILE / MB) + " MB" });
      if (used + len > MAX_STORAGE) return json(res, 507, { error: "Server storage is full. Try again later." });
      const name = safeName(decodeURIComponent(req.headers["x-filename"] || "file")), idx = meta.files.length;
      const iv = crypto.randomBytes(16), file = path.join(dirOf(code), "f" + idx);
      let size = 0;
      const counter = new Transform({ transform(c, _, cb) { size += c.length; if (size > MAX_FILE || used + size > MAX_STORAGE) return cb(new Error("limit")); cb(null, c); } });
      pipeline(req, counter, crypto.createCipheriv("aes-256-ctr", KEY, iv), fs.createWriteStream(file, { mode: 0o600 }), (err) => {
        if (err) { fs.rm(file, { force: true }, () => {}); return json(res, err.message === "limit" ? 413 : 500, { error: "Upload failed" }); }
        used += size;
        meta.files.push({ name, size, idx, iv: iv.toString("hex") });
        writeMeta(code, meta);
        json(res, 200, { ok: true });
      });
      return;
    }

    if (req.method === "GET" && (m = p.match(/^\/api\/get\/([A-Z0-9]{6})$/))) {
      if (limit(ip + ":get", 40, 60000)) return json(res, 429, { error: "Too many attempts. Wait a minute." });
      const meta = readMeta(m[1]);
      if (!meta) return json(res, 404, { error: "Nothing found for that code" });
      const out = { type: meta.type, expiresAt: meta.created + TTL };
      if (meta.type === "text") out.text = meta.text;
      else out.files = meta.files.map((f) => ({ name: f.name, size: f.size, idx: f.idx, kind: kindOf(f.name) }));
      return json(res, 200, out);
    }

    if (req.method === "GET" && (m = p.match(/^\/api\/(download|preview)\/([A-Z0-9]{6})\/(\d+)$/))) {
      if (limit(ip + ":dl", 600, 60000)) return json(res, 429, { error: "Too many requests" });
      return sendFile(req, res, m[2], +m[3], m[1] === "preview");
    }

    if (req.method === "DELETE" && (m = p.match(/^\/api\/share\/([A-Z0-9]{6})$/))) {
      const meta = readMeta(m[1]);
      if (!meta) return json(res, 404, { error: "Not found" });
      if (!tokenOk(meta, req)) return json(res, 403, { error: "Not allowed" });
      fs.rmSync(dirOf(m[1]), { recursive: true, force: true }); scan();
      return json(res, 200, { ok: true });
    }

    if (req.method === "POST" && p === "/api/report") {
      if (limit(ip + ":rep", 10, 3600000)) return json(res, 429, { error: "Too many reports. Try again later." });
      const b = JSON.parse((await readBody(req, 5000)).toString() || "{}");
      const code = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
      const reason = String(b.reason || "").replace(/[\r\n]+/g, " ").slice(0, 300);
      if (code.length !== 6) return json(res, 400, { error: "Bad code" });
      fs.appendFileSync(path.join(DATA_DIR, "reports.log"), JSON.stringify({ time: new Date().toISOString(), code, reason }) + "\n", { mode: 0o600 });
      return json(res, 200, { ok: true });
    }

    if (p.startsWith("/api/admin/")) {
      if (!ADMIN_KEY) return json(res, 503, { error: "Admin is off. Set ADMIN_KEY to use it." });
      if (limit(ip + ":adm", 30, 60000)) return json(res, 429, { error: "Too many attempts" });
      const a = Buffer.from(sha(String(req.headers["x-admin-key"] || ""))), k = Buffer.from(sha(ADMIN_KEY));
      if (!crypto.timingSafeEqual(a, k)) return json(res, 403, { error: "Wrong admin key" });
      if (req.method === "GET" && p === "/api/admin/reports") {
        let rows = [];
        try { rows = fs.readFileSync(path.join(DATA_DIR, "reports.log"), "utf8").trim().split("\n").filter(Boolean).slice(-100).map((l) => JSON.parse(l)).reverse(); } catch {}
        rows.forEach((r) => { const meta = readMeta(r.code); r.exists = !!meta; r.type = meta ? meta.type : ""; });
        return json(res, 200, { usedMB: Math.round(used / MB), maxGB: Math.round(MAX_STORAGE / GB), reports: rows });
      }
      if (req.method === "DELETE" && (m = p.match(/^\/api\/admin\/share\/([A-Z0-9]{6})$/))) {
        if (!readMeta(m[1])) return json(res, 404, { error: "No active share with that code" });
        fs.rmSync(dirOf(m[1]), { recursive: true, force: true }); scan();
        return json(res, 200, { ok: true });
      }
      return json(res, 404, { error: "Not found" });
    }

    if (req.method === "POST" && p === "/api/ai") {
      if (!AI_KEY) return json(res, 503, { error: "The AI helper isn’t switched on yet. The site owner needs to add an API key." });
      if (limit(ip + ":ai", 15, 60000)) return json(res, 429, { error: "Slow down a little and try again in a minute." });
      const day = new Date().toISOString().slice(0, 10);
      if (day !== aiDay) { aiDay = day; aiCount = 0; }
      if (++aiCount > AI_DAILY) return json(res, 429, { error: "The AI helper has reached today’s limit. Try again tomorrow." });
      const msgs = cleanMessages(JSON.parse((await readBody(req, 25 * MB)).toString() || "{}").messages);
      if (!msgs) return json(res, 400, { error: "Bad request" });
      try { return json(res, 200, { reply: await askAI(msgs) }); }
      catch (e) { return json(res, 502, { error: String(e.message || "AI error").slice(0, 300) }); }
    }

    if (p.startsWith("/api/")) return json(res, 404, { error: "Not found" });

    if (req.method === "GET") {
      const rel = p === "/" ? "index.html" : decodeURIComponent(p.slice(1));
      const file = path.join(PUBLIC, path.normalize(rel));
      if (file.startsWith(PUBLIC + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        const ext = path.extname(file);
        res.writeHead(200, {
          "Content-Type": STATIC[ext] || "application/octet-stream",
          "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600",
          "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'",
        });
        return fs.createReadStream(file).pipe(res);
      }
    }
    res.writeHead(404, { "Content-Type": "text/plain" }); res.end("Not found");
  } catch (e) {
    json(res, e.status || 500, { error: e.status === 413 ? "Request too large" : "Server error" });
  }
});
server.requestTimeout = 0;      // allow very large, slow uploads
server.headersTimeout = 60000;
server.listen(PORT, () => {
  console.log("Student Cheat Code is running on http://localhost:" + PORT);
  console.log("Private data folder:", DATA_DIR);
  console.log("AI helper:", AI_KEY ? "ON" : "OFF (set ANTHROPIC_API_KEY to turn on)");
  console.log("Admin page:", ADMIN_KEY ? "ON at /admin.html" : "OFF (set ADMIN_KEY to turn on)");
});
