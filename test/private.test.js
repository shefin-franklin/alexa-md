// Alexa MD service contracts. All network responses are synthetic.
"use strict";

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const axios = require("axios");
const services = require("../core/private");

beforeEach(t => {
  const env = process.env;
  process.env = { ...env };
  for (const key of Object.keys(env)) {
    if (/^(SESSION_IMPORT_|ANNOUNCEMENT_|INSTAGRAM_PREVIEWS|TIKTOK_RESOLVER|MEDIA_API_|SPEECH_|GEMINI_|ACR_)/.test(key)) delete process.env[key];
  }
  t.after(() => { process.env = env; });
});

test("session import is opt-in, isolated from media requests and accepts both file encodings", async t => {
  process.env.MEDIA_API_URL = "https://media.example.test/api";
  process.env.MEDIA_API_TOKEN = "media-test";
  const request = t.mock.method(axios, "request", async opts => {
    assert.equal(opts.url, "https://login.example.test/import");
    assert.equal(opts.maxRedirects, 0);
    assert.equal(opts.headers.Authorization, "Bearer session-test");
    assert.deepEqual(opts.data, { sessionId: "fixture" });
    return { data: { "creds.json": '{"registered":true}', "session-1.json": { a: 1 }, ignored: true } };
  });
  await assert.rejects(services.fetchInitialSession("fixture"), /SESSION_IMPORT_URL/);
  process.env.SESSION_IMPORT_URL = "http://login.example.test";
  await assert.rejects(services.fetchInitialSession("fixture"), /HTTPS/);
  assert.equal(request.mock.callCount(), 0);
  process.env.SESSION_IMPORT_URL = "https://login.example.test/import";
  process.env.SESSION_IMPORT_TOKEN = "session-test";
  const files = await services.fetchInitialSession("fixture");
  assert.deepEqual(Object.keys(files), ["creds.json", "session-1.json"]);
  assert.equal(files["session-1.json"].a, 1);
  request.mock.mockImplementation(async () => ({ data: { "creds.json": "bad" } }));
  await assert.rejects(services.fetchInitialSession("fixture"), /Invalid session/);
  request.mock.mockImplementation(async () => ({ data: { "creds.json": {} } }));
  await assert.rejects(services.fetchInitialSession("fixture"), /Invalid session/);
  request.mock.mockImplementation(async () => { throw new Error("sensitive request body"); });
  await assert.rejects(services.fetchInitialSession("fixture"), { message: "Service request failed" });
});

test("announcement stream starts on demand, refreshes, and stops permanently", async t => {
  let count = 0;
  const messages = [], errors = [], requests = [];
  t.mock.method(global, "fetch", async (url, init) => {
    requests.push({ url: new URL(url), signal: init.signal });
    const stream = new ReadableStream({ start(controller) {
      controller.enqueue(Buffer.from('data: {"text":"hello","id":"n1"}\n\ndata: {}\n\n'));
      init.signal.addEventListener("abort", () => controller.close());
    } });
    return new Response(stream, { headers: { "content-type": "text/event-stream" } });
  });
  const feed = services.createAnnouncementFeed({
    version: "test", getSessionCount: () => count,
    onAnnouncement: (...args) => messages.push(args), onError: e => errors.push(e),
  });
  t.after(() => feed.close());
  process.env.ANNOUNCEMENT_URL = "https://news.example.test/stream";
  feed.refresh();
  assert.equal(requests.length, 0);
  count = 1;
  feed.refresh();
  feed.refresh();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(messages, [["hello", "n1"]]);
  assert.equal(errors.length, 1);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url.searchParams.get("sessions"), "1");
  count = 2;
  feed.refresh();
  assert.equal(requests[0].signal.aborted, true);
  count = 0;
  feed.refresh();
  assert.equal(requests[1].signal.aborted, true);
  feed.close();
  count = 1;
  feed.refresh();
  assert.equal(requests.length, 2);
});

test("Gemini Live waits for setup, passes PCM and transcripts, and handles shutdown", async t => {
  const original = global.WebSocket;
  let socket;
  global.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    sent = [];
    constructor() { socket = this; }
    send(data) { this.sent.push(JSON.parse(data)); }
    close() { this.readyState = 3; }
    receive(msg) { this.onmessage({ data: Buffer.from(JSON.stringify(msg)) }); }
  };
  t.after(() => { global.WebSocket = original; });
  await assert.rejects(services.geminiLive({}), /GEMINI_API_KEY/);
  const events = [];
  const handlers = Object.fromEntries(["heard", "said", "audio", "tool", "generated", "turn", "interrupted", "close"]
    .map(name => [name, (...args) => events.push([name, ...args])]));
  const options = { apiKey: "fixture", instruction: "Hello", tools: [{ name: "end_call" }] };
  const opening = services.geminiLive(options, handlers);
  socket.onopen();
  assert.equal(socket.sent[0].setup.systemInstruction.parts[0].text, "Hello");
  socket.receive({ setupComplete: {} });
  const session = await opening;
  const pcm = Buffer.from([5, 8]);
  session.sendText("test");
  session.sendAudio(pcm);
  assert.deepEqual(socket.sent[1].realtimeInput, { text: "test" });
  assert.equal(socket.sent[2].realtimeInput.audio.mimeType, "audio/pcm;rate=16000");
  socket.receive({ serverContent: {
    inputTranscription: { text: "in" }, outputTranscription: { text: "out" },
    modelTurn: { parts: [{ inlineData: { mimeType: "audio/pcm;rate=24000", data: pcm.toString("base64") } }] },
    generationComplete: true, turnComplete: true,
  } });
  socket.receive({ serverContent: { interrupted: true } });
  socket.receive({ toolCall: { functionCalls: [{ name: "end_call", args: { urgent: false }, id: "t1" }] } });
  assert.deepEqual(events, [["heard","in"], ["said","out"], ["audio", pcm], ["generated"], ["turn"],
    ["interrupted"], ["tool","end_call",{ urgent: false }]]);
  assert.equal(socket.sent[3].toolResponse.functionResponses[0].id, "t1");
  socket.onclose({ code: 1000 });
  session.close();
  assert.equal(events.at(-1)[0], "close");
  const failure = services.geminiLive(options);
  socket.onerror();
  await assert.rejects(failure, /connection failed/);
});

test("speech works with the existing tag parser and escapes markup for named voices", async t => {
  const { parseTags } = require("../plugins/utils/tts");
  const requests = [];
  t.mock.method(axios, "request", async opts => {
    requests.push(opts);
    return { data: opts.url.endsWith("voices/list")
      ? [{ Locale: "ml-IN", ShortName: "ml-IN-SobhanaNeural", Gender: "Female" }] : Buffer.from("audio") };
  });
  await assert.rejects(services.tts(" "), e => e.badInput);
  const basic = await services.listVoices();
  assert.ok(basic.some(v => v.locale === "ml-IN"));
  assert.equal((await services.aiTTS("നമസ്കാരം")).toString(), "audio");
  assert.equal(new URL(requests[0].url).searchParams.get("tl"), "ml");
  process.env.SPEECH_REGION = "eastus";
  process.env.SPEECH_KEY = "fixture";
  const options = parseTags("{sobhana} {1.5} A&B", await services.listVoices(), "en");
  await services.tts(options.text, options);
  assert.match(requests.at(-1).data, /ml-IN-SobhanaNeural.*1.5.*A&amp;B/);
});

test("WebP conversion produces a decodable H.264 video with even dimensions", async t => {
  const dir = mkdtempSync(join(tmpdir(), "alexa-sticker-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, "input.webp");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=blue:s=32x32", "-frames:v", "1", input]);
  const video = await services.webpToMp4(input, { framerate: 10 });
  const { streams: [stream] } = JSON.parse(execFileSync("ffprobe",
    ["-v", "error", "-of", "json", "-show_streams", "-i", "pipe:0"], { input: video }));
  assert.equal(stream.codec_name, "h264");
  assert.equal(stream.width, 32);
  assert.equal(stream.r_frame_rate, "10/1");
});

test("ACRCloud returns the first match or null for a no-match reply", async t => {
  await assert.rejects(services.identifyMusic(Buffer.alloc(2)), /credentials/);
  process.env.ACR_ACCESS_KEY = "fixture";
  process.env.ACR_ACCESS_SECRET = "fixture";
  const api = t.mock.method(require("acrcloud").prototype, "identify", async () =>
    ({ status: { code: 0 }, metadata: { music: [{ title: "fixture" }] } }));
  assert.equal((await services.identifyMusic(Buffer.alloc(2))).title, "fixture");
  api.mock.mockImplementation(async () => ({ status: { code: 1001 } }));
  assert.equal(await services.identifyMusic(Buffer.alloc(2)), null);
});

test("public metadata adapters return plugin-compatible fields and limit fetch destinations", async t => {
  const request = t.mock.method(axios, "request", async ({url}) => {
    const host = new URL(url).hostname;
    const cdn = host.includes("instagram") ? "cdninstagram.com" : host.includes("tiktok") ? "tiktokcdn.com"
      : host.includes("pinterest") ? "pinimg.com" : "fbcdn.net";
    const details = host.includes("spotify") ? "Test artist · Fixture" : "12 Followers, 2 Following, 1 Posts";
    return { data: `<meta property="og:title" content="Test">
      <meta property="og:description" content="${details}">
      <meta property="og:audio" content="https://${cdn}/audio">
      <meta property="og:video" content="https://${cdn}/video">
      <meta property="og:image" content="https://${cdn}/image">` };
  });
  await assert.rejects(services.instagram("https://evilinstagram.com/post"), /Unsupported/);
  assert.equal(request.mock.callCount(), 0);
  const ig = "https://instagram.com/p/example";
  assert.deepEqual(await services.instagram(ig), ["https://cdninstagram.com/video"]);
  assert.equal((await services.instagramStory("user")).length, 1);
  assert.equal((await services.igStalk("user")).followers, "12");
  assert.equal((await services.instagramAudio(ig)).url, "https://cdninstagram.com/audio");
  assert.equal((await services.facebook("https://facebook.com/video")).url, "https://fbcdn.net/video");
  assert.equal((await services.tiktok("https://www.tiktok.com/video")).url, "https://tiktokcdn.com/video");
  assert.equal((await services.spotifyTrack("https://open.spotify.com/track/abc")).artist, "Test artist");
  assert.equal((await services.pinterestDl("https://pinterest.com/pin/1")).result, "https://pinimg.com/video");
  t.mock.method(require("../plugins/utils/gis"), "gis", async () => ["https://i.pinimg.com/a.jpg", "https://bad.test"]);
  assert.deepEqual(await services.pinterestSearch("flowers"), { status: true, result: ["https://i.pinimg.com/a.jpg"] });
});

test("custom media API gets only the selected operation and its own credentials", async t => {
  process.env.MEDIA_API_URL = "https://media.example.test/resolve";
  process.env.SESSION_IMPORT_TOKEN = "session-test";
  t.mock.method(axios, "request", async opts => {
    assert.equal(opts.url, process.env.MEDIA_API_URL);
    assert.deepEqual(opts.headers, {});
    assert.deepEqual(opts.data, { operation: "instagram", params: { url: "https://instagram.com/p/test" } });
    return { data: ["https://cdn.example.test/file"] };
  });
  assert.deepEqual(await services.instagram("https://instagram.com/p/test"), ["https://cdn.example.test/file"]);
});

test("animated sticker preserves multiple frames through the plugin wrapper", async t => {
  const dir = mkdtempSync(join(tmpdir(), "alexa-animated-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, "animated.webp");
  const output = join(dir, "converted.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=32x32:r=4",
    "-frames:v", "4", "-loop", "0", input]);
  process.env.SQLITE_PATH = process.env.DATABASE_URL = ":memory:";
  const { webp2mp4 } = require("../plugins/utils/mediaProcessors");
  assert.equal(await webp2mp4(input, output, { framerate: 4 }), true);
  const count = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries",
    "stream=nb_read_frames", "-of", "csv=p=0", output]);
  assert.equal(Number(count), 4);
});

test("SQLite imports a synthetic backend session but local QR skips retrieval", async t => {
  process.env.SQLITE_PATH = process.env.DATABASE_URL = ":memory:";
  process.env.SESSION_IMPORT_URL = "https://test.example.test/import";
  const request = t.mock.method(axios, "request", async () => ({
    data: { "creds.json": '{"registered":true}', "pre-key-1.json": { data: "fixture" } },
  }));
  const { CustomAuthState } = require("../core/auth");
  const { initializeDatabase, WhatsappSession, WhatsappSessionKey } = require("../core/database");
  await initializeDatabase();
  await new CustomAuthState("local").loadSession({ skipBackend: true });
  assert.equal(request.mock.callCount(), 0);
  await new CustomAuthState("fixture").loadSession();
  assert.equal(request.mock.callCount(), 1);
  assert.equal((await WhatsappSession.findByPk("fixture")).storageVersion, 3);
  assert.equal(await WhatsappSessionKey.count({ where: { sessionId: "fixture" } }), 1);
});

test("concurrent imports share only the pending read and isolate returned data", async t => {
  process.env.SESSION_IMPORT_URL = "https://test.example.test/import";
  const request = t.mock.method(axios, "request", async ({ data }) => ({
    data: { "creds.json": { label: data.sessionId } },
  }));
  const load = services.fetchInitialSession;
  const [a, b, c] = await Promise.all([load("one"), load("one"), load("two")]);
  assert.equal(request.mock.callCount(), 2);
  a["creds.json"].label = "modified";
  assert.equal(b["creds.json"].label, "one");
  assert.equal(c["creds.json"].label, "two");
  await load("one");
  assert.equal(request.mock.callCount(), 3);
});

test("a second auth flush waits and commits the newest credentials after the first", async t => {
  process.env.SQLITE_PATH = process.env.DATABASE_URL = ":memory:";
  const { CustomAuthState } = require("../core/auth");
  const { initializeDatabase, WhatsappSession } = require("../core/database");
  await initializeDatabase();
  const state = new CustomAuthState("sequential");
  const first = Promise.withResolvers();
  const release = Promise.withResolvers();
  const upsert = WhatsappSession.upsert.bind(WhatsappSession);
  const writes = t.mock.method(WhatsappSession, "upsert", async (...args) => {
    first.resolve();
    await release.promise;
    return upsert(...args);
  });
  await state.saveCredentials({ count: 1 });
  const a = state.saveSession();
  await first.promise;
  await state.saveCredentials({ count: 2 });
  const b = state.saveSession();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.mock.callCount(), 1);
  release.resolve();
  await Promise.all([a, b]);
  assert.equal(writes.mock.callCount(), 2);
  assert.equal(JSON.parse((await WhatsappSession.findByPk("sequential")).creds).count, 2);
});

test("Facebook short links follow only platform redirects and decode embedded HD metadata", async t => {
  const req = t.mock.method(axios, "request", async ({ url, maxRedirects }) => {
    assert.equal(maxRedirects, 0);
    if (url.includes("fb.watch")) return { status: 302, headers: { location: "https://www.facebook.com/watch/1" } };
    return { status: 200, data: String.raw`<script>{"playable_url":"https://fbcdn.net/sd","playable_url_quality_hd":"https:\/\/v.fbcdn.net\/hd?x=1\u0026y=2"}</script>` };
  });
  assert.deepEqual(await services.facebook("https://fb.watch/a"), { url: "https://v.fbcdn.net/hd?x=1&y=2" });
  req.mock.mockImplementation(async () => ({ status: 302, headers: { location: "https://facebook.com.example.test/" } }));
  await assert.rejects(services.facebook("https://fb.watch/b"), /Unsupported/);
  assert.equal(req.mock.callCount(), 3);
  req.mock.mockImplementation(async () => ({ status: 301, headers: { location: "/loop" } }));
  await assert.rejects(services.facebook("https://fb.watch/a"), /Too many/);
  assert.equal(req.mock.callCount(), 8);
});

test("Instagram handles player tags and explicitly enabled post thumbnails", async t => {
  const req = t.mock.method(axios, "request", async () => ({
    data: '<meta name="twitter:player:stream" content="https://cdninstagram.com/reel.mp4">',
  }));
  assert.deepEqual(await services.instagram("https://instagram.com/reel/foo"), ["https://cdninstagram.com/reel.mp4"]);
  req.mock.mockImplementation(async ({url}) => url.includes("oembed")
    ? { data: { thumbnail_url: "https://cdninstagram.com/post.jpg" } } : { data: "<html></html>" });
  await assert.rejects(services.instagram("https://instagram.com/p/post"), /No public/);
  process.env.INSTAGRAM_PREVIEWS = "true";
  assert.deepEqual(await services.instagram("https://instagram.com/p/post"), ["https://cdninstagram.com/post.jpg"]);
  await assert.rejects(services.instagram("https://instagram.com/reel/post"), /No public/);
});

test("TikTok third-party fallback requires opt-in and validates returned URLs", async t => {
  const req = t.mock.method(axios, "request", async ({url}) => url.includes("tikwm.com")
    ? { data: { data: { hdplay: "https://invalid.test/video", play: "https://v.tiktokcdn.com/clip.mp4" } } }
    : { data: "<html></html>" });
  const link = "https://vm.tiktok.com/clip";
  await assert.rejects(services.tiktok(link), /No public/);
  assert.equal(req.mock.callCount(), 1);
  process.env.TIKTOK_RESOLVER = "tikwm";
  assert.deepEqual(await services.tiktok(link), { url: "https://v.tiktokcdn.com/clip.mp4" });
  assert.equal(req.mock.calls[2].arguments[0].params.url, link);
  await assert.rejects(services.tiktok("https://tiktok.com.example.test/video"), /Unsupported/);
  assert.equal(req.mock.callCount(), 3);
});

test("documented entry point lists the actual services and shares their implementation", () => {
  assert.equal(require("../core/private.doc"), services);
  const output = execFileSync(process.execPath, [require.resolve("../core/private.doc")], { encoding: "utf8" });
  const names = [...output.matchAll(/^(\w+)\(/gm)].map(match => match[1]);
  assert.deepEqual(names.sort(), Object.keys(services).sort());
});

test("failed scheduled saves retain dirty credentials for the next queued retry", async t => {
  process.env.SQLITE_PATH = process.env.DATABASE_URL = ":memory:";
  const { CustomAuthState } = require("../core/auth");
  const { initializeDatabase, WhatsappSession } = require("../core/database");
  await initializeDatabase();
  const state = new CustomAuthState("retry");
  t.mock.method(WhatsappSession, "upsert", async () => { throw new Error("test failure"); }, { times: 1 });
  await state.saveCredentials({ counter: 7 });
  const first = state.saveSession();
  const retry = state.saveSession();
  await assert.rejects(first, /test failure/);
  await retry;
  assert.equal(JSON.parse((await WhatsappSession.findByPk("retry")).creds).counter, 7);
});
