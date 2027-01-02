"use strict";

const { test, before } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

Object.assign(process.env, {
  DATABASE_URL: ":memory:", SQLITE_PATH: ":memory:", SESSION: "qr:main", AUTO_UPDATE: "false",
  MODE: "private", HANDLERS: ".", ENABLE_PRIVATE_SERVICES: "true", ENABLE_MEDIA_DOWNLOADS: "true",
});

const { ready } = require("../lib/handlers");
const context = require("../lib/utils/context");
const state = require("../lib/database/advanced");
const commands = require("../lib/handlers/advanced/commands");
const ops = require("../lib/handlers/advanced/operations");
const { permitted } = require("../lib/handlers/dispatcher");
const { scheduledMessages } = require("../lib/database/models/schedules");
const scope = (accountId, fn) => context.run({ sessionId: "local-main", accountId }, fn);

before(async () => { await ready; });

function message(jid = "123@g.us") {
  const sent = [], replies = [], modifications = [];
  const client = {
    user: { id: "123456789:1@s.whatsapp.net", lid: "919191:1@lid" },
    sendMessage: async (to, content) => { sent.push({ to, content }); },
    chatModify: async (mod, to) => { modifications.push({ mod, to }); },
    groupMetadata: async () => ({ id: jid, subject: "Sample", participants: [{ id: "123456789@s.whatsapp.net", admin: "admin" }] }),
  };
  return {
    client, jid, isGroup: jid.endsWith("@g.us"), fromMe: true, fromOwner: true,
    data: { key: { fromMe: true, id: "mid", remoteJid: jid }, message: { conversation: "hello" }, messageTimestamp: 1777777777 },
    sendReply: async text => { replies.push(text); }, sent, replies, modifications,
  };
}

async function invoke(m, text) {
  const route = commands.resolve(text, m);
  assert.ok(route.exact && !route.unavailable, text);
  const match = route.text.match(commands.patternFor(route.exact));
  assert.ok(match, route.text);
  return route.exact.function(m, match);
}

test("advanced command routes preserve exact names, legacy aliases and permissions", () => {
  assert.equal(commands.entries.size, 79);
  for (const [name, cmd] of commands.entries) {
    assert.equal(commands.resolve("." + name).exact, cmd);
    assert.equal(commands.commands.filter(c => commands.commandName(c) === name).length, 1);
  }
  for (const [name, alias] of commands.aliases) {
    const route = commands.resolve("." + name);
    assert.equal(commands.commandName(route.exact), alias.command);
  }
  assert.equal(commands.resolve(".s").text, ".sticker");
  assert.equal(commands.resolve(".sudo list").text.trim(), ".getsudo");
  assert.equal(commands.resolve(".sudo add 123456", { isGroup: false }).text, ".help sudo");
  assert.equal(commands.resolve(".quoted").exact, undefined);
  assert.equal(commands.resolve(".quoted ref").text, ".savequoted ref");
  assert.equal(commands.resolve(".quoted del ref").text, ".delquoted ref");
  assert.equal(commands.resolve(".disappearing 24h").text, ".disappear here 24h");
  assert.equal(commands.resolve("x.note").exact, undefined);
});

test("concurrent notes and quotes stay in the originating account and chat", () => scope("111", async () => {
  const m = message();
  await Promise.all(Array.from({ length: 8 }, (_, n) => invoke(m, ".note set t" + n + " hello " + n)));
  assert.equal((await state.read("notes:" + m.jid)).length, 8);
  await invoke(m, ".note get t5");
  assert.equal(m.replies.at(-1), "hello 5");
  await assert.rejects(invoke(message("789@g.us"), ".note get t5"), /not found/);
  await scope("222", () => assert.rejects(invoke(m, ".note get t5"), /not found/));
  m.quoted = m.data;
  await invoke(m, ".quoted greeting");
  await invoke(m, ".getquoted greeting");
  assert.deepEqual(m.sent.at(-1).content.forward, m.data);
  await invoke(m, ".quoted del greeting");
  await assert.rejects(invoke(m, ".getquoted greeting"), /not found/);
}));

test("reminders share the scheduler and can only be cancelled in the original chat", () => scope("333", async () => {
  const m = message();
  await invoke(m, ".remind weekly 1h review");
  const [row] = await scheduledMessages.getAllPending();
  const id = JSON.parse(row.message)._reminder;
  assert.equal(row.repeat, "weekly");
  assert.equal(row.jid, m.jid);
  await invoke(message("789@g.us"), ".cancelremind " + id);
  await invoke(m, ".reminders");
  assert.match(m.replies.at(-1), /weekly.*review/);
  await invoke(m, ".cancelremind " + id);
  assert.deepEqual(await scheduledMessages.getAllPending(), []);
  await assert.rejects(invoke(m, ".remind 0s test"), /duration/);
}));

test("WhatsApp commands validate input and send Baileys payloads", () => scope("444", async () => {
  const m = message();
  await invoke(m, ".poll Lunch? | Sandwich | Pasta");
  assert.deepEqual(m.sent[0].content.poll, { name: "Lunch?", values: ["Sandwich","Pasta"], selectableCount: 1 });
  await assert.rejects(invoke(m, ".poll Lunch? | Pasta | pasta"), /distinct/);
  await invoke(m, ".contact Sample | +12345678");
  assert.match(m.sent[1].content.contacts.contacts[0].vcard, /waid=12345678/);
  await invoke(m, ".pinchat");
  await invoke(m, ".archive");
  const before = Date.now();
  await invoke(m, ".mutechat 1h");
  assert.equal(m.modifications[0].mod.pin, true);
  assert.deepEqual(m.modifications[1].mod.lastMessages, [m.data]);
  assert.ok(m.modifications[2].mod.mute >= before + 3600000);
  await assert.rejects(invoke(m, ".privacy online none"), /Choose/);
  m.client.updateOnlinePrivacy = async value => assert.equal(value, "match_last_seen");
  await invoke(m, ".privacy online match_last_seen");
  await invoke(m, ".html <p onclick='bad()'>Welcome</p><script>bad()</script>");
  assert.match(m.sent[2].content.document.toString(), /<p>Welcome<\/p>/);
  assert.doesNotMatch(m.sent[2].content.document.toString(), /bad\(/);
}));

test("limited roles, flags, quiet hours, rate limits and backup exclusions", () => scope("555", async () => {
  const m = message();
  await invoke(m, ".role set 123456 moderator");
  await invoke(m, ".flag stickers off");
  await invoke(m, ".policy rate 1");
  const settings = await state.read("settings");
  const env = { sender: "123456@s.whatsapp.net", isGroup: true, featureSettings: settings, sock: m.client };
  assert.ok(permitted(commands.entries.get("poll"), env));
  assert.ok(!permitted(commands.entries.get("role"), env));
  assert.ok(!permitted(commands.entries.get("group"), env));
  assert.ok(!ops.check("sticker", settings, true));
  assert.ok(ops.check("poll", settings, false, env.sender));
  assert.ok(!ops.check("poll", settings, false, env.sender));
  assert.ok(ops.quiet("22:00-06:00", new Date(2026, 0, 1, 1)));
  assert.ok(!ops.quiet("22:00-06:00", new Date(2026, 0, 1, 7)));
  await state.change("settings", s => { s.secret = "private"; });
  await invoke(m, ".backup");
  assert.equal(m.sent[0].to, "123456789@s.whatsapp.net");
  assert.ok(!m.sent[0].content.document.includes("private"));
  await scope("556", async () => assert.deepEqual(await state.read("settings"), {}));
}));

test("watchers are rate limited and monitoring retains no message body", () => scope("666", async () => {
  const m = message();
  await invoke(m, ".monitor on");
  await invoke(m, ".watchers add message_contains book");
  const env = { sock: m.client, jid: m.jid, text: "private book", type: "conversation" };
  for (let i = 0; i < 2; i++) await require("../lib/handlers/advanced/events").incoming(env, await state.read("settings"));
  assert.equal(m.sent.length, 1);
  assert.match(m.sent[0].content.text, /message_contains/);
  const rows = await state.read("monitor:" + m.jid);
  assert.equal(rows.length, 2);
  assert.doesNotMatch(JSON.stringify([rows, m.sent]), /private book/);
}));

test("clearing a chat requires single-use approval from the same account and chat", () => scope("777", async () => {
  const m = message();
  await invoke(m, ".clearchat");
  const id = m.replies.at(-1).match(/confirm ([0-9a-f]{12})/)[1];
  const approve = ".confirm " + id;
  await assert.rejects(invoke(message("888@g.us"), approve), /No matching/);
  await scope("778", () => assert.rejects(invoke(m, approve), /No matching/));
  await invoke({ ...m, fromMe: false }, approve);
  assert.equal(m.modifications.length, 0);
  await invoke(m, approve);
  assert.equal(m.modifications.length, 1);
  assert.equal(m.modifications[0].mod.clear, true);
  await assert.rejects(invoke(m, approve), /No matching/);
}));

test("text stickers produce real static and animated WebP files", async () => {
  const { render } = require("../lib/handlers/advanced/media");
  for (const kind of ["ttp", "attp"]) {
    const data = await render("Hello", kind);
    assert.equal(data.toString("ascii", 8, 12), "WEBP");
    assert.equal(data.includes("ANIM"), kind === "attp");
  }
});

test("dashboard is opt-in, authenticates, hides session keys and requires confirmation", async t => {
  const m = message();
  const bot = {
    sessionId: "local-private-session", isConnected: true, sock: m.client,
    inSession: fn => scope("888", fn),
  };
  const manager = { bots: new Map([["a", bot], ["b", { ...bot, sessionId: "hatch-b" }]]) };
  const server = require("../lib/services/app").createServer(manager);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/admin";
  const token = randomBytes(32).toString("hex");
  delete process.env.ADMIN_HTTP_TOKEN;
  assert.equal((await fetch(url)).status, 404);
  process.env.ADMIN_HTTP_TOKEN = token;
  const shell = await fetch(url);
  assert.equal(shell.status, 200);
  assert.equal(shell.headers.get("cache-control"), "no-store");
  assert.ok(!(await shell.text()).includes(token));
  const post = (body, key = token) => fetch(url + "/api", {
    method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal((await post({ action: "sessions" }, "wrong")).status, 401);
  const sessions = await (await post({ action: "sessions" })).json();
  assert.equal(sessions.length, 1);
  assert.ok(!JSON.stringify(sessions).includes(bot.sessionId));
  const { id } = sessions[0];
  await bot.inSession(() => state.change("settings", s => {
    s.flags = { agent: true, ytdl: true, social: true, stickers: false };
  }));
  const summary = await (await post({ id, action: "overview" })).json();
  assert.equal(summary.commands, 226);
  assert.equal(summary.flags.stickers, false);
  for (const name of ["agent", "social", "ytdl"]) assert.ok(!(name in summary.flags));
  assert.ok(!("agent" in summary));
  assert.equal((await post({ action: "ask", value: "old action", id, confirm: true })).status, 400);
  assert.equal((await post({ id: "absent", action: "overview" })).status, 409);
  const read = await post({ action: "inspect", id, jid: m.jid });
  assert.equal((await read.json()).members.length, 1);
  const command = { id, action: "command", value: "poll Test | A | B", jid: m.jid };
  assert.equal((await post(command)).status, 400);
  assert.equal(m.sent.length, 0);
  const confirmed = await post({ ...command, confirm: true });
  assert.equal(confirmed.status, 200, await confirmed.text());
  assert.equal(m.sent[0].content.poll.name, "Test");
});

test("group presets, channels, communities and business tools use the correct socket methods", () => scope("1010", async () => {
  const m = message();
  const { preset } = require("../lib/handlers/advanced/groups");
  assert.equal((await preset(m, "recommended")).antilink, true);
  assert.equal((await preset(m, "off")).antispam, false);
  const calls = [];
  m.client.newsletterFollow = async jid => calls.push(jid);
  m.client.communityLinkGroup = async (...args) => calls.push(args);
  m.client.updateBusinessProfile = async data => calls.push(data);
  await invoke(m, ".channel follow 123@newsletter");
  await invoke(m, ".community link 123@g.us 456@g.us");
  await assert.rejects(invoke(m, ".setbiz desc Shop"), /Enable/);
  await invoke(m, ".business enable");
  await invoke(m, ".setbiz desc Shop");
  assert.deepEqual(calls, ["123@newsletter", ["456@g.us","123@g.us"], { description: "Shop" }]);
}));

test("live dispatcher separates pinchat from pin and enforces feature policy before a shortcut runs", () => scope("1111", async () => {
  const { dispatch, queue } = require("../lib/handlers/dispatcher");
  const m = message();
  m.client.readMessages = async () => {};
  const run = async text => {
    const msg = { ...m.data, message: { conversation: text }, key: { ...m.data.key, participant: "919191@lid" } };
    await dispatch({ msg, text, jid: m.jid, sock: m.client, sender: "919191@lid", isGroup: true, fromMe: true, type: "conversation" });
    await queue("1111:" + m.jid, async () => {});
  };
  await run(".pinchat");
  assert.equal(m.modifications.length, 1);
  assert.deepEqual((await state.read("audit")).map(a => a.action), ["pinchat"]);
  await ops.setFlag("stickers", "off");
  await run(".s");
  assert.match(m.sent.at(-1).content.text, /disabled/);
  assert.equal(state.metrics().denied, 1);
}));
