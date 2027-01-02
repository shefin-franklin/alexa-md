"use strict";

const { test, before } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

Object.assign(process.env, {
  DATABASE_URL: ":memory:", SQLITE_PATH: ":memory:", SESSION: "qr:main",
  MODE: "private", HANDLERS: ".", AUTO_UPDATE: "false", LANGUAGE: "english",
});
delete process.env.ENABLE_PRIVATE_SERVICES;
delete process.env.ENABLE_MEDIA_DOWNLOADS;

const { commands, commandName } = require("../lib/handlers/registry");
const { callMedia } = require("../lib/utils/features");
const context = require("../lib/utils/context");
const { stickcmd } = require("../lib/database/models/schedules");

before(async () => require("../lib/handlers/loader").loadAll());

test("reference startup registers the supported plugins and events", () => {
  const reference = `
    add adminaccess afk age alias alive allvar antibot antidelete antidemote antifake antilink
    antipromote antispam antistatus antiword automute autostatus autounmute autovv avmix bass
    black block call callreject cancel circle clear cntd common compress delete delfilter delsudo
    delvar demote diff disablegroup disappear doc edit enablegroup fancy filter flip forward games
    gdesc getjids getmute getstick getsudo getvar gif glock gname goodbye gpp gstatus gunlock
    hatch img inactive info install interp invite jid join kick language leave list log mem
    mention menu mode mp3 mp4 msgs mute pdf pdm photo ping platform plugin pp promote pupdate
    quoted react reboot reload remove requests resetwarn resize restart retry revoke rmwarn rotate
    schedule send services setalive setenv setimage setinfo setname setowner setsudo settings
    setvar setwarnlimit slow sped spoiler square stickcmd sticker stickeraudio tag take testalive
    testfilter testgoodbye testwelcome toggle trim unblock unmute unstick update upload uptime url
    users vmix voicemail vv warn welcome zap
  `.trim().split(/\s+/);
  const names = commands.filter(cmd => cmd.pattern).map(commandName);
  for (const name of reference) assert.ok(names.includes(name), "missing command " + name);
  assert.equal(names.length, 226);
  for (const [event, count] of Object.entries({ text: 5, message: 3, "group-update": 1 })) {
    assert.equal(commands.filter(cmd => cmd.on === event).length, count, event);
  }
});

test("removed commands and shortcuts cannot fall through to other plugins", () => {
  const { resolve } = require("../lib/handlers/advanced/commands");
  const removed = `
    ai chatbot speak tts find removebg agent agentconfig agenttasks agentmemory agentwatchers
    agentguard agentpersona agentkb ask autodl fb ig insta story tiktok tt pinterest play song
    spotify video yta ytlogin ytlogout yts ytv yt ytmp3 ytmp4 ytdl
  `.trim().split(/\s+/);
  for (const name of removed) {
    for (const suffix of ["", " example"]) {
      const input = "." + name + suffix;
      const route = resolve(input);
      assert.equal(route.exact, undefined, input);
      assert.equal(route.text, input);
      assert.ok(!commands.some(cmd => cmd.pattern?.test(input)), input);
    }
  }
  assert.ok(commands.find(c => commandName(c) === "age").pattern.test(".age 01-01-2000"));
});

async function run(name, text, message = {}) {
  const cmd = commands.find(c => commandName(c) === name);
  const match = cmd.pattern.exec(text);
  assert.ok(match, name);
  assert.equal(cmd.fromMe, true);
  let result;
  await cmd.function({ sendReply: value => { result = value; }, ...message }, match);
  return result;
}

test("links work without live call media and malformed link commands never dial", async () => {
  const types = [];
  const client = { createCallLink: async type => { types.push(type); return "fixture"; } };
  assert.equal(await run("call", ".call link audio", { client }), "https://call.whatsapp.com/voice/fixture");
  assert.equal(await run("call", ".call link video", { client }), "https://call.whatsapp.com/video/fixture");
  assert.match(await run("call", ".call link bad", { client }), /Use .call link/);
  assert.deepEqual(types, ["audio", "video"]);
  assert.match(await run("call", ".call help"), /call link/);
  if (!callMedia) {
    for (const [name, text] of [["call", ".call 12345678"], ["voicemail", ".voicemail on"]]) {
      assert.match(await run(name, text), /optional call engine/);
    }
  }
});

test("sticker command bindings survive binary IDs, replacement, account changes, and removal", async () => {
  const hash = Buffer.alloc(32, 255);
  hash[1] = 0;
  const message = {
    quoted: { message: { stickerMessage: { fileSha256: hash } } },
    reply_message: { sticker: true },
    client: { sendMessage: async () => {} },
  };
  const account = { accountId: "one" };
  const trigger = async fileSha256 => {
    const env = { stickerPending: true, msg: { message: { stickerMessage: { fileSha256 } } } };
    await require("../lib/middleware/sticker-cmd")(env, async () => {});
    return env.text;
  };
  await context.run(account, async () => {
    await run("stickcmd", ".stickcmd .ping", message);
    assert.equal(await trigger(new Uint8Array(hash)), ".ping");
    assert.match((await stickcmd.get())[0].file, /^sha256:/);
    assert.equal(await trigger(), undefined);
    await run("stickcmd", ".stickcmd .menu", message);
    assert.equal(await trigger(hash), ".menu");
    assert.equal(await context.run({ accountId: "two" }, () => trigger(hash)), undefined);
    await run("unstick", ".unstick", message);
    assert.equal(await trigger(hash), undefined);
    const legacy = Buffer.alloc(32, 65);
    await stickcmd.set(".ping", legacy.toString());
    assert.equal(await trigger(legacy), ".ping");
    await stickcmd.delete(legacy);
    assert.equal(await trigger(legacy), undefined);
  });
});

test("the optional engine installer rejects unexpected files before writing", async t => {
  const { install } = require("../scripts/install-call-media");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "alexa-engine-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await assert.rejects(install(dir, async (_, length) => Buffer.alloc(length)), /Unexpected download/);
  assert.deepEqual(await fs.readdir(dir), []);
  const local = path.join(dir, "voicecall.rgnk");
  await fs.writeFile(local, "local build");
  await assert.rejects(install(dir, () => assert.fail("unexpected request")), /Unexpected local/);
  assert.equal(await fs.readFile(local, "utf8"), "local build");
});

test("the restored sticker command converts a local image into a WebP reply", async t => {
  const Jimp = require("jimp");
  const file = require("../lib/utils/helpers").uniqueTempPath("fixture.png");
  t.after(() => fs.rm(file, { force: true }));
  await new Jimp(80, 50, 0x2c7081ff).writeAsync(file);
  let sent;
  await run("sticker", ".sticker", {
    reply_message: { image: true, download: async () => file },
    sendMessage: (buffer, type) => { sent = { buffer, type }; },
  });
  assert.equal(sent.type, "sticker");
  assert.equal(sent.buffer.toString("ascii", 8, 12), "WEBP");
});

test("call and voicemail help describe the local greeting in every bundled language", async () => {
  const directory = path.join(__dirname, "../languages");
  const languages = require("../languages").availableLanguages();
  assert.deepEqual(languages, (await fs.readdir(directory)).filter(f => f.endsWith(".json")).map(f => f.slice(0, -5)).sort());
  assert.ok(languages.includes("english"));
  for (const language of languages) {
    const filename = language + ".json";
    const { STRINGS } = JSON.parse(await fs.readFile(path.join(directory, filename), "utf8"));
    const { USAGE, HELP, VOICEMAIL_USAGE, VOICEMAIL_HELP } = STRINGS.call;
    assert.doesNotMatch([USAGE, HELP, VOICEMAIL_USAGE, VOICEMAIL_HELP].join("\n"), /gemini|\bai\b|voicemail note|call voice\b/i, filename);
    assert.equal(VOICEMAIL_HELP.match(/\{\}/g)?.length, 5, filename);
    assert.ok(!STRINGS.chatbot && !STRINGS.youtube && !STRINGS.autodl && !STRINGS.social);
  }
  assert.match(await run("voicemail", ".voicemail"), /beep/i);
  assert.doesNotMatch(await run("voicemail", ".voicemail"), /\{\}|undefined/);
});
