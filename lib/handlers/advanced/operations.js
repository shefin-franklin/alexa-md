"use strict";

const { register, first, target, say, fail, proposal, commandName, commands, aliases } = require("./commands");
const state = require("../../database/advanced");
const { botIds } = require("../../utils/identity");

const flags = { media: true, stickers: true, moderation: true, watchers: true, broadcast: true, maintenance: false };
const policies = { rate: 20, quiet: "off", broadcast: "off" };
const buckets = new Map();
const readers = new Set(["groupinfo", "groupsettings", "admins"]);
const moderators = new Set([...readers, "poll", "pin"]);
const family = {
  media: "quote img mp3 mp4 trim vmix avmix slow sped bass gif url upload compress pdf take resize rotate flip photo doc",
  stickers: "sticker take stickeraudio ttp attp exif",
  moderation: "group groupsetup promote demote kick warn rmwarn approve reject mute unmute antilink antispam antibot",
  watchers: "watchers",
  broadcast: "broadcast poststatus",
};

// Ignore retired settings without rewriting a previously deployed database.
function activeFlags(settings) {
  return Object.fromEntries(Object.entries(flags).map(([name, fallback]) =>
    [name, settings.flags?.[name] ?? fallback]));
}

function quiet(range, date = new Date()) {
  if (!range || range === "off") return false;
  const [start, end] = range.split("-");
  const now = date.toTimeString().slice(0, 5);
  return start < end ? now >= start && now < end : now >= start || now < end;
}

function check(name, settings, owner, sender) {
  const f = activeFlags(settings);
  const p = { ...policies, ...settings.policy };
  for (const [key, names] of Object.entries(family)) if (!f[key] && names.split(" ").includes(name)) return false;
  if (owner) return true;
  if (f.maintenance || quiet(p.quiet) || settings.roles?.[sender] === "blocked") return false;
  const k = state.account() + "/" + sender;
  const now = Date.now();
  if (buckets.size > 5000) for (const [id, v] of buckets) if (v.until < now) buckets.delete(id);
  const entry = buckets.get(k);
  if (!entry || now >= entry.until) buckets.set(k, { count: 1, until: now + 60000 });
  else if (++entry.count > p.rate) return false;
  return true;
}

function delegated(name, roles, sender) {
  const role = roles?.[sender];
  return (role === "moderator" ? moderators : role === "viewer" ? readers : new Set()).has(name);
}

async function setFlag(name, value) {
  if (!Object.hasOwn(flags, name) || !["on","off"].includes(value)) fail("Unknown flag or value.");
  await state.change("settings", s => { (s.flags ||= {})[name] = value === "on"; });
}

async function setPolicy(name, value) {
  const valid = name === "rate" && /^\d+$/.test(value) && +value >= 1 && +value <= 120 ||
    name === "broadcast" && ["on","off"].includes(value) ||
    name === "quiet" && (value === "off" || /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/.test(value) && value.slice(0,5) !== value.slice(-5));
  if (!valid) fail("Choose rate 1–120, quiet HH:MM-HH:MM or off, or broadcast on/off.");
  await state.change("settings", s => { (s.policy ||= {})[name] = name === "rate" ? +value : value; });
}

const lines = obj => Object.entries(obj).map(([k, v]) => k + " · " + v).join("\n");
const short = item => new Date(item.at).toISOString() + " · " + (item.action || item.type) + " · " + (item.outcome || item.direction);
async function setRole(m, value) {
  const [action, rest] = first(value);
  if (action === "me") return say(m, "Linked account");
  if (!action || action === "list") return say(m, lines((await state.read("settings")).roles || {}));
  const role = rest.split(" ").pop();
  if (action !== "set" || !["viewer","moderator","blocked","none"].includes(role)) fail("Use role set @user viewer|moderator|blocked|none.");
  const jid = target(m, rest.split(" ")[0]);
  await state.change("settings", s => {
    const roles = s.roles ||= {};
    if (role === "none") delete roles[jid];
    else roles[jid] = role;
  });
  return say(m, "Role updated.");
}

async function monitor(m, text) {
  const [op, value] = first(text);
  const key = "monitor:" + m.jid;
  if (["on","off"].includes(op)) {
    await state.change("settings", s => {
      const chats = new Set(s.monitored || []);
      if (op === "on") chats.add(m.jid);
      else chats.delete(m.jid);
      s.monitored = [...chats];
    });
    return say(m, "Chat event monitoring " + op + ". Only times, directions and event types are retained.");
  }
  const list = (await state.read("settings")).monitored || [];
  if (op === "chats") return say(m, list.join("\n"));
  if (op === "clear") {
    await state.change(key, rows => { rows.length = 0; }, []);
    return say(m, "Event history cleared.");
  }
  const data = await state.read(key, []);
  if (op === "list") return say(m, data.slice(0, Math.min(100, Math.max(1, +value || 10))).map(short).join("\n"));
  if (op === "export") return m.client.sendMessage(botIds(m.client).pn, { document: Buffer.from(JSON.stringify(data)), fileName: "events.json", mimetype: "application/json" });
  return say(m, "Monitoring " + (list.includes(m.jid) ? "enabled" : "disabled") + " · " + data.length + " events");
}

async function wrapped(m, text) {
  const stats = await require("../../database/store").fetchFromStore(m.jid);
  const key = "wrapped:" + m.jid;
  if (text === "reset") {
    await state.change(key, data => { data.base = Object.fromEntries(stats.map(row => [row.userJid, row.totalMessages])); });
    return say(m, "Started a new recap. Original chat statistics are preserved.");
  }
  const { base = {} } = await state.read(key);
  const rows = stats.map(row => [row.User?.name || row.userJid.split("@")[0], Math.max(0, row.totalMessages - (base[row.userJid] || 0))])
    .filter(row => row[1]).sort((a,b) => b[1] - a[1]);
  const total = rows.reduce((sum, row) => sum + row[1], 0);
  return say(m, ["*Chat recap*", total + " messages · " + rows.length + " active participants",
    ...rows.slice(0,10).map(([name,n], i) => (i + 1) + ". " + name + " · " + n + " (" + Math.round(n / total * 100) + "%)")].join("\n"));
}

async function broadcast(m, input) {
  const [op, text] = first(input);
  const { subscribers = [], policy } = await state.read("settings");
  if (["join","leave"].includes(op)) {
    if (!m.fromMe) fail("The account owner must approve destinations.");
    await state.change("settings", s => {
      const set = new Set(s.subscribers || []);
      if (op === "join") set.add(m.jid);
      else set.delete(m.jid);
      s.subscribers = [...set];
    });
    return say(m, "Announcement destinations updated.");
  }
  if (policy?.broadcast !== "on" || op !== "send" || !text || !subscribers.length || subscribers.length > 10)
    fail("Enable policy broadcast, use broadcast join in up to 10 consenting chats, then broadcast send <text>.");
  return proposal(m, "Publish to " + subscribers.length + " selected chats?\n" + text, async current => {
    let sent = 0;
    for (const jid of subscribers) {
      const s = await state.read("settings");
      if (!s.subscribers?.includes(jid) || s.policy?.broadcast !== "on" || s.flags?.broadcast === false) continue;
      try { await require("../../utils/send-pacer").paced(() => current.client.sendMessage(jid, { text })); sent++; } catch {}
    }
    return say(current, "Sent to " + sent + " chats.");
  });
}

function install() {
  const add = (name, usage, desc, fn) => register(name, usage, desc, "operations", fn, { self: true });
  add("role", "list|me|set @user viewer|moderator|blocked|none", "Manage limited roles", setRole);
  add("flag", "[feature on|off]", "Manage feature switches", async (m, input) => {
    if (input && input !== "list") await setFlag(...first(input));
    return say(m, lines(activeFlags(await state.read("settings"))));
  });
  add("policy", "[rate|quiet|broadcast value]", "Control command policies", async (m, input) => {
    if (input && input !== "list") await setPolicy(...first(input));
    return say(m, lines({ ...policies, ...(await state.read("settings")).policy }));
  });
  add("audit", "[count|clear]", "Inspect recent command outcomes", async (m, input) => {
    if (input === "clear") {
      await state.change("audit", rows => { rows.length = 0; }, []);
      return say(m, "Audit cleared.");
    }
    const rows = await state.read("audit", []);
    return say(m, rows.filter(r => !input || +input || r.action === input).slice(0, Math.min(100, Math.max(1,+input || 15))).map(short).join("\n"));
  });
  add("metrics", "", "Show account activity since restart", m => say(m, lines(state.metrics())));
  add("backup", "", "Export feature settings to yourself", async m => {
    const settings = await state.read("settings");
    const { policy, roles, typing, business, monitored } = settings;
    const data = { version: 1, flags: activeFlags(settings), policy, roles, typing, business, monitored };
    return m.client.sendMessage(botIds(m.client).pn, { document: Buffer.from(JSON.stringify(data, null, 2)), mimetype: "application/json", fileName: "alexa-settings.json" });
  });
  add("monitor", "on|off|status|list|export|clear|chats", "Manage event metadata for this chat", monitor);
  add("broadcast", "join|leave|send <text>", "Send an approved announcement", broadcast);
  register("wrapped", "[text|reset]", "Summarize this chat", "utility", wrapped);
  for (const action of ["disable","enable"]) add(action, "<command>", "Change command availability", async (m, raw) => {
    const key = raw.toLowerCase().replace(/^[.#]/, "");
    const name = aliases.get(key)?.command || key;
    if (!name || ["disable","enable","toggle","flag","policy","confirm"].includes(name) || !commands.some(c => commandName(c) === name)) fail("Unknown or protected command.");
    const set = new Set(String(require("../../../config").DISABLED_COMMANDS || "").split(",").filter(Boolean));
    if (action === "enable") set.delete(name);
    else set.add(name);
    await require("../../utils/config/store").set("DISABLED_COMMANDS", [...set].join(","), { persist: true });
    return say(m, name + " " + action + "d");
  });
}

module.exports = { install, activeFlags, policies, check, delegated, setFlag, setPolicy, quiet, wrapped };
