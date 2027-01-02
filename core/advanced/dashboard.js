"use strict";

const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { timingSafeEqual, randomUUID } = require("node:crypto");
const config = require("../../config");
const { Message } = require("../../lib/classes");
const { isHatchedId } = require("../session/hatchery");
const { botIds } = require("../identity");
const { UserError } = require("../pipeline/errors");
const state = require("./state");
const ops = require("./operations");
const { allowed, execute } = require("./runner");
const { commands, commandName } = require("./commands");

const ids = new WeakMap();
const requests = new WeakMap();
const shell = readFileSync(join(__dirname, "dashboard.html"));
const enabled = () => String(process.env.ADMIN_HTTP_TOKEN || "").trim().length >= 32;
function valid(header) {
  const value = Buffer.from(header || "");
  const expected = Buffer.from("Bearer " + process.env.ADMIN_HTTP_TOKEN.trim());
  return value.length === expected.length && timingSafeEqual(value, expected);
}

function sessions(manager) {
  return [...manager.bots.values()].filter(bot => !bot.hatch && !isHatchedId(bot.sessionId)).map((bot, i) => {
    if (!ids.has(bot)) ids.set(bot, randomUUID());
    return { bot, id: ids.get(bot), label: "Account " + (i+1), online: Boolean(bot.isConnected && bot.sock) };
  });
}

async function overview(bot) {
  const s = await state.read("settings");
  return { mode: config.MODE, metrics: state.metrics(), uptime: Math.floor(process.uptime()),
    memory: Math.round(process.memoryUsage().rss / 1048576), commands: commands.filter(c => c.pattern).length,
    flags: { ...ops.flags, ...s.flags }, policy: { ...ops.policies, ...s.policy }, audit: (await state.read("audit", [])).slice(0,30),
    agent: Boolean(require("../features").privateServices && require("./agent").providerKey()),
    available: [...allowed].filter(name => commands.some(c => commandName(c) === name)),
    reconnects: bot.reconnectAttempts || 0 };
}

async function operation(bot, body) {
  const { action, value, name, jid } = body;
  const sock = bot.sock;
  if (action === "overview") return overview(bot);
  if (action === "groups") {
    const groups = await sock.groupFetchAllParticipating();
    return Object.values(groups).map(g => ({ id: g.id, subject: g.subject, size: g.size || g.participants?.length || 0 }));
  }
  if (action === "inspect") {
    if (!/^[\d-]+@g\.us$/.test(jid)) throw new UserError("Select a group.");
    const meta = await sock.groupMetadata(jid);
    return { subject: meta.subject, locked: meta.announce, protections: await require("./groups").guards(jid),
      members: meta.participants.map(p => ({ id: p.id, admin: !!p.admin })) };
  }
  if (!["flag","policy","mode","presence","command","message","ask","moderate"].includes(action)) throw new UserError("Unknown action.");
  if (body.confirm !== true) throw new UserError("Confirmation required.");
  if (requests.get(bot) > Date.now()) throw new UserError("Wait a moment before the next action.");
  requests.set(bot, Date.now() + 1000);
  if (action === "flag") await ops.setFlag(name, value);
  if (action === "policy") await ops.setPolicy(name, value);
  if (action === "mode") {
    if (!["public","private"].includes(value)) throw new UserError("Invalid mode.");
    await require("../config/store").set("MODE", value, { persist: true });
  }
  if (action === "presence") {
    if (!["available","unavailable"].includes(value)) throw new UserError("Invalid presence.");
    await sock.sendPresenceUpdate(value);
  }
  let result = "Done";
  if (["command","message","ask","moderate"].includes(action)) {
    if (typeof value !== "string" || !value.trim() || value.length > 3000) throw new UserError("Enter up to 3000 characters.");
    const chat = action === "ask" ? botIds(sock).pn : jid;
    if (typeof chat !== "string" || !/^(?:[\d-]+@g\.us|\d{6,18}@(s\.whatsapp\.net|lid))$/.test(chat)) throw new UserError("Choose one chat.");
    const m = new Message(sock, { key: { remoteJid: chat, fromMe: true, id: randomUUID() }, message: { conversation: value } });
    m.sendReply = m.reply = async text => { result = String(text); };
    if (action === "command") await execute(m, value, "dashboard");
    if (action === "message") await sock.sendMessage(chat, { text: value });
    if (action === "moderate") {
      if (!ops.check("group", await state.read("settings"), true)) throw new UserError("Moderation disabled.");
      await require("./commands").admin(m);
      const metadata = await sock.groupMetadata(chat);
      if (!["promote","demote","remove"].includes(name) || !metadata.participants.some(p => p.id === value)) throw new UserError("Select a valid member and action.");
      const [response] = await sock.groupParticipantsUpdate(chat, [value], name);
      if (Number(response?.status) !== 200) throw new UserError("WhatsApp declined the update.");
    }
    if (action === "ask") {
      const s = await state.read("settings");
      if (!require("../features").privateServices || s.flags?.agent === false ||
          String(config.DISABLED_COMMANDS || "").split(",").includes("agent")) throw new UserError("Agent disabled.");
      await require("./agent").agent(m, value);
    }
  }
  await state.audit(action, "ok", "dashboard");
  return { result };
}

async function serve(req, res, manager, path) {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("X-Content-Type-Options","nosniff");
  if (!enabled()) return res.writeHead(404).end();
  if (path === "/admin" && req.method === "GET") return res.writeHead(200, {"Content-Type":"text/html; charset=utf-8"}).end(shell);
  if (req.method !== "POST" || path !== "/admin/api") return res.writeHead(405).end();
  if (!valid(req.headers.authorization)) return res.writeHead(401).end();
  if (req.headers["content-type"] !== "application/json") return res.writeHead(415).end();
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    if ((size += chunk.length) > 16384) return res.writeHead(413).end();
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks)); } catch { return res.writeHead(400).end(); }
  const list = sessions(manager);
  res.setHeader("Content-Type","application/json");
  if (body?.action === "sessions") return res.end(JSON.stringify(list.map(({ id,label,online }) => ({ id,label,online }))));
  const current = list.find(s => s.id === body?.id);
  if (!current?.online) return res.writeHead(409).end(JSON.stringify({ error: "Account unavailable. Refresh the session list." }));
  const result = await current.bot.inSession(() => operation(current.bot, body));
  res.end(JSON.stringify(result));
}

function handleDashboard(req, res, manager, path) {
  if (path !== "/admin" && path !== "/admin/api") return false;
  serve(req, res, manager, path).catch(err => {
    if (res.headersSent) return res.destroy();
    res.writeHead(err.userFacing ? 400 : 500, {"Content-Type":"application/json"}).end(JSON.stringify({
      error: err.userFacing ? err.message : "The operation failed. Check the account and permissions."
    }));
  });
  return true;
}

module.exports = { handleDashboard, enabled };
