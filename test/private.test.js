// Alexa MD service contracts. All network responses are synthetic.
"use strict";

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const axios = require("axios");
// Exercise the service implementations even when the host has disabled them.
process.env.ENABLE_PRIVATE_SERVICES = "true";
process.env.ENABLE_MEDIA_DOWNLOADS = "true";
const services = require("../lib/services/private");

beforeEach(t => {
  const env = process.env;
  process.env = { ...env };
  for (const key of Object.keys(env)) {
    if (/^(SESSION_IMPORT_|ANNOUNCEMENT_)/.test(key)) delete process.env[key];
  }
  t.after(() => { process.env = env; });
});

test("session import is opt-in and accepts both file encodings", async t => {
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

test("animated sticker preserves multiple frames through the plugin wrapper", async t => {
  const dir = mkdtempSync(join(tmpdir(), "alexa-animated-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, "animated.webp");
  const output = join(dir, "converted.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=32x32:r=4",
    "-frames:v", "4", "-loop", "0", input]);
  process.env.SQLITE_PATH = process.env.DATABASE_URL = ":memory:";
  const { webp2mp4 } = require("../lib/utils/mediaProcessors");
  assert.equal(await webp2mp4(input, output, { framerate: 4 }), true);
  const count = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries",
    "stream=nb_read_frames", "-of", "csv=p=0", output]);
  assert.equal(Number(count), 4);
  // Lowering the frame rate should preserve a one-second duration.
  const lowRate = await services.webpToMp4(input, { framerate: 2 });
  const frames = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries",
    "stream=nb_read_frames", "-of", "csv=p=0", "pipe:0"], { input: lowRate });
  assert.equal(Number(frames), 2);
});

test("SQLite imports a synthetic backend session but local QR skips retrieval", async t => {
  process.env.SQLITE_PATH = process.env.DATABASE_URL = ":memory:";
  process.env.SESSION_IMPORT_URL = "https://test.example.test/import";
  const request = t.mock.method(axios, "request", async () => ({
    data: { "creds.json": '{"registered":true}', "pre-key-1.json": { data: "fixture" } },
  }));
  const { CustomAuthState } = require("../lib/connection/auth");
  const { initializeDatabase, WhatsappSession, WhatsappSessionKey } = require("../lib/database/initialize");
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
  const { CustomAuthState } = require("../lib/connection/auth");
  const { initializeDatabase, WhatsappSession } = require("../lib/database/initialize");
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

test("documented entry point lists the actual services and shares their implementation", () => {
  assert.equal(require("../lib/services/private.doc"), services);
  const output = execFileSync(process.execPath, [require.resolve("../lib/services/private.doc")], { encoding: "utf8" });
  const names = [...output.matchAll(/^(\w+)\(/gm)].map(match => match[1]);
  assert.deepEqual(names.sort(), Object.keys(services).sort());
});

test("failed scheduled saves retain dirty credentials for the next queued retry", async t => {
  process.env.SQLITE_PATH = process.env.DATABASE_URL = ":memory:";
  const { CustomAuthState } = require("../lib/connection/auth");
  const { initializeDatabase, WhatsappSession } = require("../lib/database/initialize");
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

test("named announcements use SSE IDs and disabling the URL closes the existing stream", async t => {
  process.env.ANNOUNCEMENT_URL = "https://feed.example.test/";
  let signal;
  const seen = [];
  t.mock.method(global, "fetch", async (_, init) => {
    signal = init.signal;
    const body = new ReadableStream({ start(controller) {
      controller.enqueue(Buffer.from('id: one\nevent: announcement\ndata: {"text":"hi"}\n\n'));
      signal.addEventListener("abort", () => controller.close());
    } });
    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  });
  const feed = services.createAnnouncementFeed({
    version: "test", getSessionCount: () => 1, onAnnouncement: (...args) => seen.push(args),
  });
  t.after(() => feed.close());
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(seen, [["hi", "one"]]);
  delete process.env.ANNOUNCEMENT_URL;
  feed.refresh();
  assert.equal(signal.aborted, true);
});

test("the service summary is host-only and never displays secrets", async t => {
  process.env.SQLITE_PATH = process.env.DATABASE_URL = ":memory:";
  process.env.SESSION_IMPORT_URL = "https://secret.example.test/import";
  process.env.ANNOUNCEMENT_URL = "http://secret.example.test/";
  const req = t.mock.method(axios, "request", async () => { throw new Error("unexpected request"); });
  require("../plugins/essential/services");
  const { commands } = require("../main");
  const replies = [];
  async function run(text) {
    const command = commands.find(c => c.pattern?.test(text));
    assert.equal(command.fromMe, true);
    await command.function({
      sendReply: reply => replies.push(reply),
    }, text.match(command.pattern));
  }
  await run(".services");
  assert.doesNotMatch(replies[0], /secret/);
  assert.match(replies[0], /invalid HTTPS endpoint/);
  await require("../lib/utils/context").run({ sessionId: "hatch-test" }, async () => {
    await run(".services");
  });
  assert.equal(replies.length, 2);
  assert.doesNotMatch(replies[1], /service settings/);
  assert.equal(req.mock.callCount(), 0);
});

test("session imports reject reserved key names before passing them to auth", async t => {
  process.env.SESSION_IMPORT_URL = "https://api.example.test/";
  const req = t.mock.method(axios, "request", async () => ({
    data: { "creds.json": { registered: true }, "__proto__.json": {} },
  }));
  await assert.rejects(services.fetchInitialSession("x\ny"), /identifier/);
  assert.equal(req.mock.callCount(), 0);
  await assert.rejects(services.fetchInitialSession("fixture"), /Invalid session key/);
});
