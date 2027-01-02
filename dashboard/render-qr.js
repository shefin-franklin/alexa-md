const { randomBytes, timingSafeEqual } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { qrPng } = require("../lib/connection/hatchery");

const pending = new WeakMap();
const enabled = () => process.env.RENDER === "true" && process.env.USE_SERVER !== "false";

function clearQr(sock) {
  const entry = pending.get(sock);
  if (entry) clearTimeout(entry.timer);
  pending.delete(sock);
}

// Each pending socket gets its own key. Never put it in a URL or a database.
function showRenderQr(bot, sock, qr) {
  if (!enabled() || !sock || bot.hatch) return false;
  if (bot.sock !== sock || bot.stopped || bot.isConnected) return true;
  const previous = pending.get(sock);
  const key = previous?.key || randomBytes(18).toString("base64url");
  if (previous) clearTimeout(previous.timer);
  const entry = { key, qr };
  pending.set(sock, entry);
  // Baileys normally rotates after 60s, then every 20s. Allow timer jitter
  // without invalidating the key between consecutive updates.
  entry.timer = setTimeout(() => clearQr(sock), 65000).unref();
  if (!previous) {
    const url = process.env.RENDER_EXTERNAL_URL || "your Render service URL";
    console.log(`[${bot.sessionId}] Open ${url}/qr and enter this private QR access key: ${key}`);
  }
  return true;
}

function authorized(manager, header) {
  const token = /^Bearer ([\w-]{24})$/.exec(header || "")?.[1];
  if (!token) return;
  for (const bot of manager.bots.values()) {
    const entry = pending.get(bot.sock);
    if (!entry || bot.stopped || bot.isConnected) continue;
    if (timingSafeEqual(Buffer.from(entry.key), Buffer.from(token))) return entry;
  }
}

let page;
async function serveQr(req, res, manager, path) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  if (req.method !== "GET") return res.writeHead(405, { Allow: "GET" }).end();
  if (path === "/qr") {
    page ||= readFileSync(join(__dirname, "render-qr.html"));
    return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page);
  }
  const entry = authorized(manager, req.headers.authorization);
  if (!entry) return res.writeHead(401).end();
  entry.image ||= qrPng(entry.qr);
  const image = await entry.image;
  if (authorized(manager, req.headers.authorization) !== entry) return res.writeHead(409).end();
  res.writeHead(200, { "Content-Type": "image/png" }).end(image);
}

function handleRenderQr(req, res, manager, path) {
  if (!enabled() || (path !== "/qr" && path !== "/qr/image")) return false;
  serveQr(req, res, manager, path).catch(() => res.writeHead(500).end());
  return true;
}

module.exports = { showRenderQr, clearQr, handleRenderQr };
