"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");

process.env.SQLITE_PATH = process.env.DATABASE_URL = ":memory:";
process.env.SESSION = "qr";
process.env.AUTO_UPDATE = "false";
process.env.ALLOWED_CALLS = "+12345";
process.env.REJECT_CALLS = "true";
process.env.CALL_REJECT_MESSAGE = "Busy";
delete process.env.ENABLE_PRIVATE_SERVICES;
delete process.env.ENABLE_MEDIA_DOWNLOADS;

const { isGroupAdmin } = require("../lib/utils/identity");
const { matches } = require("../lib/handlers/dispatcher");
const { sameSender } = require("../lib/connection/features/message-edit");
const { handleCall, isAllowedCaller } = require("../lib/connection/features/calls");
const { createUpdater, isNewerVersion } = require("../lib/services/updater");
const group = "123@g.us";

test("administration requires an explicit role and a matching JID domain", async () => {
  const member = { id: "555@lid", phoneNumber: "111@s.whatsapp.net" };
  const sock = { groupMetadata: async () => ({ participants: [member] }) };
  assert.equal(await isGroupAdmin(sock, group, member.id), false);
  member.admin = "admin";
  assert.equal(await isGroupAdmin(sock, group, "555@s.whatsapp.net"), false);
  assert.equal(await isGroupAdmin(sock, group, "555:3@lid"), true);
  assert.equal(await isGroupAdmin(sock, group, "111@s.whatsapp.net"), true);
  assert.equal(await isGroupAdmin(sock, group, ""), false);
});

test("edit attribution requires the same chat and group author", () => {
  const key = { remoteJid: group, participant: "111@lid" };
  assert.ok(sameSender(key, { ...key }));
  assert.ok(!sameSender(key, { ...key, remoteJid: "2@g.us" }));
  assert.ok(!sameSender(key, { remoteJid: group }));
  assert.ok(!sameSender(key, { ...key, fromMe: true }));
  assert.ok(sameSender(key, { remoteJid: group, participantAlt: "111@lid" }));
});

test("typed listeners must match both the event and the pattern", () => {
  const env = { jid: group, msg: { message: { conversation: "hello" } }, text: "hello", parsedText: "hello" };
  assert.ok(!matches({ on: "text", pattern: /other/ }, env));
  assert.ok(!matches({ on: "button", pattern: /hello/ }, env));
  assert.ok(matches({ on: "text", pattern: /hello/ }, env));
  env.msg.message = { interactiveResponseMessage: {} };
  assert.ok(matches({ on: "button" }, env));
  assert.ok(!matches({ pattern: /null/ }, { ...env, parsedText: null }));
});

test("call rejection inspects all offers and only messages after a successful rejection", async () => {
  assert.ok(isAllowedCaller("12345:1@s.whatsapp.net"));
  assert.ok(!isAllowedCaller("9123456@s.whatsapp.net"));
  const rejected = [], sent = [];
  const sock = {
    async rejectCall(id) {
      rejected.push(id);
      if (id === "fail") throw new Error("simulated failure");
    },
    async sendMessage(jid) { sent.push(jid); },
  };
  const offer = { status: "offer", from: "9123456@s.whatsapp.net" };
  await handleCall({ sock }, [
    { ...offer, id: "allowed", callerPn: "12345@s.whatsapp.net" },
    { ...offer, id: "old", offline: true },
    { ...offer, id: "fail" },
    { ...offer, id: "next" },
  ]);
  assert.deepEqual(rejected, ["fail", "next"]);
  assert.deepEqual(sent, [offer.from]);
});

test("the updater uses Alexa MD, compares prereleases and preserves plugin edits", async () => {
  assert.ok(isNewerVersion("0.0.1", "0.0.1-rc.3"));
  assert.ok(isNewerVersion("0.0.1-rc.10", "0.0.1-rc.9"));
  assert.ok(!isNewerVersion("0.0.1-rc.4", "0.0.1"));
  const remote = "origin/main";
  const git = {
    fetch: async () => {},
    log: async ([range]) => { assert.equal(range, "HEAD.." + remote); return { total: 1 }; },
    show: async ([path]) => { assert.equal(path, remote + ":package.json"); return '{"version":"7.6.0"}'; },
    status: async () => ({ modified: ["plugins/edited.js"] }),
  };
  const updater = createUpdater({ git });
  assert.equal((await updater.check()).remoteVersion, "7.6.0");
  assert.deepEqual(await updater.applyLocal(), { updated: false, dirty: ["plugins/edited.js"] });
});

test("Baileys key store saves before acknowledging, copies bytes, lists, and deletes", async t => {
  const { initializeDatabase, WhatsappSessionKey } = require("../lib/database/initialize");
  const { CustomAuthState } = require("../lib/connection/auth");
  await initializeDatabase();
  const auth = new CustomAuthState("fixture");
  await auth.loadSession({ skipBackend: true });
  auth.startFresh();
  const lib = await require("../lib/utils/helpers").loadBaileys();
  const store = auth.getBaileysKeysInterface();
  const { buildSocketOptions } = require("../lib/connection/socket-options");
  const options = buildSocketOptions({
    sessionId: auth.sessionId, authState: auth, groupCache: new Map(),
    messageCache: new Map(), inSession: fn => fn(),
  });
  const socket = lib.makeWASocket({ ...options, autoConnect: false });
  t.after(() => socket.destroy());
  assert.equal(socket.status, "idle");
  const input = Buffer.from([1, 2, 3]);
  await store.set({ session: { test: input } });
  const where = { sessionId: "fixture", keyName: "session-test" };
  assert.ok(await WhatsappSessionKey.findOne({ where }));
  input.fill(0);
  const record = await store.get("session", ["test"]);
  assert.deepEqual([...record.test], [1, 2, 3]);
  record.test.fill(0);
  const entries = await Array.fromAsync(store.list("session"));
  assert.deepEqual(entries, [["test", Buffer.from([1, 2, 3])]]);
  await store.set({ session: { test: null } });
  assert.equal(await WhatsappSessionKey.findOne({ where }), null);
});

test("socket replacement prevents stale events reaching the active session", () => {
  const { WhatsAppBot } = require("../lib/connection/bot");
  const old = { ev: new EventEmitter() };
  const bot = { sock: old, inSession: fn => fn() };
  let calls = 0;
  WhatsAppBot.prototype._on.call(bot, "creds.update", () => calls++);
  old.ev.emit("creds.update");
  bot.sock = { ev: new EventEmitter() };
  old.ev.emit("creds.update");
  assert.equal(calls, 1);
});

test("simultaneous account writes reload independently from SQLite", async () => {
  const { CustomAuthState } = require("../lib/connection/auth");
  const { initializeDatabase } = require("../lib/database/initialize");
  await initializeDatabase();
  const states = ["first", "second"].map(id => new CustomAuthState(id));
  for (const state of states) {
    await state.loadSession({ skipBackend: true });
    state.startFresh();
    await state.saveCredentials({ fixture: state.sessionId });
  }
  await Promise.all(states.map(state => state.getBaileysKeysInterface().set({
    session: { shared: Buffer.from(state.sessionId) },
  })));
  for (const state of states) {
    state.sessionData.creds = {};
    state.sessionData.keys = {};
    await state.loadSession({ skipBackend: true, retryDelays: [] });
    const saved = await state.getBaileysKeysInterface().get("session", ["shared"]);
    assert.equal(saved.shared.toString(), state.sessionId);
    assert.equal(state.creds.fixture, state.sessionId);
  }
});
