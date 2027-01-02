"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");

process.env.SQLITE_PATH = process.env.DATABASE_URL = ":memory:";
process.env.SESSION = "qr";
process.env.AUTO_UPDATE = "false";
process.env.ENABLE_PRIVATE_SERVICES = "false";
process.env.ENABLE_MEDIA_DOWNLOADS = "false";

const sdk = require("../lib/classes");
const { Baileys, Base, Message, GroupUpdate, ReplyMessage } = sdk;
const jid = "100@g.us";
const key = { id: "fixture", remoteJid: jid };
const viewer = "111@s.whatsapp.net";
const disabled = { code: "FEATURE_DISABLED" };

test("the SDK covers every callable property on an offline Baileys socket exactly once", async t => {
  const lib = await require("../lib/utils/helpers").loadBaileys();
  const socket = lib.makeWASocket({
    autoConnect: false,
    auth: { creds: lib.initAuthCreds(), keys: { get: async () => ({}), set: async () => {} } },
  });
  t.after(() => socket.destroy());
  const api = Baileys.for(socket);
  assert.equal(api.connection.status, "idle");
  assert.equal(api.connection.getStatus(), "idle");
  const methods = [];
  for (const [key, load] of Object.entries(Baileys.services)) {
    const Type = load();
    assert.equal(Type, sdk[Type.name]);
    assert.ok(api[key] instanceof Type);
    methods.push(...(Type.socketMethods || []));
  }
  const expected = Object.keys(socket).filter(name => typeof socket[name] === "function");
  assert.deepEqual(methods.sort(), expected.sort());
  const library = await api.library();
  assert.deepEqual(Object.keys(library).sort(), Object.keys(lib).sort());
  assert.equal(library.proto, lib.proto);
  assert.equal(library, await api.library());
  const content = await library.generateWAMessageContent({ text: "ok" }, {});
  assert.equal(content.extendedTextMessage.text, "ok");
});

test("forwarders retain method receiver, arguments and return identity, except paused downloads", async () => {
  const socket = {};
  const api = Baileys.for(socket);
  for (const [service, load] of Object.entries(Baileys.services)) {
    for (const method of load().socketMethods || []) {
      const args = [{ id: method }, {}, 4];
      const result = {};
      socket[method] = function (...received) {
        assert.equal(this, socket);
        assert.deepEqual(received, args);
        return result;
      };
      if (method.startsWith("download")) {
        await assert.rejects(api[service][method](...args), disabled);
      } else {
        assert.equal(api[service][method](...args), result, method);
      }
    }
  }
});

test("service objects are lazy, shared within one socket, and isolated across accounts", () => {
  const socket = { user: { id: viewer }, groupMetadata: id => id };
  const message = new Message(socket, { key, message: { conversation: "hello" } });
  const api = message.api;
  assert.equal(Object.hasOwn(api, "group"), false);
  assert.equal(api.group.groupMetadata(jid), jid);
  assert.equal(Object.hasOwn(api, "group"), true);
  assert.equal(Object.hasOwn(api, "chat"), false);
  assert.equal(api.group, new GroupUpdate(socket).api.group);
  assert.equal(api, new ReplyMessage(socket).api);
  assert.equal(api, new Base(socket).api);
  assert.notEqual(api.group, Baileys.for({}).group);
  assert.deepEqual(Object.keys(api), []);
  socket.groupMetadata = () => "updated";
  assert.equal(api.group.groupMetadata(jid), "updated");
  socket.user = { id: "222@lid" };
  assert.equal(api.connection.user.id, "222@lid");
});

test("chat actions and scheduled sends use the original argument order", () => {
  const api = Baileys.for({ chatModify: (...args) => args, sendMessage: (...args) => args });
  const history = [{ key, messageTimestamp: 12 }];
  assert.deepEqual(api.chat.pin(jid), [{ pin: true }, jid]);
  assert.deepEqual(api.chat.archive(jid, history, false), [{ archive: false, lastMessages: history }, jid]);
  assert.deepEqual(api.chat.markRead(jid, history), [{ markRead: true, lastMessages: history }, jid]);
  assert.deepEqual(api.chat.mute(jid, null), [{ mute: null }, jid]);
  const content = { text: "hello" };
  assert.deepEqual(api.messaging.schedule(jid, content, 2000000000), [jid, content, { scheduledTimestamp: 2000000000 }]);
  assert.deepEqual(api.messaging.keep(jid, key, false), [jid, { unkeep: key }]);
});

test("poll, event, contact, reaction, location and status payloads", async () => {
  const api = Baileys.for({ sendMessage: (...args) => args });
  const poll = { name: "When?", values: ["Morning", "Evening"], selectableCount: 1 };
  const event = { name: "Lunch", startDate: new Date() };
  assert.deepEqual(api.poll.create(jid, poll)[1], { poll });
  assert.deepEqual(api.poll.vote(key, ["Morning"])[1], { pollVote: { key, selectedOptions: ["Morning"] } });
  assert.deepEqual(api.poll.addOption(key, "Noon")[1], { addPollOption: { key, optionName: "Noon" } });
  const lib = await api.library();
  const message = await lib.generateWAMessageContent({ poll }, {});
  assert.deepEqual((await api.poll.results({ message })).map(v => v.name), poll.values);
  assert.deepEqual(api.event.create(jid, event)[1], { event });
  assert.equal(api.event.respond(key, "going")[1].eventResponse.response, "going");
  assert.ok(Array.isArray(await api.event.responses({ eventResponses: [] })));
  assert.equal(api.contact.send(jid, [], "Test")[1].contacts.displayName, "Test");
  assert.deepEqual(api.reaction.remove(key), [jid, { react: { key, text: "" } }]);
  assert.deepEqual(api.location.send(jid, 0, 0)[1].location, { degreesLatitude: 0, degreesLongitude: 0 });
  assert.throws(() => api.location.send(jid, 91, 0), RangeError);
  assert.throws(() => api.status.post({}, []), TypeError);
  assert.throws(() => api.status.group(viewer, {}), TypeError);
  assert.deepEqual(api.status.post({ text: "hi" }, [viewer, viewer]), [
    "status@broadcast", { text: "hi" }, { broadcast: true, statusJidList: [viewer] },
  ]);
  assert.equal(api.status.group(jid, { text: "ok" })[2].groupStatus, true);
});

test("listeners are explicit and removable, including after a failed presence subscription", async () => {
  const ev = new EventEmitter();
  const socket = { ev, presenceSubscribe: async () => {} };
  const api = Baileys.for(socket);
  const events = [];
  const listener = data => events.push(data);
  api.events.once("call", listener);
  const stop = api.call.onUpdate(listener);
  ev.emit("call", 1);
  ev.emit("call", 2);
  stop();
  const off = await api.presence.watch(jid, listener);
  ev.emit("presence.update", { id: viewer, presences: 3 });
  ev.emit("presence.update", { id: jid, presences: 4 });
  off();
  assert.deepEqual(events, [1, 1, 2, 4]);
  socket.presenceSubscribe = () => { throw new Error("offline"); };
  await assert.rejects(api.presence.watch(jid, listener), /offline/);
  assert.deepEqual(ev.eventNames(), []);
});

test("SDK rejects paused remote downloads before calling Baileys", async () => {
  const api = Baileys.for({});
  const lib = await api.library();
  const image = { url: new URL("https://example.invalid/image") };
  for (const task of [
    () => lib.getStream(image),
    () => lib.downloadMediaMessage({}),
    () => lib.generateWAMessageContent({ image }, {}),
    () => api.messaging.sendMessage(jid, { interactive: { header: { image } } }),
    () => api.status.post({ image }, [viewer]),
    () => api.profile.updateProfilePicture(viewer, image),
    () => api.business.productCreate({ images: [image] }),
    () => api.mediaTransfer.downloadMediaMessage({}),
  ]) await assert.rejects(task(), disabled);
});
