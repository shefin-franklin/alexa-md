"use strict";

const state = require("./state");
const { botIds } = require("../identity");
const { randomBytes } = require("node:crypto");
const { first, fail, say } = require("./commands");

const types = new Set(["member_join", "member_leave", "member_promote", "member_demote",
  "message_contains", "link_detected", "media_received", "profanity_detected"]);
const lastNotice = new Map();

async function watchers(m, args) {
  const [op, text] = first(args);
  if (!op || op === "list") {
    const list = (await state.read("settings")).watchers || [];
    return say(m, list.filter(w => w.jid === m.jid).map(w => [w.id,w.event,w.word].join(" ")).join("\n") || "No watchers in this chat.");
  }
  const result = await state.change("settings", s => {
    const list = s.watchers ||= [];
    if (op === "cancel") {
      const i = list.findIndex(w => w.jid === m.jid && w.id === text);
      if (i < 0) fail("Watcher not found in this chat.");
      list.splice(i, 1);
      return "Watcher cancelled.";
    }
    const [event, word] = first(text);
    if (op !== "add" || !types.has(event) || (["message_contains","profanity_detected"].includes(event) && !word))
      fail("Use add with one of " + [...types].join(", ") + ". Supply a keyword for text checks.");
    if (list.length >= 30 || word.length > 80) fail("Maximum of 30 watchers and 80 characters per keyword.");
    const id = randomBytes(5).toString("hex");
    list.push({ id, jid: m.jid, event, word: word.toLowerCase() });
    return "Watching " + event + " · " + id;
  });
  return say(m, result);
}

async function alert(sock, jid, settings, events, text = "") {
  if (settings.flags?.agent === false || !require("../features").privateServices) return;
  for (const w of settings.watchers || []) {
    if (w.jid !== jid || !events.includes(w.event) || !text.toLowerCase().includes(w.word)) continue;
    const key = state.account() + "/" + w.id;
    if (lastNotice.get(key) > Date.now()) continue;
    lastNotice.set(key, Date.now() + 60000);
    if (lastNotice.size > 500) for (const [k, until] of lastNotice) if (until <= Date.now()) lastNotice.delete(k);
    await sock.sendMessage(settings.log || botIds(sock).pn, { text: "Alexa MD · " + w.event + " · " + w.id });
  }
}

async function incoming(env, settings) {
  const { msg, sock, jid, fromMe } = env;
  const type = env.type || "message";
  state.metrics().received++;
  if (settings.monitored?.includes(jid))
    await state.append("monitor:" + jid, { type, direction: fromMe ? "out" : "in" }, 200);
  if (fromMe) return;
  const media = /^(image|video|audio|document|sticker)Message$/.test(type);
  if (jid === "status@broadcast") {
    if (settings.statusSaver && !require("../pipeline/middleware/receipts").isOwnStatus(msg.key, sock) && (media || type === "extendedTextMessage"))
      await sock.sendMessage(botIds(sock).pn, { forward: msg, force: true });
    return;
  }
  if (!settings.watchers?.length) return;
  const text = typeof env.text === "string" ? env.text : "";
  const events = ["message_contains","profanity_detected"];
  if (/https?:\/\//i.test(text)) events.push("link_detected");
  if (media) events.push("media_received");
  await alert(sock, jid, settings, events, text);
}

async function participants(sock, update) {
  const event = { add: "member_join", remove: "member_leave", promote: "member_promote", demote: "member_demote" }[update.action];
  if (event) await alert(sock, update.id, await state.read("settings"), [event]);
}

module.exports = { watchers, incoming, participants };
