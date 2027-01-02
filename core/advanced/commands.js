"use strict";

const { Module, commands, commandName, helpPrefix, patternFor } = require("../plugins/registry");
const { UserError } = require("../pipeline/errors");
const { isGroupAdmin } = require("../identity");
const { randomBytes } = require("node:crypto");
const state = require("./state");

const entries = new Map();
const aliases = new Map();
const pending = new Map();
const fail = text => { throw new UserError(text); };
const say = (m, value) => m.sendReply(String(value || "No results.").slice(0, 12000));
const parts = text => text.split("|").map(s => s.trim());
const first = text => {
  const [word = "", ...rest] = text.trim().split(/\s+/);
  return [word.toLowerCase(), rest.join(" ")];
};
function group(m) {
  if (!m.isGroup) fail("Use this command in a group.");
}
function target(m, raw = "") {
  const who = m.mention?.[0] || m.reply_message?.jid;
  if (who && /@(lid|s\.whatsapp\.net)$/.test(who)) return who;
  const number = raw.replace(/^[@+]/, "").replace(/[ ()-]/g, "");
  if (!/^\d{6,15}$/.test(number)) fail("Mention someone, reply to them or supply a number with country code.");
  return number + "@s.whatsapp.net";
}
async function admin(m) {
  group(m);
  if (!await isGroupAdmin(m.client, m.jid, m.client.user?.id, m.client.user?.lid)) fail("The linked account must be a group admin.");
}

function register(name, usage, desc, use, handler, { self = false, publicHelp = false } = {}) {
  const cmd = Module({
    pattern: name + "(?:\\s+([\\s\\S]*))?$",
    fromMe: publicHelp ? undefined : true, usage: "." + name + (usage ? " " + usage : ""), desc, use,
  }, async (m, match) => {
    if (self && !m.fromMe) return;
    return handler(m, (match?.[1] || "").trim());
  });
  cmd.advanced = true;
  cmd.selfOnly = self;
  entries.set(name, cmd);
}

function alias(name, command, adapt = text => text) {
  aliases.set(name, { command, adapt });
}

// Resolve aliases before permission checks, including the target's disabled state.
function resolve(text, env) {
  if (!text || !entries.size) return { text };
  const prefix = require("../plugins/registry").currentHandlerPrefix();
  const match = new RegExp("(" + prefix + ")([a-z0-9]+)(?:\\s+([\\s\\S]*))?$", "i").exec(text);
  if (!match) return { text };
  const [, lead, word, arg = ""] = match;
  const key = word.toLowerCase();
  if (key === "quoted" && arg.trim()) {
    const [op, rest] = first(arg);
    const name = op === "del" ? "delquoted" : "savequoted";
    return { text: lead + name + " " + (op === "del" ? rest : arg), exact: entries.get(name) };
  }
  if (key === "sudo") {
    const [op, rest] = first(arg);
    const name = new Map([["add", "setsudo"], ["del", "delsudo"], ["list", "getsudo"], ["", "getsudo"]]).get(op);
    if (!name || (op !== "list" && rest && !env?.isGroup)) return { text: lead + "help sudo", exact: entries.get("help") };
    const exact = commands.find(c => commandName(c) === name);
    return { text: lead + name + " " + rest, exact, unavailable: !exact };
  }
  if (entries.has(key)) return { text: lead + key + (arg ? " " + arg : ""), exact: entries.get(key) };
  const a = aliases.get(key);
  if (!a) return { text };
  const exact = commands.find(c => commandName(c) === a.command);
  if (!exact) return { text, unavailable: true };
  const value = a.adapt(arg);
  return { text: lead + a.command + (value ? " " + value : ""), exact };
}

function describe(name) {
  const key = name.replace(/^[.#]/, "").toLowerCase();
  if (key === "sudo") return helpPrefix() + "sudo add|del|list · Mention or reply in a group. In a DM the target is the current contact.";
  const cmd = commands.find(c => commandName(c) === (aliases.get(key)?.command || key));
  if (!cmd) return "Command unavailable.";
  return [cmd.usage || helpPrefix() + commandName(cmd), cmd.desc,
    cmd.selfOnly ? "Linked account only" : cmd.fromMe ? "Owner or sudo" : "Standard access",
    cmd.adminOnly && "Group admin rules apply"].filter(Boolean).join("\n");
}

function proposal(m, title, perform) {
  if (!m.fromMe) fail("The linked account must request this action.");
  const id = randomBytes(6).toString("hex");
  const now = Date.now();
  for (const [key, item] of pending) if (item.until <= now) pending.delete(key);
  if (pending.size >= 200) fail("Too many pending actions.");
  pending.set(id, { account: state.account(), jid: m.jid, until: now + 60000, perform });
  const timer = setTimeout(() => pending.delete(id), 60000);
  timer.unref();
  return say(m, title + "\nApprove within 60 seconds using " + helpPrefix() + "confirm " + id);
}
async function confirm(m, id) {
  const item = pending.get(id);
  if (!m.fromMe || !item || item.account !== state.account() || item.jid !== m.jid || item.until <= Date.now())
    fail("No matching pending action here.");
  pending.delete(id);
  return item.perform(m);
}

module.exports = { register, alias, resolve, describe, entries, aliases, fail, say, parts, first,
  group, admin, target, proposal, confirm, commands, commandName, helpPrefix, patternFor };
