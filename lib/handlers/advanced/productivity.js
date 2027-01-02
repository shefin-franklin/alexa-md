"use strict";

const { register, first, parts, fail, say } = require("./commands");
const { read, change } = require("../../database/advanced");
const { scheduledMessages } = require("../../database/models/schedules");
const { randomUUID } = require("node:crypto");

function duration(input) {
  const match = /^(\d+)(s|m|h|d|w)$/i.exec(input);
  const ms = match && Number(match[1]) * { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 }[match[2].toLowerCase()];
  if (!ms || ms > 366 * 86400000) fail("Specify a duration such as 30m, 2h or 7d, up to one year.");
  return ms;
}

function poll(input) {
  const [name, ...values] = parts(input);
  if (!name || name.length > 255 || values.length < 2 || values.length > 12 ||
      values.some(v => !v || v.length > 100) || new Set(values.map(v => v.toLowerCase())).size !== values.length)
    fail("Provide a question and 2–12 distinct options separated by |.");
  return { poll: { name, values, selectableCount: 1 } };
}

async function notes(m, input, quoted = false) {
  const [op, args] = first(input);
  const [key, text] = first(args);
  const space = (quoted ? "quotes:" : "notes:") + m.jid;
  if (!op || op === "list") {
    const rows = await read(space, []);
    return say(m, rows.map((row, i) => (i + 1) + ". " + row.key).join("\n") || "No saved entries in this chat.");
  }
  if (!key || !["get", "del", "set"].includes(op)) fail("Use set <name> <text>, get <name>, del <name> or list.");
  const find = rows => rows.findIndex(item => item.key === key);
  if (op === "get") {
    const rows = await read(space, []);
    const item = rows[find(rows)] || rows[Number(key) - 1];
    if (!item) fail("Entry not found.");
    if (!quoted) return say(m, item.text);
    const data = JSON.parse(item.json, (await require("../../utils/helpers").loadBaileys()).BufferJSON.reviver);
    return m.client.sendMessage(m.jid, { forward: data, force: true });
  }
  await change(space, async rows => {
    let i = find(rows);
    if (op === "del") {
      if (i === -1 && /^\d+$/.test(key)) i = Number(key) - 1;
      if (!rows[i]) fail("Entry not found.");
      rows.splice(i, 1);
      return;
    }
    if (key.length > 60 || (i < 0 && rows.length >= 100)) fail("Limit of 100 entries per chat and 60 characters per name.");
    const item = { key };
    if (quoted) {
      if (!m.quoted?.message) fail("Reply to a message to save it.");
      item.json = JSON.stringify(m.quoted, (await require("../../utils/helpers").loadBaileys()).BufferJSON.replacer);
      if (item.json.length > 64000) fail("The quoted message is too large.");
    } else {
      item.text = text || m.reply_message?.text;
      if (!item.text || item.text.length > 4000) fail("Supply up to 4000 characters or reply to text.");
    }
    if (i >= 0) rows[i] = item;
    else rows.push(item);
  }, []);
  return say(m, (op === "del" ? "Removed " : "Saved ") + key);
}

async function reminder(m, input) {
  const [token, rest] = first(input);
  const repeat = ["daily", "weekly"].includes(token) ? token : null;
  const [delay, text] = repeat ? first(rest) : [token, rest];
  if (!text || text.length > 3000) fail("Use a duration followed by a short reminder.");
  const at = new Date(Date.now() + duration(delay));
  const id = randomUUID().slice(0, 12);
  await scheduledMessages.add(m.jid, JSON.stringify({ text: "⏰ " + text, _reminder: id }), at, repeat);
  return say(m, "Reminder " + id + " scheduled for " + at.toISOString() + (repeat ? " · " + repeat : ""));
}

async function listReminders(m, remove) {
  const lines = [];
  for (const row of await scheduledMessages.getAllPending()) {
    if (row.jid !== m.jid) continue;
    let payload;
    try { payload = JSON.parse(row.message); } catch { continue; }
    if (!payload?._reminder) continue;
    if (remove && payload._reminder === remove) {
      if (await scheduledMessages.delete(row.id)) return say(m, "Reminder cancelled.");
    }
    lines.push(payload._reminder + " · " + new Date(row.scheduleTime).toISOString() + " · " + (row.repeat ? row.repeat + " · " : "") + payload.text);
  }
  return say(m, remove ? "No matching reminder here." : lines.join("\n") || "No pending reminders.");
}

function install() {
  const add = (name, usage, desc, fn) => register(name, usage, desc, "productivity", fn);
  add("note", "set|get|del|list [name] [text]", "Manage notes for this chat", notes);
  add("savequoted", "<name>", "Save a quoted message in this chat", (m, s) => notes(m, "set " + s, true));
  add("getquoted", "[name]", "List or replay saved messages", (m, s) => notes(m, s ? "get " + s : "list", true));
  add("delquoted", "<name>", "Remove a saved quote", (m, s) => notes(m, "del " + s, true));
  add("remind", "[daily|weekly] 30m Drink water", "Schedule a persistent reminder", reminder);
  add("reminders", "", "List pending chat reminders", m => listReminders(m));
  add("cancelremind", "<id>", "Cancel a reminder in this chat", (m, id) => listReminders(m, id || "-"));
  add("poll", "Question | A | B", "Create a single-choice poll", (m, text) => m.client.sendMessage(m.jid, poll(text)));
  add("pin", "[24h|7d|30d|unpin]", "Pin a quoted message", (m, value) => {
    const time = new Map([["24h", 86400], ["7d", 604800], ["30d", 2592000], ["unpin", 0]]).get(value || "24h");
    if (!m.quoted?.key || time === undefined) fail("Reply to a message with 24h, 7d, 30d or unpin.");
    return m.client.sendMessage(m.jid, { pin: { type: time ? 1 : 2, time, key: m.quoted.key } });
  });
  add("vcard", "Name | number", "Send a contact card", (m, text) => {
    const [name, number] = parts(text);
    const digits = number?.replace(/^\+/, "");
    if (!name || /[;\\,\r\n]/.test(name) || !/^\d{6,15}$/.test(digits)) fail("Use Name | phone number with country code.");
    const vcard = ["BEGIN:VCARD", "VERSION:3.0", "FN:" + name, "TEL;type=CELL;waid=" + digits + ":+" + digits, "END:VCARD"].join("\r\n");
    return m.client.sendMessage(m.jid, { contacts: { displayName: name, contacts: [{ vcard }] } });
  });
  add("loc", "latitude,longitude [name]", "Send a location", (m, text) => {
    const match = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s+(.+))?$/.exec(text);
    if (!match || Math.abs(+match[1]) > 90 || Math.abs(+match[2]) > 180) fail("Provide valid latitude,longitude.");
    return m.client.sendMessage(m.jid, { location: { degreesLatitude: +match[1], degreesLongitude: +match[2], name: match[3] } });
  });
  add("html", "<markup>", "Send static HTML as a document", async (m, raw) => {
    let html = raw || m.reply_message?.text;
    if (!html && m.reply_message?.mimetype === "text/html") html = (await m.reply_message.download("buffer")).toString("utf8");
    if (!html || html.length > 64000) fail("Provide HTML up to 64,000 characters.");
    const { JSDOM } = require("jsdom");
    const { document } = new JSDOM(html).window;
    const allowed = new Set("p h1 h2 h3 h4 ul ol li em b strong i span div code pre blockquote br hr table thead tbody tr th td".toUpperCase().split(" "));
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      if (!allowed.has(el.tagName) || el.namespaceURI !== "http://www.w3.org/1999/xhtml") el.remove();
      else for (const attr of [...el.attributes]) el.removeAttribute(attr.name);
    }
    const out = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"><title>Alexa MD</title>' + document.body.innerHTML;
    return m.client.sendMessage(m.jid, { document: Buffer.from(out), mimetype: "text/html", fileName: "message.html" });
  });
}

module.exports = { install, duration, poll, reminder, listReminders };
