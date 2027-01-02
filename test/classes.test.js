"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
process.env.SQLITE_PATH = process.env.DATABASE_URL = ":memory:";
process.env.SESSION = "qr";
process.env.AUTO_UPDATE = "false";
process.env.ENABLE_PRIVATE_SERVICES = "false";
process.env.ENABLE_MEDIA_DOWNLOADS = "false";

const sdk = require("../lib/classes");
const { isBot } = require("../core/identity");
const { normalize, extractText } = require("../core/pipeline/normalize");
const { matches, runCommand } = require("../core/pipeline/dispatcher");
const { Module, commands, commandName } = require("../core/plugins/registry");

const socket = () => ({ user: { id: "123:4@s.whatsapp.net", lid: "999:1@lid" } });
function envelope(message, sock = socket()) {
  const key = { id: "abc", remoteJid: "12345@g.us", participant: "456@lid", fromMe: false };
  return normalize({ messages: [{ key, message }] }, sock);
}

test("Baileys loads and generates a text message offline", async () => {
  const { bindings, ready } = require("../core/session/baileys");
  await ready;
  assert.equal(typeof bindings.makeWASocket, "function");
  const b = await require("../core/helpers").loadBaileys();
  assert.equal(b.initAuthCreds().registered, false);
  const content = await b.generateWAMessageContent({ text: "hello" }, {});
  assert.equal(content.extendedTextMessage.text, "hello");
});

test("legacy imports and plugin storage stay scoped to the socket", () => {
  assert.equal(require("../core/constructors/message"), sdk.Message);
  assert.equal(require("../core/constructors"), sdk);
  const sock = socket();
  const base = new sdk.Base(sock);
  base.storage("one").set("value", 7);
  assert.equal(new sdk.Message(sock).storage("one").get("value"), 7);
  assert.equal(base.storage("two").size, 0);
  assert.equal(new sdk.Base(socket()).storage("one").size, 0);
  assert.throws(() => base.storage(" "), TypeError);
});

test("linked devices match exact account and domain", () => {
  const sock = socket();
  for (const id of ["999@lid", "999:8@lid", "123@s.whatsapp.net"]) assert.ok(isBot(id, sock));
  for (const id of ["1999@lid", "123@lid", "999@g.us", ""]) assert.ok(!isBot(id, sock));
  assert.ok(isBot("123@s.whatsapp.net", { user: { id: sock.user.id } }));
});

test("interactive replies check the originating account and ignore broken JSON", () => {
  const response = { contextInfo: { participant: "123:5@s.whatsapp.net" },
    nativeFlowResponseMessage: { paramsJson: '{"id":".ping"}' } };
  const env = envelope({ interactiveResponseMessage: response });
  assert.equal(extractText(env).text, ".ping");
  assert.ok(new sdk.Message(env.sock, env.msg).isOwnResponse);
  response.nativeFlowResponseMessage.paramsJson = "{";
  assert.equal(extractText(env).text, null);
  assert.equal(new sdk.Message(env.sock, env.msg).list, null);
});

test("quoted media preserves the original context and both downloads are paused", async () => {
  const contextInfo = Object.freeze({ stanzaId: "quoted", participant: "999:4@lid",
    quotedMessage: { stickerMessage: { isAnimated: true } }, mentionedJid: ["456@lid"] });
  const { sock, msg } = envelope({ imageMessage: { caption: "hello", contextInfo } });
  const image = new sdk.Image(sock, msg);
  assert.equal(image.text, "hello");
  assert.equal(image.quotedMessage.animated, true);
  assert.equal(image.quoted.key.fromMe, true);
  assert.deepEqual(image.mentions, ["456@lid"]);
  for (const item of [image, image.quotedMessage]) {
    await assert.rejects(item.download(), { code: "FEATURE_DISABLED" });
  }
});

test("read, typing, reaction and delete use the correct chat and message key", async () => {
  const { sock, msg, jid } = envelope({ conversation: "test" });
  const calls = [];
  sock.readMessages = sock.sendPresenceUpdate = sock.sendMessage = async (...args) => calls.push(args);
  const m = new sdk.Message(sock, msg);
  await m.sendRead();
  await m.sendTyping();
  await m.stopTyping();
  await m.react("👍");
  await m.delete();
  assert.deepEqual(calls, [[[msg.key]], ["composing", jid], ["paused", jid],
    [jid, { react: { text: "👍", key: msg.key } }], [jid, { delete: msg.key }]]);
});

test("media event handlers receive the correct class and honor patterns", async () => {
  for (const event of ["video", "image", "photo", "audio", "document", "sticker", "album"]) {
    const Type = sdk.mediaClass(event);
    const env = envelope({ [Type.field]: { caption: "caption" } });
    let received;
    const cmd = Module({ on: event, fromMe: false }, m => { received = m; });
    assert.equal(cmd.on, event);
    assert.ok(matches(cmd, env));
    assert.ok(!matches(cmd, env, /^other$/));
    assert.ok(!matches(cmd, envelope({ conversation: "hi" })));
    await runCommand(cmd, env, []);
    assert.ok(received instanceof Type);
    assert.equal(received.sender, "456@lid");
  }
});

test("paused private services keep an inert announcement feed", async () => {
  for (const [name, fn] of Object.entries(require("../core/private"))) {
    if (name === "createAnnouncementFeed") {
      const feed = fn({});
      feed.refresh();
      feed.close();
    } else await assert.rejects(fn(), { code: "FEATURE_DISABLED" });
  }
});

test("explicit off switches keep ordinary commands and skip paused commands", async () => {
  await require("../core/plugins/loader").loadAll();
  const names = commands.map(c => commandName(c));
  assert.ok(names.includes("callreject"));
  if (!require("../core/features").callMedia) {
    assert.ok(names.includes("call") && names.includes("voicemail"));
    assert.equal(await require("../core/calls/media").available(), false);
  }
  for (const name of ["ping", "stickcmd", "menu"]) assert.ok(names.includes(name), name);
  for (const name of ["services", "speak", "tts", "vv", "setimage", "pp", "gpp", "ytmp3", "find"]) {
    assert.ok(!names.includes(name), name);
  }
});

test("remote media stops before I/O and local replies still work", async t => {
  const { sock, msg, jid } = envelope({ conversation: "hello" });
  const fetch = t.mock.method(global, "fetch", () => assert.fail("unexpected network request"));
  const send = t.mock.fn();
  sock.sendMessage = send;
  const m = new sdk.Message(sock, msg);
  const url = "https://example.invalid/media.png";
  for (const task of [() => m.getThumb(url), () => m.send({ url }, "image"),
    () => require("../core/net").getBuffer(url)]) {
    await assert.rejects(task(), { code: "FEATURE_DISABLED" });
  }
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(send.mock.callCount(), 0);
  await m.reply("ok");
  assert.deepEqual(send.mock.calls[0].arguments, [jid, { text: "ok" }, { quoted: msg }]);
});

test("video notes and captioned documents reach their typed handlers", () => {
  const note = envelope({ ptvMessage: { seconds: 5 } });
  assert.ok(matches({ on: "video" }, note));
  assert.equal(new sdk.Video(note.sock, note.msg).duration, 5);
  const documentMessage = { fileName: "notes.pdf", caption: "notes" };
  const doc = envelope({ documentWithCaptionMessage: { message: { documentMessage } } });
  assert.ok(matches({ on: "document" }, doc));
  assert.equal(new sdk.Document(doc.sock, doc.msg).fileName, "notes.pdf");
  assert.equal(extractText(doc).text, "notes");
});

test("direct YouTube download helpers also honor the pause", async () => {
  await assert.rejects(require("../plugins/utils/yt-engine").download("fixture"), { code: "FEATURE_DISABLED" });
  const yt = require("../plugins/utils/yt");
  for (const method of ["downloadAudio", "downloadVideo", "downloadFromAPI"]) {
    await assert.rejects(yt[method]("fixture"), { code: "FEATURE_DISABLED" });
  }
});
