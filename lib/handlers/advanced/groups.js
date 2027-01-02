"use strict";

const { register, group, admin, target, proposal, fail, say } = require("./commands");
const { botIds } = require("../../utils/identity");
const { read, change } = require("../../database/advanced");
const db = require("../../database/functions");

const controls = { antispam: db.antispam, antibot: db.antibot, antifake: db.antifake };
async function guards(jid) {
  const result = { antilink: !!(await db.antilinkConfig.get(jid))?.enabled };
  for (const [name, store] of Object.entries(controls)) result[name] = (await store.get()).some(r => r.jid === jid);
  return result;
}

async function preset(m, name) {
  await admin(m);
  if (!["off","minimal","recommended"].includes(name)) fail("Choose minimal, recommended or off.");
  const old = await guards(m.jid);
  const spam = name !== "off";
  if (old.antispam !== spam) await db.antispam[spam ? "set" : "delete"](m.jid);
  const link = name === "recommended";
  if (old.antilink !== link) {
    if (await db.antilinkConfig.get(m.jid)) await db.antilinkConfig.update(m.jid, { enabled: link });
    else await db.antilinkConfig.set(m.jid, { enabled: link });
  }
  return guards(m.jid);
}

async function groupAction(m, value) {
  await admin(m);
  const action = new Map([["open","not_announcement"], ["close","announcement"], ["locked","locked"], ["unlocked","unlocked"]]).get(value);
  if (!action) fail("Choose open, close, locked or unlocked.");
  await m.client.groupSettingUpdate(m.jid, action);
  return say(m, "Group updated.");
}

function install() {
  const add = (cmd, usage, description, fn) => register(cmd, usage, description, "group", fn);
  const own = (cmd, usage, description, fn) => register(cmd, usage, description, "owner", fn, { self: true });
  add("group", "open|close|locked|unlocked", "Set messaging or editing permissions", groupAction);
  for (const name of ["admins","groupinfo","notify"]) add(name, "", "Show group details or mention members", async (m, text) => {
    group(m);
    const meta = await m.client.groupMetadata(m.jid);
    const people = meta.participants || [];
    const admins = people.filter(p => p.admin || p.isAdmin || p.isSuperAdmin);
    if (name === "groupinfo") return say(m, [meta.subject, meta.id, meta.desc, people.length + " members · " + admins.length + " admins",
      meta.announce ? "Admins can send" : "Everyone can send", meta.restrict ? "Admins can edit" : "Everyone can edit"].filter(Boolean).join("\n"));
    if (name === "notify") await admin(m);
    const ids = (name === "admins" ? admins : people).map(p => p.id).filter(Boolean);
    return m.client.sendMessage(m.jid, { mentions: ids, text: name === "admins" ? ids.map(id => "@" + id.split("@")[0]).join("\n") || "No admins found." : text || "Group announcement" });
  });
  for (const action of ["approve","reject"]) add(action, "<number>|all", "Handle group join requests", async (m, text) => {
    await admin(m);
    const pending = await m.client.groupRequestParticipantsList(m.jid);
    const wanted = text === "all" ? null : target(m, text);
    const ids = pending.filter(p => !wanted || [p.jid, p.phoneNumber, p.lid].includes(wanted)).map(p => p.jid).filter(Boolean);
    if (!ids.length) fail("No matching pending requests.");
    const go = async current => {
      const results = await current.client.groupRequestParticipantsUpdate(current.jid, ids, action);
      return say(current, "Processed " + results.filter(r => +r.status === 200).length + " of " + ids.length + " requests.");
    };
    return wanted ? go(m) : proposal(m, action + " all " + ids.length + " requests?", go);
  });
  add("groupsettings", "", "Show active chat protections", async m => {
    group(m);
    return say(m, format(await guards(m.jid)));
  });
  own("groupsetup", "minimal|recommended|off", "Configure anti-spam and link deletion", async (m, text) => {
    if (!["minimal","recommended","off"].includes(text)) fail("Minimal enables anti-spam. Recommended also enables anti-link. Off disables both.");
    group(m);
    return proposal(m, "Apply " + text + " in this group? Anti-spam can remove members.", async current => say(current, format(await preset(current, text))));
  });
  own("createlog", "[name]", "Create a private log group", async (m, name) => proposal(m, "Create a group for bot events?", async current => {
    const created = await current.client.groupCreate(name || "Alexa MD events", []);
    await change("settings", s => { s.log = created.id; });
    return say(current, "Created log group " + created.id);
  }));
  own("setlog", "[off]", "Route event notifications to this group", async (m, value) => {
    if (value !== "off") group(m);
    await change("settings", s => { s.log = value === "off" ? null : m.jid; });
    return say(m, value === "off" ? "Log group disabled." : "This group receives event notifications.");
  });
  own("statussaver", "on|off", "Save incoming statuses to your own chat", async (m, text) => {
    if (!["on", "off"].includes(text)) return say(m, (await read("settings")).statusSaver ? "On" : "Off");
    await change("settings", s => { s.statusSaver = text === "on"; });
    return say(m, "Status saver " + text);
  });
  own("save", "", "Save a quoted message to yourself", async m => {
    if (!m.quoted?.message) fail("Reply to a message or status.");
    return m.client.sendMessage(botIds(m.client).pn, { forward: m.quoted, force: true });
  });
  own("poststatus", "number[,number] | text", "Post to selected status viewers", (m, input) => {
    const [raw, ...rest] = input.split("|");
    const list = [...new Set(raw.split(",").map(x => x.trim().replace(/^\+/, "")))];
    const text = rest.join("|").trim();
    if (!list.length || list.length > 25 || list.some(v => !/^\d{6,15}$/.test(v))) fail("Specify up to 25 viewers before |.");
    const kind = m.reply_message?.image ? "image" : m.reply_message?.video ? "video" : null;
    if (!text && !kind) fail("Provide text or reply to a photo or video.");
    return proposal(m, "Post status for " + list.length + " selected viewers?", async current => {
      const payload = kind ? { [kind]: await m.reply_message.download("buffer"), caption: text } : { text };
      await current.client.sendMessage("status@broadcast", payload, { broadcast: true, statusJidList: list.map(v => v + "@s.whatsapp.net") });
      return say(current, "Status sent.");
    });
  });
}

const format = obj => Object.entries(obj).map(([key, value]) => key + " · " + (value ? "on" : "off")).join("\n");
module.exports = { install, guards, preset, groupAction };
